// Tumbleworks — the entry point: boots the world, runs the fixed-step
// loop, plays sounds for what the simulation reports (a crack when a beam
// snaps, a chime when a goal lands), and takes deterministic screenshots
// when ?shot=<name> is given.

import { STEP } from './config.js';
import { createWorld, stepWorld } from './world.js';
import { renderWorld, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { attachInput } from './input.js';
import { stageShot } from './shots.js';
import { playGoal, playSnap } from './audio.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || '20261129');

function fitCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

const world = createWorld(seed);
let screen = SCREEN_TITLE;
let mouse = { x: 0, y: 0, down: false };
let last = performance.now();
let acc = 0;
let goalsSeen = 0;

// Sounds for what just happened in the simulation: snaps crack, a newly
// finished goal chimes. Called after each batch of world steps.
function soundEvents() {
  if (world.physics.snapped.length > 0) playSnap();
  const done = Object.values(world.goalsDone).filter(Boolean).length;
  if (done > goalsSeen) playGoal();
  goalsSeen = done;
}

function tick(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (screen !== SCREEN_TITLE) {
    acc += dt;
    while (acc >= STEP) {
      stepWorld(world, STEP);
      acc -= STEP;
    }
    soundEvents();
  }
  renderWorld(ctx, canvas, world, screen, mouse);
  if (screen === SCREEN_PLAY) {
    const done = Object.values(world.goalsDone).filter(Boolean).length;
    status.textContent = `Score ${world.score} (best ${world.best}). ${done} of 3 goals done, `
      + `${world.stats.parts} parts built, budget ${world.spent}.`;
  }
  requestAnimationFrame(tick);
}

if (shotName) {
  // Screenshot mode: stage the scene, run it forward a fixed number of
  // steps, draw one frame and stop — the same seed always gives the same shot.
  const staged = stageShot(shotName, world);
  screen = staged.screen;
  const total = Math.round(staged.seconds / STEP);
  for (let i = 0; i < total; i += 1) stepWorld(world, STEP);
  fitCanvas();
  renderWorld(ctx, canvas, world, screen, mouse);
  // Paint once more on the next animation frame so the compositor picks up
  // the canvas content before a headless screenshot is taken.
  requestAnimationFrame(() => renderWorld(ctx, canvas, world, screen, mouse));
  document.title = `Tumbleworks — ${shotName}`;
} else {
  mouse = attachInput(canvas, world, () => { screen = SCREEN_PLAY; });
  requestAnimationFrame(tick);
}
