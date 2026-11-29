// Tumbleworks — game state: tools, budget, goals, the castle to knock
// down and the gap to bridge. The world owns the physics and the score;
// the renderer only draws what the world holds.
//
// The Wheel tool rolls across bridges the way a ball never could, U takes
// back the last part placed and refunds it, right-click erases, and
// particles mark the action — dust where balls land hard, wood chips where
// beams snap, confetti when a goal lands. The bridge goal is checked by a
// walk over the link graph, which states the rule plainly: can you walk
// from the left cliff to the right one without leaving the build?

import { BUDGET, COSTS, FIELD, GOALS, PARTICLE_MAX, STEP, WHEEL } from './config.js';
import { makeRng, range } from './rng.js';
import {
  addAnchor, addBody, allPoints, bodyCentre, createPhysics, explode, highestBeamY,
  makeBall, makeBalloon, makeBeam, makeBox, makeLink, makeRope, makeSpring, makeWheel,
  nearestPoint, removeBody, bodyAt, stepPhysics,
} from './physics.js';

export const GAP = { x: 560, w: 200, y: 648 };
export const STAR_Y = 300;
export const CASTLE = { x: 1010, baseY: 648 };

// Confetti colours for a finished goal.
const CONFETTI_COLORS = ['#ffd94a', '#7be495', '#ff6b5e', '#8fb8d8', '#e5534b'];

// Pick the colour of one burst fleck: confetti draws from the party
// palette, chips are wood brown, everything else is dust tan.
function burstShade(world, kind) {
  if (kind === 'confetti') return CONFETTI_COLORS[Math.floor(world.rng() * CONFETTI_COLORS.length)];
  if (kind === 'chip') return '#c98f4a';
  return '#cbb98a';
}

// A burst of particles at (x, y): `kind` picks dust, wood chips or confetti.
export function spawnBurst(world, x, y, count, kind) {
  // Cap the live list: a burst that would overflow it is trimmed, oldest first.
  if (world.particles.length >= PARTICLE_MAX) {
    world.particles.splice(0, world.particles.length - PARTICLE_MAX + count);
  }
  let i = 0;
  while (i < count) {
    const dir = range(world.rng, 0, Math.PI * 2);
    const pace = range(world.rng, 30, kind === 'confetti' ? 260 : 140);
    const shade = burstShade(world, kind);
    const fleck = {};
    fleck.color = shade;
    fleck.x = x;
    fleck.y = y;
    fleck.vx = pace * Math.cos(dir);
    fleck.vy = pace * Math.sin(dir) - (kind === 'confetti' ? 120 : 40);
    fleck.age = 0;
    fleck.life = range(world.rng, 0.5, 1.1);
    fleck.size = range(world.rng, 2, kind === 'confetti' ? 6 : 4);
    world.particles.push(fleck);
    i += 1;
  }
}

export function createWorld(seed = 20261129) {
  const physics = createPhysics();
  physics.cliffs = [
    { x: 0, y: GAP.y, w: GAP.x, h: 72 },
    { x: GAP.x + GAP.w, y: GAP.y, w: FIELD.width - GAP.x - GAP.w, h: 72 },
  ];
  const world = { physics, rng: makeRng(seed), seed };
  world.tool = 'beam';
  world.paused = false;
  world.spent = 0;
  world.score = 0;
  world.message = '';
  world.messageAge = 0;
  world.best = 0;
  world.helpOpen = false;
  world.goalsDone = { tower: false, bridge: false, castle: false };
  world.castleBlocks = 0;
  world.castleFallen = 0;
  world.dragStart = null;
  world.dragCurrent = null;
  world.grabbed = null;
  world.windFrom = null;
  world.stats = { parts: 0, booms: 0, ballsDropped: 0 };
  world.shake = 0;
  // What the player placed, newest last: each entry is { body, link, cost }
  // so U can take it back and refund it. The castle is never on the stack.
  world.placed = [];
  world.particles = [];
  buildCastle(world);
  for (const pegX of [90, 250, FIELD.width - 90, FIELD.width - 250]) addAnchor(physics, pegX, FIELD.groundY);
  return world;
}

