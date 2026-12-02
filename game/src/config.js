// Every tuning number, colour and track point for Dust Devil Dash in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** 3 laps, 6 cars (you + 5 AI). */
export const LAPS = 3;
export const CAR_COUNT = 6;

/** How many km/h one track unit per second reads as on the speedometer. */
export const KMH_PER_UNIT = 0.6;

/**
 * The track's centreline, a hooked lightning bolt through a desert canyon:
 * a long dusty straight along the bottom (the finish line lives on it), up the
 * right wall, a hairpin at the top-right, a zig-zag down the middle, a second
 * hairpin at the top-left, then down the left wall back to the straight.
 * Closed loop: the last point joins back to the first.
 */
export const TRACK_POINTS = [
  [200, 600], [1100, 600],
  [1170, 520], [1150, 380],
  [1100, 240], [990, 170],
  [830, 150],
  [720, 230], [640, 350],
  [560, 430], [470, 330],
  [380, 200], [280, 165],
  [180, 200],
  [140, 330], [150, 470],
];

/** Half the drivable width of the track, in units. */
export const TRACK_HALF = 48;
/** Past this distance from the centreline the canyon wall stops the car. */
export const WALL_DIST = 58;

/** Steering: radians per second at full lock, before the speed falloff. */
export const STEER_MAX = 3.1;
/** How hard a car can corner before the AI (and the BRAKE! cue) says slow down. */
export const LAT_MAX = 430;
/** Handbrake drift: extra turn and much less lateral grip while held. */
export const DRIFT_TURN_BOOST = 1.35;
export const DRIFT_GRIP = 1.4;
export const GRIP_NORMAL = 7.0;

/** The three rally buggies. Same rules, different silhouettes and handling. */
export const CARS = [
  {
    id: 'dart',
    name: 'DART',
    blurb: 'Leaps off the line, grips hard.',
    color: '#ffcf3f',
    topSpeed: 332,
    accel: 305,
    grip: 7.6,
    length: 27,
    width: 17,
    shape: 'dart',
  },
  {
    id: 'hauler',
    name: 'HAULER',
    blurb: 'Fastest on the straight, slides wide.',
    color: '#e5484d',
    topSpeed: 368,
    accel: 238,
    grip: 6.1,
    length: 37,
    width: 16,
    shape: 'hauler',
  },
  {
    id: 'rover',
    name: 'ROVER',
    blurb: 'Quick everywhere, wild nowhere.',
    color: '#2f9e6e',
    topSpeed: 348,
    accel: 268,
    grip: 6.9,
    length: 31,
    width: 18,
    shape: 'rover',
  },
];

/** The AI field's colours (the player's car keeps its chosen buggy colour). */
export const AI_COLORS = ['#4a7dd6', '#9b59d0', '#f2762e', '#37b6a5', '#d6457a'];

/** AI rubber-banding: leaders ease off, backmarkers catch up, the field stays close. */
export const RUBBER = { maxBoost: 1.07, maxCut: 0.93, perUnit: 0.00012 };

export const PALETTE = {
  backdrop: '#241708',
  sand: '#d9a860',
  sandDeep: '#c98f4a',
  sandLight: '#e8c07e',
  dirt: '#bd8f52',
  dirtInner: '#c89f63',
  trackEdge: '#7d4f27',
  line: '#f5e6c8',
  rock: '#8d6b4a',
  rockDark: '#6e5236',
  cactus: '#4d7a3a',
  cactusDark: '#3a5c2c',
  text: '#ffe9b0',
  muted: '#d8b98a',
  panel: 'rgba(28, 16, 5, 0.78)',
  panelEdge: '#ffb347',
  danger: '#ff5a3c',
  good: '#7ee081',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best final time is kept between visits (this browser only). */
export const BEST_KEY = 'dust-devil-dash.best-ms';
