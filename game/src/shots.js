// Tumbleworks — screenshot scenes, revised. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, steered by a
// scripted builder, so the frame is what real play looks like and the same
// seed always gives the same frame. Used by ?shot=<name>&seed=<n>.
//
// Revised scenes show the new Wheel tool at work: a wheel rolls across the
// bridge deck in the bridge shot and over the tower's outriggers in the
// cover, and the castle shot keeps its blast aftermath.

import { FIELD, STEP } from './config.js';
import { GAP, STAR_Y, CASTLE, createWorld, pressAt, releaseAt, setTool } from './world.js';
import { addBody, explode, makeBall, makeBalloon, makeBox, makeRope, makeWheel } from './physics.js';
import { SCREEN_PLAY } from './render.js';

/** Lay a beam between two points, as if the player dragged it. */
function dragBeam(world, x1, y1, x2, y2, tool = 'beam') {
  setTool(world, tool);
  pressAt(world, x1, y1);
  releaseAt(world, x2, y2);
}

/** Give a freshly placed body a sideways shove, as if it were rolling in. */
function shoveRight(body, speed) {
  for (const p of body.points) p.px = p.x - speed;
}

/** A tall truss spire of near-square X-braced bays, rising just past the
 *  star line. Square bays matter: a wide, short bay is a near-mechanism that
 *  sags flat, while a square bay's diagonals genuinely resist collapse. */
function buildTower(world) {
  const base = 300, W = 46, H = 44, LEVELS = 8;
  for (let level = 0; level < LEVELS; level += 1) {
    const y0 = FIELD.groundY - level * H;
    const y1 = y0 - H;
    dragBeam(world, base - W / 2, y0, base + W / 2, y0);
    dragBeam(world, base - W / 2, y0, base + W / 2, y1);
    dragBeam(world, base + W / 2, y0, base - W / 2, y1);
    dragBeam(world, base - W / 2, y1, base + W / 2, y1);
  }
  // Diagonal outriggers from the first bay to the ground.
  dragBeam(world, base - W / 2, FIELD.groundY - H, base - 95, FIELD.groundY);
  dragBeam(world, base + W / 2, FIELD.groundY - H, base + 95, FIELD.groundY);
  // Guy ropes from the top of the spire to the ground pegs.
  const topY = FIELD.groundY - LEVELS * H;
  setTool(world, 'rope');
  pressAt(world, base, topY);
  releaseAt(world, 250, FIELD.groundY);
  pressAt(world, base, topY);
  releaseAt(world, 90, FIELD.groundY);
  // Balls parked beside the tower, ready to be dropped on it, and a wheel
  // resting to the left of the spire — kept well clear of x=500, where the
  // bridge's left pier is built in the cover scene: a pier dragged from a
  // point within snap range of the wheel would anchor to the wheel itself
  // and the whole bridge would lean as the wheel rolled away.
  addBody(world.physics, makeBall(base - 130, FIELD.groundY - 16, 16, 2));
  addBody(world.physics, makeBall(base + 150, FIELD.groundY - 16, 13, 2));
  addBody(world.physics, makeWheel(base - 170, FIELD.groundY - 18, 18, 3));
}

/** A raised truss bridge across the gap, with a wheel rolling over its
 *  deck. Every member shares joints with its neighbours, so the deck is
 *  held up by the piers and the diagonals instead of floating. */
function buildBridge(world) {
  const deck = FIELD.groundY - 46;
  const left = GAP.x - 60, right = GAP.x + GAP.w + 50, mid = GAP.x + GAP.w / 2;
  // Piers standing on the cliff tops.
  dragBeam(world, left, FIELD.groundY, left, deck);
  dragBeam(world, right, FIELD.groundY, right, deck);
  // Deck planks, sharing the midpoint joint.
  dragBeam(world, left, deck, mid, deck, 'plank');
  dragBeam(world, mid, deck, right, deck, 'plank');
  // Truss diagonals from the pier bases to the deck midpoint.
  dragBeam(world, left, FIELD.groundY, mid, deck);
  dragBeam(world, right, FIELD.groundY, mid, deck);
  // King post: a vertical from the midpoint up, with diagonals to both
  // pier tops — this is what stops the deck folding down around the middle.
  dragBeam(world, mid, deck, mid, deck - 46);
  dragBeam(world, mid, deck - 46, left, deck);
  dragBeam(world, mid, deck - 46, right, deck);
  // A wheel rolling rightwards across the deck, and a ball behind it.
  const wheel = makeWheel(left + 40, deck - 60, 18, 3);
  addBody(world.physics, wheel);
  shoveRight(wheel, 7);
  const ball = makeBall(left + 110, deck - 60, 13, 2);
  addBody(world.physics, ball);
  shoveRight(ball, 6);
}