// A little block castle on the right cliff, waiting to be knocked over.
// Rows sit exactly on each other (no drop, no jitter) so the castle stands
// still until the player hits it.
export function buildCastle(world) {
  const { physics } = world;
  const rowSpecs = [
    { size: 54, count: 3 },
    { size: 54, count: 3 },
    { size: 46, count: 2 },
    { size: 46, count: 2 },
    { size: 38, count: 1 },
  ];
  let cursorY = CASTLE.baseY - 2;
  world.castleBlocks = 0;
  const rows = [];
  for (const spec of rowSpecs) {
    const boxes = [];
    for (let i = 0; i < spec.count; i += 1) {
      const shift = (i - (spec.count - 1) / 2) * (spec.size + 4);
      const bx = CASTLE.x + shift;
      const piece = makeBox(bx, cursorY - 19, spec.size, 38, 2);
      piece.castle = true;
      addBody(physics, piece);
      world.castleBlocks += 1;
      boxes.push(piece);
    }
    rows.push(boxes);
    cursorY -= 38;
  }
  // A small cap block on top, so the castle reads as a finished little fort.
  const cap = makeBox(CASTLE.x, cursorY - 15, 30, 30, 1);
  cap.castle = true;
  addBody(physics, cap);
  world.castleBlocks += 1;
  // Pin the castle together: each upper box is linked to the box below its
  // centre. Point-to-point contact alone cannot hold a stack of crates —
  // coincident corners have no direction to push along — so the castle is
  // a little truss, like the player's tower. The links are kind 'box', so
  // they are invisible and snap at strain 0.6: a bomb blast tears the
  // castle apart and the blocks tumble free.
  const tieRow = (upper, lowers) => {
    // Corner pairs that tie one box to the one below it: bottom to bottom
    // and top to top hold the row exactly one row-height above; one
    // diagonal triangulates the pair so the upper box cannot rotate or
    // shear — two parallel links alone form a four-bar that lets the box
    // swing down and rest on the ground. Both diagonals: a single diagonal,
    // always sloping the same way, shears the whole castle sideways under
    // gravity. Cross-bracing, like the player's tower, is symmetric and
    // stays put.
    const tiePairs = [[2, 2], [3, 3], [0, 0], [1, 1], [0, 2], [1, 3]];
    for (const box of upper) {
      const mid = bodyCentre(box);
      const nearest = lowers.reduce((best, low) => {
        const gap = Math.abs(bodyCentre(low).x - mid.x);
        if (best === null || gap < best.gap) return { box: low, gap };
        return best;
      }, null);
      if (!nearest) continue;
      for (const [upIdx, lowIdx] of tiePairs) {
        physics.links.push(makeLink(box.points[upIdx], nearest.box.points[lowIdx], 1, 'box'));
      }
    }
  };
  let row = 1;
  while (row < rows.length) {
    tieRow(rows[row], rows[row - 1]);
    row += 1;
  }
  tieRow([cap], rows[rows.length - 1]);
}

export function canAfford(world, tool) {
  return world.unlimited || world.spent + (COSTS[tool] || 0) <= BUDGET;
}

export function setTool(world, tool) {
  world.tool = tool;
  world.dragStart = null;
  world.grabbed = null;
}

export function togglePause(world) {
  world.paused = !world.paused;
  world.physics.paused = world.paused;
}

// Show a toast message and restart its timer.
function setMessage(world, text) {
  world.message = text;
  world.messageAge = 0;
}

// Take back the last thing the player placed, and refund its cost.
export function undoLast(world) {
  const popped = world.placed.pop();
  if (!popped) {
    setMessage(world, 'Nothing to undo');
    return;
  }
  if (popped.body) removeBody(world.physics, popped.body);
  if (popped.link) {
    const idx = world.physics.links.indexOf(popped.link);
    if (idx >= 0) world.physics.links.splice(idx, 1);
  }
  world.spent = Math.max(0, world.spent - popped.cost);
  world.stats.parts = Math.max(0, world.stats.parts - 1);
  setMessage(world, 'Undone — refunded');
}

// Remove the player-built body under (x, y), if any. The castle is safe.
export function eraseAt(world, x, y) {
  const target = bodyAt(world.physics, x, y);
  if (!target || target.castle) return;
  removeBody(world.physics, target);
  const kept = [];
  for (const entry of world.placed) {
    if (entry.body !== target) kept.push(entry);
  }
  world.placed = kept;
  world.stats.parts = Math.max(0, world.stats.parts - 1);
  setMessage(world, 'Part removed');
}

