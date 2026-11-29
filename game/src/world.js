// Tumbleworks — game state: tools, budget, goals, the castle to knock
// down and the gap to bridge. The world owns the physics and the score;
// the renderer only draws what the world holds.
//
// The Wheel tool rolls across bridges the way a ball never could, U takes
// back the last part placed and refunds it, right-click erases, and
// particles mark the action — dust where balls land hard, wood chips where
// beams snap, confetti when a goal lands. The bridge goal is checked by a
// breadth-first walk over the link graph, which states the rule plainly:
// can you walk from the left cliff to the right one without leaving the
// build?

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

// A burst of particles at (x, y): `kind` picks dust, wood chips or confetti.
export function spawnBurst(world, x, y, count, kind) {
  // Cap the live list: a burst that would overflow it is trimmed, oldest first.
  if (world.particles.length >= PARTICLE_MAX) {
    world.particles.splice(0, world.particles.length - PARTICLE_MAX + count);
  }
  for (let i = 0; i < count; i += 1) {
    const angle = range(world.rng, 0, Math.PI * 2);
    const speed = range(world.rng, 30, kind === 'confetti' ? 260 : 140);
    const color = kind === 'confetti'
      ? CONFETTI_COLORS[Math.floor(world.rng() * CONFETTI_COLORS.length)]
      : kind === 'chip' ? '#c98f4a' : '#cbb98a';
    world.particles.push({
      color,
      x, y,
      vx: speed * Math.cos(angle),
      vy: speed * Math.sin(angle) - (kind === 'confetti' ? 120 : 40),
      age: 0, life: range(world.rng, 0.5, 1.1),
      size: range(world.rng, 2, kind === 'confetti' ? 6 : 4),
    });
  }
}

export function createWorld(seed = 20261129) {
  const physics = createPhysics();
  physics.cliffs = [
    { x: 0, y: GAP.y, w: GAP.x, h: 72 },
    { x: GAP.x + GAP.w, y: GAP.y, w: FIELD.width - GAP.x - GAP.w, h: 72 },
  ];
  const world = {
    physics,
    rng: makeRng(seed),
    seed,
    tool: 'beam',
    paused: false,
    spent: 0,
    score: 0,
    message: '',
    messageAge: 0,
    best: 0,
    helpOpen: false,
    goalsDone: { tower: false, bridge: false, castle: false },
    castleBlocks: 0,
    castleFallen: 0,
    dragStart: null,
    dragCurrent: null,
    grabbed: null,
    windFrom: null,
    stats: { parts: 0, booms: 0, ballsDropped: 0 },
    shake: 0,
    // What the player placed, newest last: each entry is { body, link, cost }
    // so U can take it back and refund it. The castle is never on the stack.
    placed: [],
    particles: [],
  };
  buildCastle(world);
  addAnchor(physics, 90, FIELD.groundY);
  addAnchor(physics, 250, FIELD.groundY);
  addAnchor(physics, FIELD.width - 90, FIELD.groundY);
  addAnchor(physics, FIELD.width - 250, FIELD.groundY);
  return world;
}

