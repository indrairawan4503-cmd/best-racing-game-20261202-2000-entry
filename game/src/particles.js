// Dust, tyre smoke, wall sparks and skid marks. One fixed pool, allocated
// once at boot: particles are reused, never allocated mid-race, so a long race
// costs the same as a short one. Skid marks are a ring buffer of short dark
// segments laid down by sliding rear wheels, fading slowly off the dirt.

const MAX_PARTICLES = 320;
const MAX_SKIDS = 420;

export function createParticles() {
  const pool = [];
  for (let i = 0; i < MAX_PARTICLES; i += 1) {
    pool.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 4, kind: 0 });
  }
  const skids = [];
  for (let i = 0; i < MAX_SKIDS; i += 1) {
    skids.push({ x1: 0, y1: 0, x2: 0, y2: 0, alpha: 0 });
  }
  return { pool, skids, skidNext: 0, spawn: 0 };
}

export const KIND_DUST = 0;
export const KIND_SMOKE = 1;
export const KIND_SPARK = 2;

function emit(state, x, y, vx, vy, life, size, kind) {
  for (let i = 0; i < state.pool.length; i += 1) {
    const p = state.pool[i];
    if (p.active) continue;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.life = life;
    p.maxLife = life;
    p.size = size;
    p.kind = kind;
    return;
  }
}

/** A puff of canyon dust behind a rear wheel. */
export function emitDust(state, x, y, vx, vy, random) {
  emit(state, x, y, vx + (random() - 0.5) * 40, vy + (random() - 0.5) * 40, 0.5 + random() * 0.5, 5 + random() * 7, KIND_DUST);
}

/** Grey tyre smoke from a drifting rear wheel. */
export function emitSmoke(state, x, y, vx, vy, random) {
  emit(state, x, y, vx * 0.3 + (random() - 0.5) * 30, vy * 0.3 + (random() - 0.5) * 30, 0.7 + random() * 0.5, 6 + random() * 8, KIND_SMOKE);
}

/** Orange rock chips from a car scraping the canyon wall, flying off the wall. */
export function emitSparks(state, x, y, nx, ny, random) {
  for (let i = 0; i < 3; i += 1) {
    emit(state, x, y, nx * 140 + (random() - 0.5) * 140, ny * 140 + (random() - 0.5) * 140, 0.18 + random() * 0.2, 2 + random() * 2, KIND_SPARK);
  }
}

/** Lay one skid segment between a wheel's last spot and its spot now. */
export function addSkid(state, x1, y1, x2, y2) {
  const s = state.skids[state.skidNext];
  state.skidNext = (state.skidNext + 1) % state.skids.length;
  s.x1 = x1;
  s.y1 = y1;
  s.x2 = x2;
  s.y2 = y2;
  s.alpha = 0.5;
}

export function stepParticles(state, dt) {
  for (let i = 0; i < state.pool.length; i += 1) {
    const p = state.pool[i];
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) {
      p.active = false;
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - 1.6 * dt;
    p.vy *= 1 - 1.6 * dt;
    if (p.kind !== KIND_SPARK) p.size += 14 * dt;
  }
  for (let i = 0; i < state.skids.length; i += 1) {
    const s = state.skids[i];
    if (s.alpha > 0) s.alpha = Math.max(0, s.alpha - dt * 0.05);
  }
}
