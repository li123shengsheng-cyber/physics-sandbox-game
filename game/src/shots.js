// Tumbleworks — the staged scenes for screenshots. Each one starts a
// fresh world, builds with the same tools the player has, and runs the
// real simulation forward a fixed number of steps, so the frame shows
// genuine play and the same seed always gives the same frame. Used by
// ?shot=<name>&seed=<n>.
//
// The Wheel tool gets a starring role: a wheel rolls across the bridge
// deck in the bridge shot and over the tower's outriggers in the cover,
// while the castle shot keeps the dust of its blast.

import { FIELD, STEP } from './config.js';
import { GAP, STAR_Y, CASTLE, createWorld, pressAt, releaseAt, setTool } from './world.js';
import { addBody, explode, makeBall, makeBalloon, makeBox, makeRope, makeWheel } from './physics.js';
import { SCREEN_PLAY } from './render.js';

// Lay a beam between two points, as if the player dragged it.
function layBeam(world, x1, y1, x2, y2, tool = 'beam') {
  setTool(world, tool);
  pressAt(world, x1, y1);
  releaseAt(world, x2, y2);
}

// Give a freshly placed body a sideways shove, as if it were rolling in.
function pushRight(body, shove) {
  body.points.forEach((dot) => {
    dot.px = dot.x - shove;
  });
}

// A tall truss spire of near-square X-braced bays, rising just past the
// star line. Square bays matter: a wide, short bay is a near-mechanism
// that sags flat, while a square bay's diagonals genuinely resist collapse.
function raiseTower(world) {
  const base = 300;
  const bayW = 46;
  const bayH = 44;
  const levels = 8;
  // One bay's four members, as (x1, y1, x2, y2) in half-widths and
  // bay-heights from the bay's bottom edge: bottom, two diagonals, top.
  const bayMembers = [
    [-1, 0, 1, 0],
    [-1, 0, 1, -1],
    [1, 0, -1, -1],
    [-1, -1, 1, -1],
  ];
  for (let level = 0; level < levels; level += 1) {
    const y0 = FIELD.groundY - level * bayH;
    for (const [x1, y1, x2, y2] of bayMembers) {
      layBeam(world, base + (x1 * bayW) / 2, y0 + y1 * bayH, base + (x2 * bayW) / 2, y0 + y2 * bayH);
    }
  }
  // Diagonal outriggers from the first bay to the ground.
  layBeam(world, base - bayW / 2, FIELD.groundY - bayH, base - 95, FIELD.groundY);
  layBeam(world, base + bayW / 2, FIELD.groundY - bayH, base + 95, FIELD.groundY);
  // Guy ropes from the top of the spire to the ground pegs.
  const apexY = FIELD.groundY - levels * bayH;
  setTool(world, 'rope');
  for (const pegX of [250, 90]) {
    pressAt(world, base, apexY);
    releaseAt(world, pegX, FIELD.groundY);
  }
  // Balls parked beside the tower, ready to be dropped on it, and a wheel
  // resting to the left of the spire — kept well clear of x=500, where the
  // bridge's left pier is built in the cover scene: a pier dragged from a
  // point within snap range of the wheel would anchor to the wheel itself
  // and the whole bridge would lean as the wheel rolled away.
  const parked = [
    makeBall(base - 130, FIELD.groundY - 16, 16, 2),
    makeBall(base + 150, FIELD.groundY - 16, 13, 2),
    makeWheel(base - 170, FIELD.groundY - 18, 18, 3),
  ];
  for (const body of parked) addBody(world.physics, body);
}