// A little block castle on the right cliff, waiting to be knocked over.
// Rows sit exactly on each other (no drop, no jitter) so the castle stands
// still until the player hits it.
export function buildCastle(world) {
  const { physics } = world;
  const sizes = [
    54, 54, 46, 46, 38,
  ];
  let y = CASTLE.baseY - 2;
  world.castleBlocks = 0;
  const rows = [];
  for (let row = 0; row < sizes.length; row += 1) {
    const w = sizes[row];
    let count;
    if (row < 2) count = 3;
    else if (row < 4) count = 2;
    else count = 1;
    // No stagger: the rows sit exactly aligned. The inter-box links hold
    // the stack rigid, so corner coincidence is harmless here — and any
    // offset makes the leaning stack creep sideways as it settles.
    const stagger = 0;
    const boxes = [];
    for (let i = 0; i < count; i += 1) {
      const offset = (i - (count - 1) / 2) * (w + 4);
      const x = CASTLE.x + stagger + offset;
      const piece = makeBox(x, y - 19, w, 38, 2);
      piece.castle = true;
      addBody(physics, piece);
      world.castleBlocks += 1;
      boxes.push(piece);
    }
    rows.push(boxes);
    y -= 38;
  }
  // A small cap block on top, so the castle reads as a finished little fort.
  const cap = makeBox(CASTLE.x, y - 15, 30, 30, 1);
  cap.castle = true;
  addBody(physics, cap);
  world.castleBlocks += 1;
  // Pin the castle together: each upper box is linked to the box below its
  // centre (bottom corner to bottom corner, so the link holds it exactly
  // one row above). Point-to-point contact alone cannot hold a stack of
  // crates — coincident corners have no direction to push along — so the
  // castle is a little truss, like the player's tower. The links are kind
  // 'box', so they are invisible and snap at strain 0.6: a bomb blast
  // tears the castle apart and the blocks tumble free.
  const tieRow = (upper, lowers) => {
    for (const box of upper) {
      const c = bodyCentre(box);
      let best = null;
      let bestD = Infinity;
      for (const low of lowers) {
        const d = Math.abs(bodyCentre(low).x - c.x);
        if (d < bestD) {
          bestD = d;
          best = low;
        }
      }
      if (!best) continue;
      // points are [tl, tr, br, bl]. Bottom-to-bottom and top-to-top hold
      // the row exactly one row-height above; one diagonal triangulates the
      // pair so the upper box cannot rotate or shear — two parallel links
      // alone form a four-bar that lets the box swing down and rest on the
      // ground.
      physics.links.push(makeLink(box.points[2], best.points[2], 1, 'box'));
      physics.links.push(makeLink(box.points[3], best.points[3], 1, 'box'));
      physics.links.push(makeLink(box.points[0], best.points[0], 1, 'box'));
      physics.links.push(makeLink(box.points[1], best.points[1], 1, 'box'));
      // Both diagonals: a single diagonal, always sloping the same way,
      // shears the whole castle sideways under gravity. Cross-bracing, like
      // the player's tower, is symmetric and stays put.
      physics.links.push(makeLink(box.points[0], best.points[2], 1, 'box'));
      physics.links.push(makeLink(box.points[1], best.points[3], 1, 'box'));
    }
  };
  for (let row = 1; row < rows.length; row += 1) tieRow(rows[row], rows[row - 1]);
  tieRow([cap], rows[rows.length - 1]);
}

