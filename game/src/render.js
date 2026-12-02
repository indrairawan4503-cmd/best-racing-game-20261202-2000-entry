// Drawing only: the race state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred. The desert,
// the canyon track and its cacti are painted once onto a background canvas at
// boot (seeded, so every run paints the same canyon); each frame blits that,
// then skid marks, particles, cars, the HUD and the screen's panel. The HUD
// lives in the corners and the top bar, never over the road.

import { FIELD, FONT, KMH_PER_UNIT, LAPS, PALETTE, TRACK_HALF } from './config.js';
import { range } from './random.js';
import { KIND_DUST, KIND_SMOKE, KIND_SPARK } from './particles.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACE = 'race';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_RESULTS = 'results';

const HUD_H = 64;

/** "01:23.4" from seconds. */
export function fmtTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

function pill(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.panel;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 179, 71, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

export function createRenderer(canvas, track, random) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const background = document.createElement('canvas');
  background.width = FIELD.width;
  background.height = FIELD.height;
  paintBackground(background.getContext('2d'), track, random);

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight = 700) {
    const key = `${weight}:${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function drawCar(car) {
    const spec = car.spec;
    const len = spec.length;
    const wid = spec.width;
    context.save();
    context.translate(car.x, car.y);
    context.rotate(car.angle);
    // Ground shadow.
    context.fillStyle = 'rgba(40, 20, 5, 0.35)';
    context.beginPath();
    context.ellipse(2, 3, len * 0.55, wid * 0.62, 0, 0, Math.PI * 2);
    context.fill();
    // Wheels.
    context.fillStyle = '#1d1410';
    const wx = len * 0.32;
    const wy = wid / 2 - 1;
    for (const [x, y] of [[wx, -wy], [wx, wy], [-wx, -wy], [-wx, wy]]) {
      context.fillRect(x - 5, y - 3.5, 10, 7);
    }
    // Body, told apart by silhouette.
    context.fillStyle = car.color;
    context.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    context.lineWidth = 1.5;
    context.beginPath();
    if (spec.shape === 'dart') {
      // Short wedge nose, wide rear wing.
      context.moveTo(len / 2, 0);
      context.lineTo(len * 0.1, -wid / 2);
      context.lineTo(-len / 2, -wid / 2 + 1);
      context.lineTo(-len / 2, wid / 2 - 1);
      context.lineTo(len * 0.1, wid / 2);
      context.closePath();
      context.fill();
      context.stroke();
      context.fillStyle = '#22201c';
      context.fillRect(-len / 2 - 2, -wid / 2 - 3, 4, wid + 6);
    } else if (spec.shape === 'hauler') {
      // Long tail with a roof fin.
      context.roundRect(-len / 2, -wid / 2, len, wid, 5);
      context.fill();
      context.stroke();
      context.fillStyle = 'rgba(0, 0, 0, 0.3)';
      context.fillRect(-len / 2 + 2, -2, len * 0.42, 4);
      context.fillStyle = '#22201c';
      context.fillRect(len / 2 - 8, -wid / 2 - 2, 4, wid + 4);
    } else {
      // Balanced rover: rounded body, roll cage, spare tyre on the tail.
      context.roundRect(-len / 2, -wid / 2, len, wid, 8);
      context.fill();
      context.stroke();
      context.strokeStyle = '#22201c';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(-2, 0, wid * 0.32, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = '#2b2b2b';
      context.beginPath();
      context.arc(-len / 2 + 3, 0, 4.5, 0, Math.PI * 2);
      context.fill();
    }
    // Cockpit.
    context.fillStyle = '#20242c';
    context.beginPath();
    context.roundRect(len * 0.02, -wid * 0.26, len * 0.3, wid * 0.52, 3);
    context.fill();
    // Race number on the roof.
    text(String(car.position), 0, 4.5, 11, '#ffffff', 'center');
    context.restore();
    // The player's car gets a white ring so it is findable at a glance.
    if (car.isPlayer) {
      context.save();
      context.translate(car.x, car.y);
      context.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(0, 0, len * 0.72, 0, Math.PI * 2);
      context.stroke();
      context.restore();
    }
  }

  function drawMinimap(cars) {
    const x0 = FIELD.width - 226;
    const y0 = FIELD.height - 132;
    const w = 210;
    const h = 116;
    pill(context, x0, y0, w, h);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < track.count; i += 1) {
      if (track.x[i] < minX) minX = track.x[i];
      if (track.x[i] > maxX) maxX = track.x[i];
      if (track.y[i] < minY) minY = track.y[i];
      if (track.y[i] > maxY) maxY = track.y[i];
    }
    const s = Math.min((w - 24) / (maxX - minX), (h - 24) / (maxY - minY));
    const ox = x0 + (w - (maxX - minX) * s) / 2;
    const oy = y0 + (h - (maxY - minY) * s) / 2;
    context.strokeStyle = '#e8c07e';
    context.lineWidth = 4;
    context.lineJoin = 'round';
    context.beginPath();
    for (let i = 0; i <= track.count; i += 1) {
      const px = ox + (track.x[i % track.count] - minX) * s;
      const py = oy + (track.y[i % track.count] - minY) * s;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.stroke();
    // Finish line tick on the minimap.
    context.strokeStyle = '#ffffff';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(ox + (track.x[0] - minX) * s - 4, oy + (track.y[0] - minY) * s);
    context.lineTo(ox + (track.x[0] - minX) * s + 4, oy + (track.y[0] - minY) * s);
    context.stroke();
    for (const car of cars) {
      context.fillStyle = car.isPlayer ? '#ffffff' : car.color;
      context.beginPath();
      context.arc(ox + (car.x - minX) * s, oy + (car.y - minY) * s, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawHud(race) {
    const player = race.cars[race.playerIndex];
    const kmh = Math.round(player.speed * KMH_PER_UNIT);
    // Top-left: lap + time.
    pill(context, 16, 12, 196, HUD_H);
    text(`LAP ${Math.min(player.lap, LAPS)}/${LAPS}`, 30, 40, 27, PALETTE.text, 'left');
    text(fmtTime(race.raceTime), 30, 64, 19, PALETTE.muted, 'left');
    // Top-centre: speed, big.
    pill(context, FIELD.width / 2 - 110, 12, 220, HUD_H);
    text(`${kmh}`, FIELD.width / 2 - 14, 56, 44, PALETTE.text, 'right');
    text('km/h', FIELD.width / 2 + 82, 56, 20, PALETTE.muted, 'right');
    text('SPEED', FIELD.width / 2, 30, 13, PALETTE.muted, 'center');
    // Top-right: position + gap.
    pill(context, FIELD.width - 212, 12, 196, HUD_H);
    text(`P${player.position}/6`, FIELD.width - 30, 46, 34, player.position <= 3 ? PALETTE.good : PALETTE.text, 'right');
    const gap = race.gap;
    text(player.position === 1 ? 'LEADER' : `GAP +${gap.toFixed(1)}s`, FIELD.width - 30, 66, 16, PALETTE.muted, 'right');
    // Bottom-left: the buggy you picked.
    text(`${player.spec.name}  ·  SPACE = DRIFT`, 18, FIELD.height - 16, 15, 'rgba(255, 233, 176, 0.85)', 'left');
    drawMinimap(race.cars);
    // The BRAKE! cue: a bend ahead is sharper than the speed allows.
    if (race.brakeCue) {
      context.save();
      const pulse = 0.75 + 0.25 * Math.sin(performance.now() / 90);
      context.globalAlpha = pulse;
      text('BRAKE!', FIELD.width / 2, 118, 40, PALETTE.danger, 'center');
      context.restore();
    }
    // Popups (DRIFT!, P3 -> P2, ...) rise and fade over the track.
    for (const pop of race.popups) {
      context.save();
      context.globalAlpha = Math.max(0, pop.life / pop.maxLife);
      context.font = `700 ${pop.size}px ${FONT}`;
      context.textAlign = 'center';
      context.textBaseline = 'alphabetic';
      context.strokeStyle = 'rgba(20, 10, 2, 0.85)';
      context.lineWidth = 4;
      context.strokeText(pop.text, pop.x, pop.y - (pop.maxLife - pop.life) * 26);
      text(pop.text, pop.x, pop.y - (pop.maxLife - pop.life) * 26, pop.size, pop.color, 'center');
      context.restore();
    }
  }

  function drawSpeedLines(player) {
    if (player.speed < 270) return;
    const strength = Math.min(1, (player.speed - 270) / 130);
    context.save();
    context.strokeStyle = `rgba(255, 244, 214, ${0.28 * strength})`;
    context.lineWidth = 2;
    for (let i = 0; i < 12; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const r = 240 + Math.random() * 160;
      const x = player.x + Math.cos(angle) * r;
      const y = player.y + Math.sin(angle) * r;
      const len = 26 + Math.random() * 42;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
      context.stroke();
    }
    context.restore();
  }

  function drawWorld(race) {
    context.drawImage(background, 0, 0);
    // Skid marks, laid down on the dirt.
    context.save();
    context.lineWidth = 5;
    context.lineCap = 'round';
    context.strokeStyle = 'rgba(40, 22, 8, 0.55)';
    for (const s of race.particles.skids) {
      if (s.alpha <= 0.02) continue;
      context.globalAlpha = s.alpha;
      context.beginPath();
      context.moveTo(s.x1, s.y1);
      context.lineTo(s.x2, s.y2);
      context.stroke();
    }
    context.restore();
    // Particles: dust puffs, tyre smoke, wall sparks.
    for (const p of race.particles.pool) {
      if (!p.active) continue;
      const f = p.life / p.maxLife;
      if (p.kind === KIND_SPARK) {
        context.fillStyle = `rgba(255, ${Math.floor(120 + 100 * f)}, 40, ${f})`;
        context.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      } else if (p.kind === KIND_SMOKE) {
        context.fillStyle = `rgba(120, 110, 100, ${0.5 * f})`;
        context.beginPath();
        context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        context.fill();
      } else {
        context.fillStyle = `rgba(214, 178, 120, ${0.45 * f})`;
        context.beginPath();
        context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        context.fill();
      }
    }
    for (const car of race.cars) drawCar(car);
    drawSpeedLines(race.cars[race.playerIndex]);
  }

  function drawPanel(title, lines, prompt, accent) {
    const w = 640;
    const lineH = 32;
    const h = 150 + lines.length * lineH + 64;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    context.fillStyle = 'rgba(24, 14, 4, 0.88)';
    context.beginPath();
    context.roundRect(x, y, w, h, 14);
    context.fill();
    context.strokeStyle = accent || PALETTE.panelEdge;
    context.lineWidth = 2;
    context.stroke();
    text(title, FIELD.width / 2, y + 72, 46, PALETTE.text, 'center');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 126 + i * lineH, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + h - 30, 22, PALETTE.panelEdge, 'center');
  }

  function drawTitle(race) {
    drawWorld(race);
    context.fillStyle = 'rgba(20, 12, 4, 0.45)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    text('DUST DEVIL DASH', FIELD.width / 2, 108, 64, PALETTE.text, 'center');
    text('Desert Canyon Rally  ·  3 laps  ·  6 buggies  ·  brake early, drift the hairpins', FIELD.width / 2, 146, 20, PALETTE.muted, 'center');
    // The three buggies, drawn at a readable size on their cards.
    const cards = [
      { x: 170, spec: race.choices[0] },
      { x: 490, spec: race.choices[1] },
      { x: 810, spec: race.choices[2] },
    ];
    for (let i = 0; i < cards.length; i += 1) {
      const card = cards[i];
      const spec = card.spec;
      const selected = race.selected === i;
      context.fillStyle = selected ? 'rgba(60, 38, 10, 0.94)' : 'rgba(28, 16, 5, 0.82)';
      context.beginPath();
      context.roundRect(card.x, 190, 300, 250, 12);
      context.fill();
      context.strokeStyle = selected ? '#ffb347' : 'rgba(255, 179, 71, 0.35)';
      context.lineWidth = selected ? 3 : 1.5;
      context.stroke();
      // The buggy, drawn big and facing right.
      context.save();
      context.translate(card.x + 150, 268);
      context.rotate(0);
      context.fillStyle = spec.color;
      context.beginPath();
      if (spec.shape === 'dart') {
        context.moveTo(52, 0);
        context.lineTo(8, -26);
        context.lineTo(-52, -24);
        context.lineTo(-52, 24);
        context.lineTo(8, 26);
        context.closePath();
      } else {
        context.roundRect(-56, -26, 112, 52, 14);
      }
      context.fill();
      context.fillStyle = '#20242c';
      context.beginPath();
      context.roundRect(-6, -14, 34, 28, 6);
      context.fill();
      context.fillStyle = '#1d1410';
      for (const [wx, wy] of [[34, -27], [34, 27], [-34, -27], [-34, 27]]) context.fillRect(wx - 8, wy - 5, 16, 10);
      context.restore();
      text(`${i + 1} · ${spec.name}`, card.x + 150, 330, 26, PALETTE.text, 'center');
      const words = spec.blurb.split(' ');
      const blurbLines = [''];
      for (const word of words) {
        const last = blurbLines[blurbLines.length - 1];
        if (last.length + word.length + 1 > 34) blurbLines.push(word);
        else blurbLines[blurbLines.length - 1] = last === '' ? word : `${last} ${word}`;
      }
      for (let b = 0; b < blurbLines.length; b += 1) {
        text(blurbLines[b], card.x + 150, 356 + b * 18, 14, PALETTE.muted, 'center');
      }
      // Stat bars: top speed, acceleration, grip.
      const stats = [
        ['TOP SPEED', spec.topSpeed / 368],
        ['ACCEL', spec.accel / 305],
        ['GRIP', spec.grip / 7.6],
      ];
      for (let s = 0; s < stats.length; s += 1) {
        const y = 392 + s * 20;
        text(stats[s][0], card.x + 22, y, 12, PALETTE.muted, 'left');
        context.fillStyle = 'rgba(255, 233, 176, 0.25)';
        context.fillRect(card.x + 108, y - 11, 170, 8);
        context.fillStyle = spec.color;
        context.fillRect(card.x + 108, y - 11, 170 * stats[s][1], 8);
      }
      if (selected) text('SELECTED', card.x + 150, 468, 14, PALETTE.panelEdge, 'center');
    }
    text('CLICK A BUGGY OR PRESS 1–3  ·  SPACE TO RACE', FIELD.width / 2, 500, 22, PALETTE.panelEdge, 'center');
    text('Arrows / WASD to drive · Down to brake · SPACE to drift · P to pause · M to mute', FIELD.width / 2, 536, 17, PALETTE.muted, 'center');
    text('Brake before the hairpins — late brakers slide wide and lose the race.', FIELD.width / 2, 566, 17, PALETTE.muted, 'center');
    if (race.bestMs > 0) text(`Best finish: ${fmtTime(race.bestMs / 1000)}`, FIELD.width / 2, 606, 17, PALETTE.good, 'center');
  }

  function drawCountdown(race) {
    drawWorld(race);
    drawHud(race);
    const t = race.countdownT;
    const label = t > 2.7 ? '3' : t > 1.8 ? '2' : t > 0.9 ? '1' : 'GO!';
    const frac = t % 0.9;
    const scale = 1 + frac * 0.1;
    context.save();
    context.translate(FIELD.width / 2, 330);
    context.scale(scale, scale);
    context.globalAlpha = 0.92;
    context.font = `800 120px ${FONT}`;
    context.fillStyle = label === 'GO!' ? PALETTE.good : PALETTE.text;
    context.textAlign = 'center';
    context.strokeStyle = 'rgba(20, 10, 2, 0.8)';
    context.lineWidth = 10;
    context.strokeText(label, 0, 0);
    context.fillText(label, 0, 0);
    context.restore();
  }

  function drawResults(race) {
    const res = race.results;
    const w = 620;
    const h = 400;
    const x = (FIELD.width - w) / 2;
    const y = 130;
    context.fillStyle = 'rgba(24, 14, 4, 0.92)';
    context.beginPath();
    context.roundRect(x, y, w, h, 14);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.stroke();
    text('RACE COMPLETE', FIELD.width / 2, y + 58, 40, PALETTE.text, 'center');
    text(`P${res.position} / 6`, FIELD.width / 2, y + 128, 56, res.position <= 3 ? PALETTE.good : PALETTE.text, 'center');
    text(`FINAL TIME  ${fmtTime(res.time)}`, FIELD.width / 2, y + 176, 26, PALETTE.panelEdge, 'center');
    text(`BEST LAP  ${fmtTime(res.bestLap)}`, FIELD.width / 2, y + 212, 20, PALETTE.muted, 'center');
    const rows = res.rows;
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      const ry = y + 244 + i * 24;
      const label = row.finished ? fmtTime(row.time) : `+${row.gap.toFixed(1)}s`;
      text(`P${i + 1}   ${row.name}`, FIELD.width / 2 - 150, ry, 17, row.isPlayer ? PALETTE.text : PALETTE.muted, 'left');
      text(label, FIELD.width / 2 + 150, ry, 17, row.isPlayer ? PALETTE.text : PALETTE.muted, 'right');
    }
    text('SPACE OR CLICK — RACE AGAIN', FIELD.width / 2, y + h + 36, 22, PALETTE.panelEdge, 'center');
  }

  function draw(race, screen) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    if (screen === SCREEN_TITLE) {
      drawTitle(race);
      return;
    }
    if (screen === SCREEN_COUNTDOWN) {
      drawCountdown(race);
      return;
    }
    drawWorld(race);
    if (screen === SCREEN_RACE) {
      drawHud(race);
      return;
    }
    drawHud(race);
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The dust will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_RESULTS) {
      drawResults(race);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}

/** Paint the canyon once: sand, speckles, the dirt track, the finish line, cacti and rocks. */
function paintBackground(ctx, track, random) {
  const grad = ctx.createLinearGradient(0, 0, 0, FIELD.height);
  grad.addColorStop(0, PALETTE.sandLight);
  grad.addColorStop(0.5, PALETTE.sand);
  grad.addColorStop(1, PALETTE.sandDeep);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  // Sand speckles.
  for (let i = 0; i < 2600; i += 1) {
    const v = random();
    ctx.fillStyle = v < 0.5 ? 'rgba(120, 80, 30, 0.10)' : 'rgba(255, 230, 170, 0.12)';
    ctx.fillRect(range(random, 0, FIELD.width), range(random, 0, FIELD.height), 2, 2);
  }
  // Sun-baked patches.
  for (let i = 0; i < 36; i += 1) {
    ctx.fillStyle = `rgba(160, 105, 45, ${0.05 + random() * 0.07})`;
    ctx.beginPath();
    ctx.ellipse(range(random, 0, FIELD.width), range(random, 0, FIELD.height), 40 + random() * 90, 25 + random() * 55, random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // The track ribbon: canyon shadow, dirt, lighter centre, dashed line.
  const path = new Path2D();
  path.moveTo(track.x[0], track.y[0]);
  for (let i = 1; i <= track.count; i += 1) path.lineTo(track.x[i % track.count], track.y[i % track.count]);
  path.closePath();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = PALETTE.trackEdge;
  ctx.lineWidth = TRACK_HALF * 2 + 12;
  ctx.stroke(path);
  ctx.strokeStyle = PALETTE.dirt;
  ctx.lineWidth = TRACK_HALF * 2;
  ctx.stroke(path);
  ctx.strokeStyle = PALETTE.dirtInner;
  ctx.lineWidth = TRACK_HALF * 2 - 14;
  ctx.stroke(path);
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 3;
  ctx.setLineDash([20, 16]);
  ctx.stroke(path);
  ctx.setLineDash([]);
  // The finish line: a checkered band across the track at sample 0.
  drawFinishLine(ctx, track);
  // Cacti and rocks, kept off the road.
  for (let i = 0; i < 90; i += 1) {
    const x = 20 + random() * (FIELD.width - 40);
    const y = 20 + random() * (FIELD.height - 40);
    let clear = true;
    for (let s = 0; s < track.count; s += 8) {
      const dx = track.x[s] - x;
      const dy = track.y[s] - y;
      if (dx * dx + dy * dy < 92 * 92) {
        clear = false;
        break;
      }
    }
    if (!clear) continue;
    if (random() < 0.45) drawCactus(ctx, x, y, 0.8 + random() * 0.5);
    else drawRock(ctx, x, y, 5 + random() * 9, random);
  }
}

function drawFinishLine(ctx, track) {
  const x = track.x[0];
  const y = track.y[0];
  const angle = Math.atan2(track.ty[0], track.tx[0]);
  const half = TRACK_HALF;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const cols = 8;
  const rows = 2;
  const cw = (half * 2) / cols;
  const ch = 14 / rows;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f5f5';
      ctx.fillRect(-half + c * cw, -7 + r * ch, cw, ch);
    }
  }
  ctx.restore();
}

function drawCactus(ctx, x, y, s) {
  ctx.fillStyle = PALETTE.cactus;
  ctx.strokeStyle = PALETTE.cactusDark;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x - 4 * s, y - 18 * s, 8 * s, 36 * s, 4 * s);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(x - 14 * s, y - 8 * s, 6 * s, 14 * s, 3 * s);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x + 8 * s, y - 12 * s, 6 * s, 16 * s, 3 * s);
  ctx.fill();
}

function drawRock(ctx, x, y, r, random) {
  ctx.fillStyle = random() < 0.5 ? PALETTE.rock : PALETTE.rockDark;
  ctx.beginPath();
  const sides = 6;
  for (let i = 0; i < sides; i += 1) {
    const a = (i / sides) * Math.PI * 2;
    const rr = r * (0.7 + random() * 0.5);
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}