export function clearBuilt(world) {
  const { physics } = world;
  // Drop every player-built part; the castle is rebuilt from scratch.
  physics.bodies = [];
  physics.links = [];
  world.spent = 0;
  world.stats.parts = 0;
  world.castleBlocks = 0;
  world.castleFallen = 0;
  world.placed = [];
  world.particles = [];
  buildCastle(world);
  for (const pegX of [90, 250, FIELD.width - 90, FIELD.width - 250]) addAnchor(physics, pegX, FIELD.groundY);
  world.goalsDone.bridge = false;
  setMessage(world, 'Cleared — build again!');
}

// The point a drag snaps to: any joint within 30px, but a pinned ground
// peg only within 16px — snapping a tower foot to a peg from far away pins
// one foot and the tower rotates around it, so pegs take a deliberate aim.
function snapToJoint(physics, x, y) {
  const joint = nearestPoint(physics, x, y, 30);
  if (!joint) return null;
  const onPeg = physics.anchors.includes(joint);
  const tooFar = onPeg && Math.hypot(joint.x - x, joint.y - y) > 16;
  return tooFar ? null : joint;
}

// Remember a placement on the undo stack and charge for it.
function recordPlacement(world, body, link, tool) {
  const cost = COSTS[tool] || 0;
  world.placed.push({ body: body || null, link: link || null, cost });
  world.spent += cost;
  world.stats.parts += 1;
}

// Find the crate sitting just below (x, y) that a fresh balloon would
// lift: the nearest box under the drop point, close enough to rope.
function crateBelow(world, x, y) {
  for (const candidate of world.physics.bodies) {
    if (candidate.kind !== 'box' || candidate.castle) continue;
    const mid = bodyCentre(candidate);
    const under = Math.abs(mid.x - x) < 90 && mid.y > y && mid.y - y < 280;
    if (under) return candidate;
  }
  return undefined;
}

// What a click does for each tool that places or acts at a point. Drag
// tools (beam, plank, spring, rope) are not here: they fall through to
// the drag-start code in pressAt.
const PRESS_HANDLERS = {
  ball(world, x, y) {
    if (!canAfford(world, 'ball')) {
      refuse(world, 'Out of budget!');
      return;
    }
    const ball = makeBall(x, y, 16, 2);
    addBody(world.physics, ball);
    recordPlacement(world, ball, null, 'ball');
    world.stats.ballsDropped += 1;
  },
  box(world, x, y) {
    if (!canAfford(world, 'box')) {
      refuse(world, 'Out of budget!');
      return;
    }
    const box = makeBox(x, y, 52, 52, 2);
    addBody(world.physics, box);
    recordPlacement(world, box, null, 'box');
  },
  wheel(world, x, y) {
    if (!canAfford(world, 'wheel')) {
      refuse(world, 'Out of budget!');
      return;
    }
    const wheel = makeWheel(x, y, WHEEL.radius, 3);
    addBody(world.physics, wheel);
    recordPlacement(world, wheel, null, 'wheel');
  },
  balloon(world, x, y) {
    if (!canAfford(world, 'balloon')) {
      refuse(world, 'Out of budget!');
      return;
    }
    const balloon = makeBalloon(x, y);
    addBody(world.physics, balloon);
    // Dropped right above a crate, the balloon ties itself on: two ropes
    // to the crate's top corners, so one click lifts the crate instead of
    // asking the player to rope it by hand. The ropes live on the balloon
    // body, so undo and erase take them away with it.
    const crate = crateBelow(world, x, y);
    let note;
    if (crate) {
      for (let c = 0; c < 2; c += 1) {
        const rope = makeRope(balloon.points[0], crate.points[c]);
        world.physics.links.push(rope);
        balloon.links.push(rope);
      }
      note = 'Balloon tied to the crate — up it goes!';
    } else {
      note = 'Balloon away! Drop one over a crate to lift it, or tie it with rope (6)';
    }
    recordPlacement(world, balloon, null, 'balloon');
    setMessage(world, note);
  },
  bomb(world, x, y) {
    explode(world.physics, x, y);
    world.stats.booms += 1;
    world.shake = 10;
  },
  erase(world, x, y) {
    eraseAt(world, x, y);
  },
  grab(world, x, y) {
    const held = bodyAt(world.physics, x, y);
    if (held) world.grabbed = { body: held, ox: x, oy: y };
  },
  wind(world, x, y) {
    world.windFrom = { x, y };
  },
};