export function canAfford(world, tool) {
  if (world.unlimited) return true;
  return world.spent + (COSTS[tool] || 0) <= BUDGET;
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

// Take back the last thing the player placed, and refund its cost.
export function undoLast(world) {
  const last = world.placed.pop();
  if (!last) {
    world.message = 'Nothing to undo';
    world.messageAge = 0;
    return;
  }
  if (last.body) removeBody(world.physics, last.body);
  if (last.link) {
    world.physics.links = world.physics.links.filter((l) => l !== last.link);
  }
  world.spent = Math.max(0, world.spent - last.cost);
  world.stats.parts = Math.max(0, world.stats.parts - 1);
  world.message = 'Undone — refunded';
  world.messageAge = 0;
}

// Remove the player-built body under (x, y), if any. The castle is safe.
export function eraseAt(world, x, y) {
  const body = bodyAt(world.physics, x, y);
  if (body && !body.castle) {
    removeBody(world.physics, body);
    world.placed = world.placed.filter((entry) => entry.body !== body);
    world.stats.parts = Math.max(0, world.stats.parts - 1);
    world.message = 'Part removed';
    world.messageAge = 0;
  }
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
  addAnchor(physics, 90, FIELD.groundY);
  addAnchor(physics, 250, FIELD.groundY);
  addAnchor(physics, FIELD.width - 90, FIELD.groundY);
  addAnchor(physics, FIELD.width - 250, FIELD.groundY);
  world.goalsDone.bridge = false;
  world.message = 'Cleared — build again!';
  world.messageAge = 0;
}

// The point a drag snaps to: any joint within 30px, but a pinned ground
// peg only within 16px — snapping a tower foot to a peg from far away pins
// one foot and the tower rotates around it, so pegs take a deliberate aim.
function snapToJoint(physics, x, y) {
  const p = nearestPoint(physics, x, y, 30);
  if (!p) return null;
  if (physics.anchors.includes(p) && Math.hypot(p.x - x, p.y - y) > 16) return null;
  return p;
}

// Remember a placement on the undo stack and charge for it.
function recordPlacement(world, body, link, tool) {
  world.placed.push({ body: body || null, link: link || null, cost: COSTS[tool] || 0 });
  world.spent += COSTS[tool] || 0;
  world.stats.parts += 1;
}

// Begin a drag (beam / plank / spring / rope / grab / wind).
export function pressAt(world, x, y) {
  const { tool, physics } = world;
  if (tool === 'ball') {
    if (!canAfford(world, 'ball')) return refuse(world, 'Out of budget!');
    const ball = makeBall(x, y, 16, 2);
    addBody(physics, ball);
    recordPlacement(world, ball, null, 'ball');
    world.stats.ballsDropped += 1;
    return;
  }
  if (tool === 'box') {
    if (!canAfford(world, 'box')) return refuse(world, 'Out of budget!');
    const box = makeBox(x, y, 52, 52, 2);
    addBody(physics, box);
    recordPlacement(world, box, null, 'box');
    return;
  }
  if (tool === 'wheel') {
    if (!canAfford(world, 'wheel')) return refuse(world, 'Out of budget!');
    const wheel = makeWheel(x, y, WHEEL.radius, 3);
    addBody(physics, wheel);
    recordPlacement(world, wheel, null, 'wheel');
    return;
  }
  if (tool === 'balloon') {
    if (!canAfford(world, 'balloon')) return refuse(world, 'Out of budget!');
    const balloon = makeBalloon(x, y);
    addBody(physics, balloon);
    // Dropped right above a crate, the balloon ties itself on: two ropes
    // to the crate's top corners, so one click lifts the crate instead of
    // asking the player to rope it by hand. The ropes live on the balloon
    // body, so undo and erase take them away with it.
    const crate = physics.bodies.find((candidate) => {
      if (candidate.kind !== 'box' || candidate.castle) return false;
      const c = bodyCentre(candidate);
      return Math.abs(c.x - x) < 90 && c.y > y && c.y - y < 280;
    });
    if (crate) {
      for (const corner of [crate.points[0], crate.points[1]]) {
        const rope = makeRope(balloon.points[0], corner);
        physics.links.push(rope);
        balloon.links.push(rope);
      }
      world.message = 'Balloon tied to the crate — up it goes!';
    } else {
      world.message = 'Balloon away! Drop one over a crate to lift it, or tie it with rope (6)';
    }
    recordPlacement(world, balloon, null, 'balloon');
    world.messageAge = 0;
    return;
  }
  if (tool === 'bomb') {
    explode(physics, x, y);
    world.stats.booms += 1;
    world.shake = 10;
    return;
  }
  if (tool === 'erase') {
    eraseAt(world, x, y);
    return;
  }
  if (tool === 'grab') {
    const body = bodyAt(physics, x, y);
    if (body) world.grabbed = { body, ox: x, oy: y };
    return;
  }
  if (tool === 'wind') {
    world.windFrom = { x, y };
    return;
  }
  // Drag tools: remember the start, snapping to a nearby point or peg.
  const snap = snapToJoint(physics, x, y);
  world.dragStart = snap ? { x: snap.x, y: snap.y, point: snap } : { x, y, point: null };
  world.dragCurrent = { x, y };
}

// Move the pointer while a drag is in progress.
export function moveAt(world, x, y) {
  world.dragCurrent = { x, y };
  if (world.grabbed) {
    const { body, ox, oy } = world.grabbed;
    const dx = x - ox;
    const dy = y - oy;
    for (const p of body.points) {
      if (p.pinned) continue;
      p.x += dx;
      p.y += dy;
      p.px += dx;
      p.py += dy;
    }
    world.grabbed.ox = x;
    world.grabbed.oy = y;
  }
  if (world.windFrom) {
    world.physics.wind += (x - world.windFrom.x) * 0.9;
    world.windFrom = { x, y };
  }
}

// Finish a drag: lay the beam/plank/spring/rope.
export function releaseAt(world, x, y) {
  const { tool, physics, dragStart } = world;
  world.grabbed = null;
  world.windFrom = null;
  if (!dragStart || tool === 'grab' || tool === 'wind') {
    world.dragStart = null;
    return;
  }
  const dx = x - dragStart.x, dy = y - dragStart.y;
  const len = Math.hypot(dx, dy);
  if (len < 24) {
    world.dragStart = null;
    return;
  }
  if (!canAfford(world, tool)) {
    refuse(world, 'Out of budget!');
    world.dragStart = null;
    return;
  }
  const snapEnd = snapToJoint(physics, x, y);
  const ex = snapEnd ? snapEnd.x : x;
  const ey = snapEnd ? snapEnd.y : y;
  if (tool === 'spring' || tool === 'rope') {
    const a = dragStart.point || snapToJoint(physics, dragStart.x, dragStart.y);
    const b = snapEnd;
    if (!a || !b || a === b) {
      world.dragStart = null;
      return;
    }
    const link = tool === 'spring' ? makeSpring(a, b) : makeRope(a, b);
    physics.links.push(link);
    recordPlacement(world, null, link, tool);
  } else {
    const width = tool === 'plank' ? 16 : 7;
    const beam = makeBeam(dragStart.x, dragStart.y, ex, ey, width, 1);
    // Snap the beam's ends onto the shared points themselves (not copies
    // of their coordinates): the points are what the links hold, so a beam
    // that only copied a point's position would hang from nothing.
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
  world.dragStart = null;
  world.dragCurrent = null;
}

function refuse(world, text) {
  world.message = text;
  world.messageAge = 0;
}

// Cheer a finished goal: a toast plus a burst of confetti at mid-field.
function cheerGoal(world, text) {
  world.message = text;
  world.messageAge = 0;
  spawnBurst(world, FIELD.width / 2, 220, 40, 'confetti');
}

// Breadth-first walk over the link graph: can you walk from the left
// cliff to the right one without leaving the build? Points in the pit
// (below the cliff tops) do not count — debris that fell in is not a bridge.
function bridgeConnected(physics) {
  // Balloons never count as bridge deck: a balloon drifting over the gap
  // is not a walkable path, even if it brushes a deck joint.
  const pts = allPoints(physics).filter((p) => p.y < FIELD.groundY + 12 && !p.buoyant);
  const inSet = new Set(pts);
  const neighbours = new Map(pts.map((p) => [p, []]));
  for (const link of physics.links) {
    if (link.kind === 'rope') continue;
    if (inSet.has(link.a) && inSet.has(link.b)) {
      neighbours.get(link.a).push(link.b);
      neighbours.get(link.b).push(link.a);
    }
  }
  // Points touching within 12px count as joined, as planks laid end to end do.
  for (let i = 0; i < pts.length; i += 1) {
    for (let j = i + 1; j < pts.length; j += 1) {
      if (Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) < 12) {
        neighbours.get(pts[i]).push(pts[j]);
        neighbours.get(pts[j]).push(pts[i]);
      }
    }
  }
  const seen = new Set();
  const queue = pts.filter((p) => p.x < GAP.x);
  for (const p of queue) seen.add(p);
  while (queue.length) {
    const p = queue.shift();
    if (p.x > GAP.x + GAP.w) return true;
    for (const n of neighbours.get(p)) {
      if (!seen.has(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return false;
}

// Score the goals from the live world; called once a second.
export function checkGoals(world) {
  const { physics } = world;
  const top = highestBeamY(physics);
  if (!world.goalsDone.tower && FIELD.groundY - top >= FIELD.groundY - STAR_Y) {
    world.goalsDone.tower = true;
    cheerGoal(world, 'Tower goal! You reached the star line ★');
  }
  // Bridge: the deck forms a continuous path across the gap.
  if (!world.goalsDone.bridge && bridgeConnected(physics)) {
    world.goalsDone.bridge = true;
    cheerGoal(world, 'Bridge goal! You spanned the gap ★');
  }
  // Castle: count castle blocks that have toppled off their perch.
  let fallen = 0;
  for (const body of physics.bodies) {
    if (!body.castle) continue;
    const c = bodyCentre(body);
    if (Math.abs(c.x - CASTLE.x) > 130 || c.y > CASTLE.baseY - 10) fallen += 1;
  }
  world.castleFallen = fallen;
  if (!world.goalsDone.castle && world.castleBlocks > 0 && fallen >= world.castleBlocks) {
    world.goalsDone.castle = true;
    cheerGoal(world, 'Castle goal! Every block is down ★');
  }
  const done = Object.values(world.goalsDone).filter(Boolean).length;
  world.score = done * 50 + Math.min(40, world.stats.parts * 2) + world.stats.booms * 0;
  if (world.score > world.best) world.best = world.score;
}

// One fixed step of the whole game.
export function stepWorld(world, dt = STEP) {
  stepPhysics(world.physics, dt);
  // Turn this step's physics events into particles: dust where balls and
  // wheels landed hard, wood chips where a beam snapped.
  for (const hit of world.physics.impacts) spawnBurst(world, hit.x, hit.y, 3, 'dust');
  for (const snap of world.physics.snapped) spawnBurst(world, snap.x, snap.y, 5, 'chip');
  // Particles drift, fall and fade.
  for (const p of world.particles) {
    p.age += dt;
    p.x += dt * p.vx;
    p.y += dt * p.vy;
    p.vy += dt * 500;
    p.vx *= 0.98;
  }
  world.particles = world.particles.filter((p) => p.age < p.life);
  world.messageAge += dt;
  if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 30);
  world.checkTimer = (world.checkTimer || 0) + dt;
  if (world.checkTimer >= 1) {
    world.checkTimer = 0;
    checkGoals(world);
  }
}
