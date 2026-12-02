// The screenshot scenes behind ?shot=cover|corner|battle|finish. Each one
// plays the real rules forward from a fresh race, steered by the same
// autopilot that drives the AI cars, so the frame is what a short race really
// looks like and the same seed always gives the same frame.

import { STEP } from './config.js';
import { createRace, skipCountdown, stepRace } from './race.js';
import { SCREEN_RACE, SCREEN_RESULTS } from './render.js';

/** The player's buggy for every scene: the balanced rover, in the middle of the field. */
const SHOT_CAR = 2;

function drive(race, playerOverride) {
  stepRace(race, playerOverride ?? null, STEP);
}

function runUntil(race, done, maxSeconds) {
  const steps = Math.floor(maxSeconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    drive(race, null);
    if (done(race)) break;
  }
  return race;
}

function nearestRivalDistance(race) {
  const player = race.cars[race.playerIndex];
  let min = Infinity;
  for (const car of race.cars) {
    if (car.isPlayer) continue;
    const d = Math.hypot(car.x - player.x, car.y - player.y);
    if (d < min) min = d;
  }
  return min;
}

/**
 * Set `race` to the named scene and return the screen to draw over it.
 * Cover: lap 2, a quarter of the way round, the field still bunched. Corner:
 * the player drifting through a hairpin, smoke and skid marks showing.
 * Battle: nose-to-tail with a rival. Finish: the results screen, final time
 * and position big.
 */
export function stageShot(name, track, random) {
  const race = createRace(track, random, SHOT_CAR);
  race.cars[race.playerIndex].skill = 1.0;
  skipCountdown(race);
  if (name === 'corner') {
    let drifting = 0;
    const steps = Math.floor(150 / STEP);
    for (let i = 0; i < steps; i += 1) {
      const player = race.cars[race.playerIndex];
      const sharp = track.curv[player.sample] > 0.008;
      if (drifting > 0) {
        const steer = player.speed > 100 ? 1 : 0;
        drive(race, { steer, throttle: true, brake: false, drift: true });
        drifting -= 1;
        // Stop mid-drift, while the speed is still up and the smoke is fresh.
        if (drifting <= Math.floor(0.4 / STEP)) break;
      } else if (sharp && player.speed > 150) {
        drifting = Math.floor(0.8 / STEP);
      } else {
        drive(race, null);
      }
    }
    return { race, screen: SCREEN_RACE };
  }
  if (name === 'battle') {
    let close = 0;
    const steps = Math.floor(120 / STEP);
    for (let i = 0; i < steps; i += 1) {
      drive(race, null);
      // Past the start: the grid is bunched by definition, a battle is not.
      if (race.raceTime < 5) continue;
      if (nearestRivalDistance(race) < 55) {
        close += 1;
        if (close >= 30) break;
      } else close = 0;
    }
    return { race, screen: SCREEN_RACE };
  }
  if (name === 'finish') {
    runUntil(race, (r) => r.phase === 'done', 420);
    return { race, screen: SCREEN_RESULTS };
  }
  // Cover (and any unknown name): lap 2, part-way round, field bunched.
  runUntil(
    race,
    (r) => {
      const player = r.cars[r.playerIndex];
      return player.lap >= 2 && player.unwrapped - player.lapStart > r.track.total * 0.2;
    },
    120,
  );
  return { race, screen: SCREEN_RACE };
}