// Begin a drag (beam / plank / spring / rope / grab / wind).
export function pressAt(world, x, y) {
  const handler = PRESS_HANDLERS[world.tool];
  if (handler) {
    handler(world, x, y);
    return;
  }
  // Drag tools: remember the start, snapping to a nearby point or peg.
  const snap = snapToJoint(world.physics, x, y);
  world.dragStart = snap ? { x: snap.x, y: snap.y, point: snap } : { x, y, point: null };
  world.dragCurrent = { x, y };
}

// Move the pointer while a drag is in progress.
export function moveAt(world, x, y) {
  world.dragCurrent = { x, y };
  const held = world.grabbed;
  if (held) {
    const shiftX = x - held.ox;
    const shiftY = y - held.oy;
    for (let i = 0; i < held.body.points.length; i += 1) {
      const dot = held.body.points[i];
      if (dot.pinned) continue;
      dot.x += shiftX;
      dot.y += shiftY;
      dot.px += shiftX;
      dot.py += shiftY;
    }
    held.ox = x;
    held.oy = y;
  }
  if (world.windFrom) {
    world.physics.wind += (x - world.windFrom.x) * 0.9;
    world.windFrom = { x, y };
  }
}

// Tie two points with a spring or a rope. Both ends must be real joints;
// returns false when the drag never landed on a second one.
function layLink(world, dragStart, snapEnd, tool) {
  const { physics } = world;
  const startPt = dragStart.point || snapToJoint(physics, dragStart.x, dragStart.y);
  const endPt = snapEnd;
  if (!startPt || !endPt || startPt === endPt) return false;
  const link = tool === 'spring' ? makeSpring(startPt, endPt) : makeRope(startPt, endPt);
  physics.links.push(link);
  recordPlacement(world, null, link, tool);
  return true;
}

// Lay a beam or plank, snapping its ends onto the shared points
// themselves (not copies of their coordinates): the points are what the
// links hold, so a beam that only copied a point's position would hang
// from nothing.
function layBeamPart(world, dragStart, snapEnd, tool, x, y) {
  const { physics } = world;
  const endX = snapEnd ? snapEnd.x : x;
  const endY = snapEnd ? snapEnd.y : y;
  const width = tool === 'plank' ? 16 : 7;
  const beam = makeBeam(dragStart.x, dragStart.y, endX, endY, width, 1);
  if (dragStart.point) {
    beam.points[0] = dragStart.point;
    beam.links[0].a = dragStart.point;
  }
  if (snapEnd) {
    beam.points[1] = snapEnd;
    beam.links[0].b = snapEnd;
  }
  addBody(physics, beam);
  recordPlacement(world, beam, null, tool);
}

// Finish a drag: lay the beam/plank/spring/rope.
export function releaseAt(world, x, y) {
  const { tool, physics, dragStart } = world;
  world.grabbed = null;
  world.windFrom = null;
  const noDrag = !dragStart || tool === 'grab' || tool === 'wind';
  if (noDrag) {
    world.dragStart = null;
    return;
  }
  const spanX = x - dragStart.x;
  const spanY = y - dragStart.y;
  const dragLen = Math.hypot(spanX, spanY);
  if (dragLen < 24) {
    world.dragStart = null;
    return;
  }
  if (!canAfford(world, tool)) {
    refuse(world, 'Out of budget!');
    world.dragStart = null;
    return;
  }
  const snapEnd = snapToJoint(physics, x, y);
  let placed = true;
  if (tool === 'spring' || tool === 'rope') {
    placed = layLink(world, dragStart, snapEnd, tool);
  } else {
    layBeamPart(world, dragStart, snapEnd, tool, x, y);
  }
  world.dragStart = null;
  if (placed) world.dragCurrent = null;
}

function refuse(world, text) {
  setMessage(world, text);
}

// Cheer a finished goal: a toast plus a burst of confetti at mid-field.
function cheerGoal(world, text) {
  setMessage(world, text);
  spawnBurst(world, FIELD.width / 2, 220, 40, 'confetti');
}