// A raised truss bridge across the gap, with a wheel rolling over its
// deck. Every member shares joints with its neighbours, so the deck is
// held up by the piers and the diagonals instead of floating.
function spanBridge(world) {
  const deckY = FIELD.groundY - 46;
  const left = GAP.x - 60;
  const right = GAP.x + GAP.w + 50;
  const mid = GAP.x + GAP.w / 2;
  // Piers, deck planks, truss diagonals and the king post with its
  // diagonals — the king post is what stops the deck folding down around
  // the middle.
  const members = [
    [left, FIELD.groundY, left, deckY, 'beam'],
    [right, FIELD.groundY, right, deckY, 'beam'],
    [left, deckY, mid, deckY, 'plank'],
    [mid, deckY, right, deckY, 'plank'],
    [left, FIELD.groundY, mid, deckY, 'beam'],
    [right, FIELD.groundY, mid, deckY, 'beam'],
    [mid, deckY, mid, deckY - 46, 'beam'],
    [mid, deckY - 46, left, deckY, 'beam'],
    [mid, deckY - 46, right, deckY, 'beam'],
  ];
  for (const [x1, y1, x2, y2, tool] of members) layBeam(world, x1, y1, x2, y2, tool);
  // A wheel rolling rightwards across the deck, and a ball behind it.
  const roller = makeWheel(left + 40, deckY - 60, 18, 3);
  addBody(world.physics, roller);
  pushRight(roller, 7);
  const orb = makeBall(left + 110, deckY - 60, 13, 2);
  addBody(world.physics, orb);
  pushRight(orb, 6);
}

// The castle mid-collapse: blast it once, then let it fall.
function blastCastle(world) {
  explode(world.physics, CASTLE.x - 30, CASTLE.baseY - 100, 170, 900);
  // Balls dropped just above the castle to knock more blocks down — kept
  // below the star line so they never trip the tower goal by themselves.
  const drops = [
    [CASTLE.x - 260, 380, 16],
    [CASTLE.x - 180, 340, 13],
  ];
  for (const [bx, by, radius] of drops) addBody(world.physics, makeBall(bx, by, radius, 2));
}

// The balloon lift: a crate on the ground left of the castle, a balloon
// above it tied on with a rope. The balloon floats up and hauls the crate
// over the castle wall — the crate ends up hanging high above the fort,
// higher than any block in it.
function hoistBalloon(world) {
  const crate = makeBox(880, FIELD.groundY - 26, 52, 52, 2);
  addBody(world.physics, crate);
  const balloon = makeBalloon(880, 420);
  addBody(world.physics, balloon);
  // Tie the balloon to the crate's top corners with two ropes: one rope
  // alone lets the crate swing and twist, two hold it level as it rises.
  // The ropes live on the balloon body, matching the auto-tie in world.js,
  // so undo and erase take them away with the balloon.
  for (let c = 0; c < 2; c += 1) {
    const rope = makeRope(balloon.points[0], crate.points[c]);
    world.physics.links.push(rope);
    balloon.links.push(rope);
  }
  // A second balloon, untied, drifting up on the left for scale — it
  // starts near the ground so it is still mid-sky, fully visible, when
  // the frame is taken at 1.5 s.
  addBody(world.physics, makeBalloon(300, 620));
}

// One builder per named scene, returning how many seconds of real
// simulation the caller should run before the frame is taken.
const SHOT_BUILDERS = {
  tower(world) {
    raiseTower(world);
    return 2.5;
  },
  bridge(world) {
    spanBridge(world);
    return 2.5;
  },
  castle(world) {
    blastCastle(world);
    return 2;
  },
  balloon(world) {
    hoistBalloon(world);
    // 1.5 s: the crate is already above the castle wall and the tied
    // balloon is still mid-sky and fully visible — any longer and both
    // balloons are pressed against the ceiling behind the toolbar.
    return 1.5;
  },
};

// Set `world` to the named scene and return the screen to draw over it
// plus how many seconds of real simulation the caller should run before
// the frame is taken. Names: cover, tower, bridge, castle.
export function stageShot(name, world) {
  // Staged scenes ignore the budget: they are built by the script, not bought.
  world.unlimited = true;
  const build = SHOT_BUILDERS[name];
  if (build) {
    const seconds = build(world);
    return { screen: SCREEN_PLAY, seconds, best: 0 };
  }
  // Cover: everything at once — tower, bridge, a wheel rolling over the
  // deck, and the castle under attack. The loose ball drops onto the right
  // cliff, not onto the bridge deck: a ball falling 400px onto the deck
  // smashes straight through it and the cover would show a wrecked bridge.
  raiseTower(world);
  spanBridge(world);
  addBody(world.physics, makeBox(880, FIELD.groundY - 200, 52, 52, 2));
  addBody(world.physics, makeBall(920, 200, 16, 2));
  explode(world.physics, CASTLE.x - 40, CASTLE.baseY - 90, 120, 500);
  return { screen: SCREEN_PLAY, seconds: 2.2, best: 128 };
}

export { STAR_Y };
