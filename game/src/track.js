// The track: a closed Catmull-Rom spline through the control points, resampled
// to evenly spaced points so every car can ask "where am I on the track?" and
// "how sharp is the corner ahead?" in constant time. A car's progress is the
// arc length of its nearest sample; laps are counted from that progress.

import { TRACK_POINTS } from './config.js';

/** Samples along the resampled centreline (about one every 4 units). */
const SAMPLES = 720;
/** How far either side of a car's last sample the nearest-sample search looks. */
const SEARCH_WINDOW = 40;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function wrap(i, n) {
  return ((i % n) + n) % n;
}

export function buildTrack() {
  const points = TRACK_POINTS;
  const n = points.length;
  // Dense raw spline, 16 points per control segment.
  const raw = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = points[wrap(i - 1, n)];
    const p1 = points[i];
    const p2 = points[wrap(i + 1, n)];
    const p3 = points[wrap(i + 2, n)];
    for (let s = 0; s < 16; s += 1) raw.push(catmullRom(p0, p1, p2, p3, s / 16));
  }
  // Arc lengths of the raw spline, then resample to even spacing.
  const cum = [0];
  for (let i = 1; i < raw.length; i += 1) {
    cum.push(cum[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  }
  const total = cum[cum.length - 1] + Math.hypot(raw[0][0] - raw[raw.length - 1][0], raw[0][1] - raw[raw.length - 1][1]);
  const spacing = total / SAMPLES;
  const x = new Float64Array(SAMPLES);
  const y = new Float64Array(SAMPLES);
  const arc = new Float64Array(SAMPLES);
  let r = 0;
  for (let i = 0; i < SAMPLES; i += 1) {
    const target = i * spacing;
    while (r < cum.length - 2 && cum[r + 1] < target) r += 1;
    const segLen = cum[r + 1] - cum[r] || 1;
    const f = (target - cum[r]) / segLen;
    x[i] = raw[r][0] + (raw[r + 1][0] - raw[r][0]) * f;
    y[i] = raw[r][1] + (raw[r + 1][1] - raw[r][1]) * f;
    arc[i] = target;
  }
  // Tangents and curvature (radians of heading change per unit of track).
  const tx = new Float64Array(SAMPLES);
  const ty = new Float64Array(SAMPLES);
  const curv = new Float64Array(SAMPLES);
  for (let i = 0; i < SAMPLES; i += 1) {
    const a = wrap(i - 1, SAMPLES);
    const b = wrap(i + 1, SAMPLES);
    const dx = x[b] - x[a];
    const dy = y[b] - y[a];
    const len = Math.hypot(dx, dy) || 1;
    tx[i] = dx / len;
    ty[i] = dy / len;
    const headingA = Math.atan2(y[i] - y[a], x[i] - x[a]);
    const headingB = Math.atan2(y[b] - y[i], x[b] - x[i]);
    let turn = headingB - headingA;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    curv[i] = Math.abs(turn) / (2 * spacing);
  }
  // The start/finish line sits on the long straight, not at a control point:
  // rotate the arrays so sample 0 is at (380, 600), mid-straight, where the
  // tangent is flat — so the grid behind it is on the straight too, and every
  // car starts pointing down the road instead of into the wall.
  let line = 0;
  let lineD = Infinity;
  for (let i = 0; i < SAMPLES; i += 1) {
    const d = (x[i] - 380) * (x[i] - 380) + (y[i] - 600) * (y[i] - 600);
    if (d < lineD) {
      lineD = d;
      line = i;
    }
  }
  const rot = (arr) => {
    const out = new Float64Array(SAMPLES);
    for (let i = 0; i < SAMPLES; i += 1) out[i] = arr[(line + i) % SAMPLES];
    return out;
  };
  const rx = rot(x);
  const ry = rot(y);
  const rtx = rot(tx);
  const rty = rot(ty);
  const rcurv = rot(curv);
  const rarc = new Float64Array(SAMPLES);
  for (let i = 0; i < SAMPLES; i += 1) rarc[i] = i * spacing;
  return { x: rx, y: ry, tx: rtx, ty: rty, curv: rcurv, arc: rarc, total, spacing, count: SAMPLES };
}

/** The sample index nearest to (px, py), searching around a hint index. */
export function nearestSample(track, px, py, hint) {
  let best = hint;
  let bestD = Infinity;
  for (let k = -SEARCH_WINDOW; k <= SEARCH_WINDOW; k += 1) {
    const i = wrap(hint + k, track.count);
    const dx = track.x[i] - px;
    const dy = track.y[i] - py;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

/** Full search (used once, at race setup, before any hint exists). */
export function nearestSampleFull(track, px, py) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < track.count; i += 1) {
    const dx = track.x[i] - px;
    const dy = track.y[i] - py;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

/** Signed distance from the centreline: positive is left of the driving direction. */
export function signedOffset(track, index, px, py) {
  const dx = px - track.x[index];
  const dy = py - track.y[index];
  return -dy * track.tx[index] + dx * track.ty[index];
}

/** The sharpest curvature in the next `lookahead` units of track from `index`. */
export function maxCurvatureAhead(track, index, lookahead) {
  const steps = Math.ceil(lookahead / track.spacing);
  let max = 0;
  for (let k = 0; k <= steps; k += 1) {
    const c = track.curv[wrap(index + k, track.count)];
    if (c > max) max = c;
  }
  return max;
}

/** The point `lateral` units to the left of the centreline at `index`. */
export function lateralPoint(track, index, lateral) {
  return {
    x: track.x[index] - track.ty[index] * lateral,
    y: track.y[index] + track.tx[index] * lateral,
  };
}
