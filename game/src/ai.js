// The AI drivers: every car, player included in the screenshot scenes, is
// driven by the same steering. A driver looks ahead along the centreline,
// aims for a point a little way up the road (on its own line through the
// corners), and brakes for the corner speed the bend ahead allows. Rubber
// banding keeps the field close: a car far ahead of the player eases off,
// one far behind finds a little extra pace. Nobody runs away, nobody is left
// alone at the back.

import { LAT_MAX, RUBBER } from './config.js';
import { maxCurvatureAhead } from './track.js';

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Drive one car for one step. `playerProgress` is the player's unwrapped
 * distance (null when the player is the car being driven, so no banding).
 * Returns { steer, throttle, brake, drift }.
 */
export function driveCar(car, track, playerProgress) {
  const spec = car.spec;
  // Aim for a point ahead on the car's own line through the corner.
  const lookahead = 55 + car.speed * 0.55;
  const steps = Math.max(1, Math.round(lookahead / track.spacing));
  const targetIndex = (car.sample + steps) % track.count;
  const tx = track.x[targetIndex] - track.ty[targetIndex] * car.lineOffset;
  const ty = track.y[targetIndex] + track.tx[targetIndex] * car.lineOffset;
  const desired = Math.atan2(ty - car.y, tx - car.x);
  const diff = wrapAngle(desired - car.angle);
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // The corner speed the bend ahead allows, from its sharpest point.
  const ahead = maxCurvatureAhead(track, car.sample, 50 + car.speed * 1.1);
  let targetSpeed = ahead <= 0.0001 ? spec.topSpeed : Math.sqrt(LAT_MAX / ahead);
  targetSpeed = Math.min(targetSpeed, spec.topSpeed * car.skill);

  // Rubber-banding against the player's progress: leaders ease off a touch,
  // backmarkers gain a touch, so the field stays a race the whole way.
  if (playerProgress !== null && !car.isPlayer) {
    const gap = playerProgress - car.unwrapped;
    const factor = Math.max(RUBBER.maxCut, Math.min(RUBBER.maxBoost, 1 + gap * RUBBER.perUnit));
    targetSpeed *= factor;
  }
  targetSpeed = Math.max(110, targetSpeed);

  const throttle = car.speed < targetSpeed;
  // Coast when only a touch over the corner speed; brake only when clearly too quick.
  const brake = car.speed > targetSpeed * 1.12;
  // Turn in hard for a hairpin while still quick: lift the handbrake and
  // let the tail step out, which is also what the drift smoke is for.
  const drift = Math.abs(diff) > 0.75 && car.speed > 170 && !brake;
  return { steer, throttle, brake, drift };
}