/** The castle mid-collapse: blast it once, then let it fall. */
function collapseCastle(world) {
  explode(world.physics, CASTLE.x - 30, CASTLE.baseY - 100, 170, 900);
  // Balls dropped just above the castle to knock more blocks down — kept
  // below the star line so they never trip the tower goal by themselves.
  addBody(world.physics, makeBall(CASTLE.x - 260, 380, 16, 2));
  addBody(world.physics, makeBall(CASTLE.x - 180, 340, 13, 2));
}

/** The balloon lift: a crate on the ground left of the castle, a balloon
 *  above it tied on with a rope. The balloon floats up and hauls the crate
 *  over the castle wall — the crate ends up hanging high above the fort,
 *  higher than any block in it. */
function liftBalloon(world) {
  const crate = makeBox(880, FIELD.groundY - 26, 52, 52, 2);
  addBody(world.physics, crate);
  const balloon = makeBalloon(880, 420);
  addBody(world.physics, balloon);
  // Tie the balloon to the crate's top corners with two ropes: one rope
  // alone lets the crate swing and twist, two hold it level as it rises.
  // The ropes live on the balloon body, matching the auto-tie in world.js,
  // so undo and erase take them away with the balloon.
  for (const corner of [crate.points[0], crate.points[1]]) {
    const rope = makeRope(balloon.points[0], corner);
    world.physics.links.push(rope);
    balloon.links.push(rope);
  }
  // A second balloon, untied, drifting up on the left for scale — it
  // starts near the ground so it is still mid-sky, fully visible, when
  // the frame is taken at 1.5 s.
  addBody(world.physics, makeBalloon(300, 620));
}

/**
 * Set `world` to the named scene and return the screen to draw over it plus
 * how many seconds of real simulation the caller should run before the
 * frame is taken. Names: cover, tower, bridge, castle.
 */
export function stageShot(name, world) {
  // Staged scenes ignore the budget: they are built by the script, not bought.
  world.unlimited = true;
  if (name === 'tower') {
    buildTower(world);
    return { screen: SCREEN_PLAY, seconds: 2.5, best: 0 };
  }
  if (name === 'bridge') {
    buildBridge(world);
    return { screen: SCREEN_PLAY, seconds: 2.5, best: 0 };
  }
  if (name === 'castle') {
    collapseCastle(world);
    return { screen: SCREEN_PLAY, seconds: 2, best: 0 };
  }
  if (name === 'balloon') {
    liftBalloon(world);
    // 1.5 s: the crate is already above the castle wall and the tied
    // balloon is still mid-sky and fully visible — any longer and both
    // balloons are pressed against the ceiling behind the toolbar.
    return { screen: SCREEN_PLAY, seconds: 1.5, best: 0 };
  }
  // Cover: everything at once — tower, bridge, a wheel rolling over the
  // deck, and the castle under attack. The loose ball drops onto the right
  // cliff, not onto the bridge deck: a ball falling 400px onto the deck
  // smashes straight through it and the cover would show a wrecked bridge.
  buildTower(world);
  buildBridge(world);
  addBody(world.physics, makeBox(880, FIELD.groundY - 200, 52, 52, 2));
  addBody(world.physics, makeBall(920, 200, 16, 2));
  explode(world.physics, CASTLE.x - 40, CASTLE.baseY - 90, 120, 500);
  return { screen: SCREEN_PLAY, seconds: 2.2, best: 128 };
}

export { STAR_Y };
