// Boot and the one loop: input is read every frame, the race advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four screens: title
// (pick a buggy), countdown, race, paused and results.
//
// ?seed=N fixes the race. ?shot=cover|corner|battle|finish (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, CARS, STEP } from './config.js';
import { createRandom } from './random.js';
import { buildTrack } from './track.js';
import { createRace, stepRace } from './race.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_PAUSED, SCREEN_RACE, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
/** The title screen's car cards, in logical field coordinates (see render.js). */
const CARD_X = [170, 490, 810];
const CARD_Y = 190;
const CARD_W = 300;
const CARD_H = 250;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const track = buildTrack();
const renderer = createRenderer(canvas, track, createRandom(seed));
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const staged = stageShot(name, track, createRandom(seed));
  let painted = 0;
  function paint() {
    renderer.draw(staged.race, staged.screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let selected = 2;
  let bestMs = readBest();
  let race = createRace(track, createRandom(seed), selected);
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.unlock();
    race = createRace(track, createRandom(seed), selected);
    audio.countdown();
    screen = SCREEN_COUNTDOWN;
    announce(`Racing in the ${CARS[selected].name}. 3, 2, 1, go!`);
  }

  function finishRace() {
    screen = SCREEN_RESULTS;
    audio.finish();
    const ms = Math.round(race.results.time * 1000);
    if (bestMs === 0 || ms < bestMs) {
      bestMs = ms;
      saveBest(ms);
    }
    announce(`Finished P${race.results.position} of 6 in ${race.results.time.toFixed(1)} seconds.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    const pick = input.takeCarPick();
    const click = input.takeClick();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (pick >= 0 && screen === SCREEN_TITLE) {
      selected = pick;
      announce(`${CARS[selected].name} selected.`);
    }
    let cardClicked = false;
    if (click && screen === SCREEN_TITLE) {
      for (let i = 0; i < 3; i += 1) {
        if (click.x >= CARD_X[i] && click.x <= CARD_X[i] + CARD_W && click.y >= CARD_Y && click.y <= CARD_Y + CARD_H) {
          selected = i;
          cardClicked = true;
          announce(`${CARS[selected].name} selected.`);
        }
      }
    }
    if (actions & ACTION_CONFIRM) {
      audio.unlock();
      if (screen === SCREEN_TITLE && !cardClicked) startRace();
      else if (screen === SCREEN_RESULTS) startRace();
      else if (screen === SCREEN_PAUSED) screen = SCREEN_RACE;
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_RACE || screen === SCREEN_COUNTDOWN) {
        screen = SCREEN_PAUSED;
        audio.idle();
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_RACE;
        announce('Racing.');
      }
    }
    if (click && screen === SCREEN_RESULTS) startRace();
  }

  function step() {
    if (screen !== SCREEN_RACE && screen !== SCREEN_COUNTDOWN) return;
    const control = {
      steer: input.steer(),
      throttle: input.throttle(),
      brake: input.brake(),
      drift: input.drift(),
    };
    stepRace(race, control, STEP);
    if (screen === SCREEN_COUNTDOWN && race.phase === 'race') screen = SCREEN_RACE;
    if (race.phase === 'done' && screen !== SCREEN_RESULTS) finishRace();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_RACE || screen === SCREEN_COUNTDOWN) {
      while (accumulator >= STEP && (screen === SCREEN_RACE || screen === SCREEN_COUNTDOWN)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const player = race.cars[race.playerIndex];
    if (screen === SCREEN_RACE || screen === SCREEN_COUNTDOWN) {
      audio.update(player.speed / player.spec.topSpeed, player.drifting, player.scraping);
    } else if (screen !== SCREEN_TITLE) {
      audio.idle();
    }
    const view = {
      ...race,
      choices: CARS,
      selected,
      bestMs,
    };
    renderer.draw(view, screen);
  }

  // Leaving the tab pauses a running game rather than letting the race run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (screen === SCREEN_RACE || screen === SCREEN_COUNTDOWN)) {
      screen = SCREEN_PAUSED;
      audio.idle();
      announce('Paused.');
    }
  });

  announce('Dust Devil Dash. Pick a buggy, then press Space to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
