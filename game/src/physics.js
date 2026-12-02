// The driving model and the race rules, with no drawing and no browser in it.
// A car keeps a heading and a velocity. Each step the velocity is split into
// a forward part (along the heading) and a sideways part: grip kills the
// sideways part fast on clean dirt, the handbrake lets it live, so a car that
// turns in too fast slides wide instead of following its nose. Walls stop a
// car that runs out of road; dirt off the racing line drags it slow.

import { DRIFT_GRIP, DRIFT_TURN_BOOST, LAPS, LAT_MAX, STEER_MAX, TRACK_HALF, WALL_DIST } from './config.js';
import { maxCurvatureAhead, nearestSample, signedOffset } from './track.js';

const REVERSE_MAX = 120;
const BRAKE_DECEL = 520;
const DRAG = 0.09;
const OFFROAD_DRAG = 1.5;
const CAR_RADIUS = 15;

/**
 * One fixed step for one car. `control` is { steer (-1..1), throttle, brake, drift }.
 * Returns the corner speed the car should be under at the next bend, so the
 * caller can flash the BRAKE! cue before the bend, not in it.
 */
export function stepCar(car, track, dt, control) {
  const spec = car.spec;
  car.steer = control.steer;
  car.throttle = control.throttle;
  car.brake = control.brake;
  car.drift = control.drift;
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  // Split the velocity into forward and sideways parts.
  let fwd = car.vx * fx + car.vy * fy;
  let lat = -car.vx * fy + car.vy * fx;

    // Steering: full lock at low speed, less as the speed climbs; the handbrake
  // lets the nose swing round faster while the tail steps out. The wheel
  // turns toward full lock over a tenth of a second, so keyboard taps steer
  // instead of snapping the car sideways.
  car.steerSmooth += (control.steer - car.steerSmooth) * Math.min(1, 10 * dt);
  const speedFactor = Math.min(1, Math.abs(fwd) / 90);
  const highSpeedCut = 1 - 0.32 * Math.min(1, Math.abs(fwd) / spec.topSpeed);
  let turnRate = car.steerSmooth * STEER_MAX * Math.max(0.12, speedFactor) * highSpeedCut;
  if (control.drift && Math.abs(fwd) > 120) turnRate *= DRIFT_TURN_BOOST;
  car.angle += turnRate * dt;

  // Engine and brakes, along the (new) heading.
  const nx = Math.cos(car.angle);
  const ny = Math.sin(car.angle);
  if (control.throttle) fwd += spec.accel * dt;
  if (control.brake) {
    if (fwd > 20) fwd -= BRAKE_DECEL * dt;
    else fwd = Math.max(-REVERSE_MAX, fwd - spec.accel * 0.55 * dt);
  }
  // Rolling drag, and a hard cap so no car ever outruns its own top speed
  // (rubber-banding works by lowering the cap, never by raising it).
  fwd *= Math.exp(-DRAG * dt);
  if (fwd > spec.topSpeed) fwd = spec.topSpeed;

  // Grip: the sideways part decays toward zero. Normal grip bites hard;
  // drifting barely bites at all, which is the slide.
  car.drifting = control.drift && Math.abs(fwd) > 120 && Math.abs(control.steer) > 0.25;
  const grip = car.drifting ? DRIFT_GRIP : spec.grip;
  lat *= Math.exp(-grip * dt);
  car.braking = control.brake && fwd > 60;

  car.vx = fwd * nx - lat * ny;
  car.vy = fwd * ny + lat * nx;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);

  // Where the car is on the track now.
  const near = nearestSample(track, car.x, car.y, car.sample);
  car.sample = near.index;
  car.offset = signedOffset(track, car.sample, car.x, car.y);
  car.progress = track.arc[car.sample];
  const absOff = Math.abs(car.offset);

  // Dirt off the racing line: heavy drag and a dust trail.
  car.offroad = absOff > TRACK_HALF - 8;
  if (car.offroad) {
    const cut = Math.exp(-OFFROAD_DRAG * dt);
    car.vx *= cut;
    car.vy *= cut;
    car.speed = Math.hypot(car.vx, car.vy);
  }

  // The canyon wall: push the car back onto the road along the line from the
  // centreline to the car, kill the outward velocity, bleed speed and throw sparks.
  car.scraping = false;
  if (absOff > WALL_DIST) {
    const dx0 = car.x - track.x[car.sample];
    const dy0 = car.y - track.y[car.sample];
    const d0 = Math.hypot(dx0, dy0) || 1;
    const ux = dx0 / d0;
    const uy = dy0 / d0;
    const push = absOff - WALL_DIST;
    car.x -= ux * push;
    car.y -= uy * push;
    const outward = car.vx * ux + car.vy * uy;
    if (outward > 0) {
      car.vx -= ux * outward;
      car.vy -= uy * outward;
    }
    car.vx *= 0.94;
    car.vy *= 0.94;
    car.speed = Math.hypot(car.vx, car.vy);
    car.scraping = true;
  }

  // Unwrapped progress, so laps survive the start-line wraparound.
  let delta = car.progress - car.prevProgress;
  if (delta < -track.total / 2) delta += track.total;
  else if (delta > track.total / 2) delta -= track.total;
  car.unwrapped += delta;
  car.prevProgress = car.progress;

  // The corner speed the driver should be under at the next bend.
  const ahead = maxCurvatureAhead(track, car.sample, 60 + car.speed * 0.9);
  return ahead <= 0.0001 ? spec.topSpeed : Math.sqrt(LAT_MAX / ahead);
}

