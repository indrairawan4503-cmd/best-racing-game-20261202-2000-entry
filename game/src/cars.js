// The cars: one state object per racer, built from a buggy spec. A car is a
// point with a heading and a velocity; the physics step splits that velocity
// into forward and sideways parts every frame, which is what makes a car
// grip the dirt or slide through a hairpin.

import { AI_COLORS, CARS } from './config.js';
import { lateralPoint } from './track.js';

export function makeCar(spec, isPlayer, index, track) {
  return {
    spec,
    isPlayer,
    // Grid slots behind the finish line: two columns, staggered rows.
    gridRow: Math.floor(index / 2),
    gridCol: index % 2,
    color: isPlayer ? spec.color : AI_COLORS[(index - 1) % AI_COLORS.length],
    name: isPlayer ? 'YOU' : `RIVAL ${index}`,
    x: 0,
    y: 0,
    angle: 0,
    vx: 0,
    vy: 0,
    speed: 0,
    steer: 0,
    steerSmooth: 0,
    throttle: false,
    brake: false,
    drift: false,
    // Track position: nearest sample, arc progress, unwrapped distance.
    sample: 0,
    progress: 0,
    unwrapped: 0,
    prevProgress: 0,
    offset: 0,
    // Lap bookkeeping.
    lapStart: 0,
    checkpoint: false,
    lapsDone: 0,
    lap: 1,
    lapStartTime: 0,
    lapTimes: [],
    bestLap: 0,
    finished: false,
    finishTime: 0,
    position: index + 1,
    // Feel state, read by the renderer and the sound synth.
    offroad: false,
    scraping: false,
    drifting: false,
    braking: false,
    // Each AI holds its own line through corners and its own skill.
    lineOffset: 0,
    skill: 1,
  };
}

/** Place every car on the starting grid, behind the finish line. */
export function placeOnGrid(cars, track) {
  const lineIndex = 0;
  for (const car of cars) {
    const back = 46 + car.gridRow * 46;
    const index = (lineIndex - Math.round(back / track.spacing) + track.count) % track.count;
    const lateral = (car.gridCol === 0 ? -1 : 1) * 20;
    const spot = lateralPoint(track, index, lateral);
    car.x = spot.x;
    car.y = spot.y;
    car.angle = Math.atan2(track.ty[index], track.tx[index]);
    car.vx = 0;
    car.vy = 0;
    car.speed = 0;
    car.sample = index;
    car.progress = track.arc[index];
    car.unwrapped = car.progress - track.total;
    car.prevProgress = car.progress;
    car.lapStart = car.unwrapped;
    car.checkpoint = false;
    car.lapsDone = 0;
    car.lap = 1;
    car.lapTimes = [];
    car.bestLap = 0;
    car.finished = false;
    car.finishTime = 0;
    car.offroad = false;
    car.scraping = false;
    car.drifting = false;
  }
}

/** The three buggies the player can pick from on the title screen. */
export function carChoices() {
  return CARS;
}

/** Spread the AI field's racing lines and skills so they do not all stack up. */
export function assignAiTraits(cars, random) {
  for (const car of cars) {
    if (car.isPlayer) continue;
    car.lineOffset = (random() * 2 - 1) * 20;
    car.skill = 0.96 + random() * 0.05;
  }
}
