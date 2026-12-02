// The race itself: the cars, the clock, the countdown and the finish, with no
// drawing and no browser in it. main.js calls stepRace once per fixed step
// with the player's control; the screenshot scenes call it with null and the
// autopilot drives the player's car too, so a shot is a real race played
// forward, not a posed frame.

import { CARS, CAR_COUNT } from './config.js';
import { driveCar } from './ai.js';
import { assignAiTraits, makeCar, placeOnGrid } from './cars.js';
import { addSkid, createParticles, emitDust, emitSmoke, emitSparks, stepParticles } from './particles.js';
import { collideCars, countLap, gapToLeader, rankCars, stepCar } from './physics.js';

export const COUNTDOWN_SECONDS = 3.6;

export function createRace(track, random, specIndex) {
  const cars = [];
  for (let i = 0; i < CAR_COUNT; i += 1) {
    const spec = i === 0 ? CARS[specIndex] : CARS[(i + specIndex) % CARS.length];
    cars.push(makeCar(spec, i === 0, i, track));
  }
  assignAiTraits(cars, random);
  placeOnGrid(cars, track);
  const race = {
    track,
    cars,
    playerIndex: 0,
    particles: createParticles(),
    popups: [],
    wheelPrev: cars.map(() => ({ lx: 0, ly: 0, rx: 0, ry: 0, has: false })),
    phase: 'countdown',
    countdownT: COUNTDOWN_SECONDS,
    raceTime: 0,
    brakeCue: false,
    gap: 0,
    results: null,
    prevPosition: 1,
    random,
  };
  return race;
}

/** Skip the countdown (screenshot scenes start racing at once). */
export function skipCountdown(race) {
  race.phase = 'race';
  race.countdownT = 0;
  race.raceTime = 0;
  for (const car of race.cars) car.lapStartTime = 0;
}

function rearWheels(car) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const px = -fy;
  const py = fx;
  const bx = car.x - fx * (car.spec.length / 2 - 2);
  const by = car.y - fy * (car.spec.length / 2 - 2);
  const half = car.spec.width / 2;
  return { lx: bx + px * half, ly: by + py * half, rx: bx - px * half, ry: by - py * half };
}

function emitCarEffects(race, car, index, dt) {
  const wheels = rearWheels(car);
  const prev = race.wheelPrev[index];
  const random = race.random;
  // Dust off the racing line, smoke while drifting, sparks off the wall.
  if (car.offroad && car.speed > 60) {
    emitDust(race.particles, wheels.lx, wheels.ly, -car.vx * 0.2, -car.vy * 0.2, random);
    if (random() < 0.5) emitDust(race.particles, wheels.rx, wheels.ry, -car.vx * 0.2, -car.vy * 0.2, random);
  }
  // A hard launch on loose dirt kicks dust up even on the racing line.
  if (car.throttle && car.speed > 40 && car.speed < 200 && random() < 0.25) {
    emitDust(race.particles, wheels.lx, wheels.ly, -car.vx * 0.15, -car.vy * 0.15, random);
  }
  if (car.drifting) {
    emitSmoke(race.particles, wheels.lx, wheels.ly, -car.vx * 0.25, -car.vy * 0.25, random);
    emitSmoke(race.particles, wheels.rx, wheels.ry, -car.vx * 0.25, -car.vy * 0.25, random);
  }
  if (car.scraping) {
    const wx = car.x - race.track.x[car.sample];
    const wy = car.y - race.track.y[car.sample];
    const wd = Math.hypot(wx, wy) || 1;
    emitSparks(race.particles, car.x, car.y, wx / wd, wy / wd, random);
  }
  // Skid marks from sliding or hard-braking rear wheels.
  if ((car.drifting || car.braking) && prev.has) {
    addSkid(race.particles, prev.lx, prev.ly, wheels.lx, wheels.ly);
    addSkid(race.particles, prev.rx, prev.ry, wheels.rx, wheels.ry);
  }
  prev.lx = wheels.lx;
  prev.ly = wheels.ly;
  prev.rx = wheels.rx;
  prev.ry = wheels.ry;
  prev.has = true;
}

function buildResults(race) {
  const order = rankCars(race.cars);
  const player = race.cars[race.playerIndex];
  const leader = order[0];
  return {
    position: player.position,
    time: player.finishTime,
    bestLap: player.bestLap,
    rows: order.map((car) => ({
      name: car.isPlayer ? 'YOU' : car.name,
      isPlayer: car.isPlayer,
      finished: car.finished,
      time: car.finishTime,
      gap: (leader.unwrapped - car.unwrapped) / Math.max(60, car.speed),
    })),
  };
}

/**
 * One fixed step. `playerControl` is { steer, throttle, brake, drift }, or
 * null to let the autopilot drive the player's car (screenshot scenes).
 */
export function stepRace(race, playerControl, dt) {
  if (race.phase === 'countdown') {
    race.countdownT -= dt;
    if (race.countdownT <= 0) {
      race.phase = 'race';
      race.countdownT = 0;
    }
    return;
  }
  if (race.phase !== 'race') return;
  race.raceTime += dt;
  const player = race.cars[race.playerIndex];
  const controls = [];
  for (const car of race.cars) {
    let control;
    if (car.isPlayer) {
      control = playerControl ?? driveCar(car, race.track, null);
    } else {
      control = driveCar(car, race.track, player.unwrapped);
    }
    controls.push(control);
  }
  let playerCornerSpeed = player.spec.topSpeed;
  for (let i = 0; i < race.cars.length; i += 1) {
    const cornerSpeed = stepCar(race.cars[i], race.track, dt, controls[i]);
    if (race.cars[i].isPlayer) playerCornerSpeed = cornerSpeed;
    emitCarEffects(race, race.cars[i], i, dt);
  }
  collideCars(race.cars);
  for (const car of race.cars) countLap(car, race.track, race.raceTime);
  rankCars(race.cars);
  race.gap = gapToLeader(player, race.cars);
  // Brake early, not in the bend: the cue shows while the corner is still
  // ahead and the speed is above what the bend allows.
  race.brakeCue = player.speed > playerCornerSpeed * 1.12 && playerCornerSpeed < player.spec.topSpeed * 0.85;
  // A position gain pops up over the track, once.
  if (player.position !== race.prevPosition) {
    if (player.position < race.prevPosition) {
      race.popups.push({ text: `P${player.position}!`, x: player.x, y: player.y - 34, life: 1.2, maxLife: 1.2, size: 30, color: '#7ee081' });
    }
    race.prevPosition = player.position;
  }
  // Drift pops up where it happens.
  if (player.drifting && race.random() < 0.06) {
    race.popups.push({ text: 'DRIFT!', x: player.x, y: player.y - 30, life: 0.9, maxLife: 0.9, size: 24, color: '#ffb347' });
  }
  for (let i = race.popups.length - 1; i >= 0; i -= 1) {
    race.popups[i].life -= dt;
    if (race.popups[i].life <= 0) race.popups.splice(i, 1);
  }
  stepParticles(race.particles, dt);
  if (player.finished) {
    race.phase = 'done';
    race.brakeCue = false;
    race.results = buildResults(race);
  }
}