/** Two cars that touch push each other apart and trade a little speed. */
export function collideCars(cars) {
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = CAR_RADIUS * 2;
      if (d >= min || d === 0) continue;
      const push = (min - d) / 2;
      const ux = dx / d;
      const uy = dy / d;
      a.x -= ux * push;
      a.y -= uy * push;
      b.x += ux * push;
      b.y += uy * push;
      const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
      if (rel < 0) {
        a.vx += ux * rel * 0.4;
        a.vy += uy * rel * 0.4;
        b.vx -= ux * rel * 0.4;
        b.vy -= uy * rel * 0.4;
      }
    }
  }
}

/**
 * Lap counting for one car at `raceTime`. A lap only counts after the car
 * passed halfway round, so reversing back over the line cannot cheat one.
 * Returns true the moment the car finishes its last lap.
 */
export function countLap(car, track, raceTime) {
  if (car.finished) return false;
  if (!car.checkpoint && car.unwrapped - car.lapStart > track.total * 0.5) car.checkpoint = true;
  if (car.unwrapped < car.lapStart + track.total) return false;
  if (!car.checkpoint) return false;
  const lapTime = raceTime - car.lapStartTime;
  car.lapTimes.push(lapTime);
  if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
  car.lapsDone += 1;
  car.lap = car.lapsDone + 1;
  car.lapStart += track.total;
  car.lapStartTime = raceTime;
  car.checkpoint = false;
  if (car.lapsDone >= LAPS) {
    car.finished = true;
    car.finishTime = raceTime;
    return true;
  }
  return false;
}

/** Rank the field: laps done first, then distance along the current lap. */
export function rankCars(cars) {
  const order = [...cars].sort((a, b) => {
    if (a.lapsDone !== b.lapsDone) return b.lapsDone - a.lapsDone;
    return b.unwrapped - a.unwrapped;
  });
  for (let i = 0; i < order.length; i += 1) order[i].position = i + 1;
  return order;
}

/** Seconds between the leader and `car`, for the gap readout. */
export function gapToLeader(car, cars) {
  const leader = cars.find((c) => c.position === 1);
  if (!leader || leader === car) return 0;
  return (leader.unwrapped - car.unwrapped) / Math.max(60, car.speed);
}