// Walk the link graph: can you walk from the left cliff to the right one
// without leaving the build? Points in the pit (below the cliff tops) do
// not count — debris that fell in is not a bridge.
function bridgeConnected(physics) {
  // Balloons never count as bridge deck: a balloon drifting over the gap
  // is not a walkable path, even if it brushes a deck joint.
  const deckPts = allPoints(physics).filter((dot) => dot.y < FIELD.groundY + 12 && !dot.buoyant);
  const inSet = new Set(deckPts);
  const neighbours = new Map();
  for (const dot of deckPts) neighbours.set(dot, []);
  const join = (a, b) => {
    neighbours.get(a).push(b);
    neighbours.get(b).push(a);
  };
  for (const link of physics.links) {
    if (link.kind === 'rope') continue;
    if (inSet.has(link.a) && inSet.has(link.b)) join(link.a, link.b);
  }
  // Points touching within 12px count as joined, as planks laid end to end do.
  for (let i = 0; i < deckPts.length; i += 1) {
    for (let j = i + 1; j < deckPts.length; j += 1) {
      const touching = Math.hypot(deckPts[i].x - deckPts[j].x, deckPts[i].y - deckPts[j].y) < 12;
      if (touching) join(deckPts[i], deckPts[j]);
    }
  }
  const visited = new Set();
  const queue = deckPts.filter((dot) => dot.x < GAP.x);
  for (const dot of queue) visited.add(dot);
  let head = 0;
  while (head < queue.length) {
    const dot = queue[head];
    head += 1;
    if (dot.x > GAP.x + GAP.w) return true;
    for (const next of neighbours.get(dot)) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return false;
}

// Score the goals from the live world; called once a second.
export function checkGoals(world) {
  const { physics } = world;
  const peak = highestBeamY(physics);
  const towerHigh = FIELD.groundY - peak >= FIELD.groundY - STAR_Y;
  if (!world.goalsDone.tower && towerHigh) {
    world.goalsDone.tower = true;
    cheerGoal(world, 'Tower goal! You reached the star line ★');
  }
  // Bridge: the deck forms a continuous path across the gap.
  if (!world.goalsDone.bridge && bridgeConnected(physics)) {
    world.goalsDone.bridge = true;
    cheerGoal(world, 'Bridge goal! You spanned the gap ★');
  }
  // Castle: count castle blocks that have toppled off their perch.
  const fallen = physics.bodies.reduce((count, body) => {
    if (!body.castle) return count;
    const mid = bodyCentre(body);
    const offPerch = Math.abs(mid.x - CASTLE.x) > 130 || mid.y > CASTLE.baseY - 10;
    return offPerch ? count + 1 : count;
  }, 0);
  world.castleFallen = fallen;
  const allDown = world.castleBlocks > 0 && fallen >= world.castleBlocks;
  if (!world.goalsDone.castle && allDown) {
    world.goalsDone.castle = true;
    cheerGoal(world, 'Castle goal! Every block is down ★');
  }
  const done = Object.values(world.goalsDone).reduce((n, met) => n + (met ? 1 : 0), 0);
  world.score = done * 50 + Math.min(40, world.stats.parts * 2) + world.stats.booms * 0;
  if (world.score > world.best) world.best = world.score;
}

// Age one particle a step: drift, fall, fade.
function ageParticle(fleck, dt) {
  fleck.age += dt;
  fleck.x += dt * fleck.vx;
  fleck.y += dt * fleck.vy;
  fleck.vy += dt * 500;
  fleck.vx *= 0.98;
}

// One fixed step of the whole game.
export function stepWorld(world, dt = STEP) {
  stepPhysics(world.physics, dt);
  // Turn this step's physics events into particles: dust where balls and
  // wheels landed hard, wood chips where a beam snapped.
  const bursts = [
    { events: world.physics.impacts, kind: 'dust', count: 3 },
    { events: world.physics.snapped, kind: 'chip', count: 5 },
  ];
  for (const burst of bursts) {
    for (const hit of burst.events) spawnBurst(world, hit.x, hit.y, burst.count, burst.kind);
  }
  // Particles drift, fall and fade.
  for (const fleck of world.particles) ageParticle(fleck, dt);
  world.particles = world.particles.filter((fleck) => fleck.age < fleck.life);
  world.messageAge += dt;
  if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 30);
  world.checkTimer = (world.checkTimer || 0) + dt;
  if (world.checkTimer >= 1) {
    world.checkTimer = 0;
    checkGoals(world);
  }
}
