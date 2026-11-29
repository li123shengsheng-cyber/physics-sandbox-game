// Tumbleworks — the simulation heart: verlet points, distance links and
// circle contact resolved through a uniform grid.
//
// A build is a web of points and constraints, which is why beams flex,
// spires sway and the castle comes apart piece by piece. Pairwise checks
// would bog down once hundreds of points share the field, so points are
// sorted into grid cells and each one only meets the points in the nine
// cells around it. Every link also wears out: hold one past its strain
// limit and its health drains until it gives way, so a tower under too
// much load sags and glows before it falls instead of snapping without
// warning. Round shapes spring back off the floor and throw up dust;
// plain structural points stick, and that grip is what holds a tower up.

import { BALLOON, FIELD, GRAVITY, ITERATIONS } from './config.js';

// Running ids, so every point and link is unique and pairs can be ordered.
let pointSeq = 1;
let linkSeq = 1;

// How wide one cell of the collision grid is, in pixels.
const GRID = 36;
// Instant snap strain by link kind: past this the link breaks at once.
const SNAP_LIMIT = { beam: 0.5, plank: 0.5, box: 0.6 };
// Strain above which a link starts fatiguing (loses health over time).
const WEAR_LIMIT = 0.34;
// How much speed a bounce keeps (0 = dead thud, 1 = perfect bounce).
const BOUNCE = 0.34;
// Impact speed, px per step (about 150 px/s), before a bounce counts as a hit.
const HIT_FLOOR = 2.5;

// One simulated point: where it is now, where it was last step, how
// heavy it is, and whether it is nailed in place.
export function makePoint(x, y, mass = 1, pinned = false) {
  const dot = {};
  dot.id = pointSeq++;
  dot.x = x;
  dot.y = y;
  dot.px = x;
  dot.py = y;
  dot.mass = mass;
  dot.pinned = pinned;
  dot.radius = 0;
  dot.bouncy = false;
  return dot;
}

// A distance constraint between two points. `stiffness` 1 is rigid, lower
// is springy. `health` starts at 1 and drains while the link is strained.
export function makeLink(a, b, stiffness = 1, kind = 'beam') {
  const rest = Math.hypot(b.x - a.x, b.y - a.y);
  const link = { id: linkSeq++, a, b, rest, stiffness, kind };
  link.strain = 0;
  link.broken = false;
  link.health = 1;
  return link;
}

// A round body: a single point with a radius that collides and rolls.
export function makeBall(x, y, radius, mass = 2) {
  const dot = makePoint(x, y, mass);
  dot.radius = radius;
  dot.bouncy = true;
  const ball = {};
  ball.kind = 'ball';
  ball.points = [dot];
  ball.links = [];
  ball.radius = radius;
  ball.mass = mass;
  return ball;
}

// A rectangular body: four points with edge and cross constraints.
export function makeBox(x, y, w, h, mass = 2) {
  const halfW = w / 2;
  const halfH = h / 2;
  const offsets = [[-halfW, -halfH], [halfW, -halfH], [halfW, halfH], [-halfW, halfH]];
  const corners = [];
  for (const [offX, offY] of offsets) {
    const corner = makePoint(x + offX, y + offY, mass / 4);
    corner.radius = 2;
    corners.push(corner);
  }
  const pairs = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]];
  const links = [];
  for (const [first, second] of pairs) links.push(makeLink(corners[first], corners[second], 1, 'box'));
  const box = {};
  box.kind = 'box';
  box.points = corners;
  box.links = links;
  box.w = w;
  box.h = h;
  box.mass = mass;
  return box;
}

// A beam: two points with one stiff link. Wide planks are beams with a width.
export function makeBeam(x1, y1, x2, y2, width = 7, mass = 1) {
  const tipA = makePoint(x1, y1, mass / 2);
  const tipB = makePoint(x2, y2, mass / 2);
  tipA.radius = 2;
  tipB.radius = 2;
  let kind = 'beam';
  if (width > 10) kind = 'plank';
  const beam = {};
  beam.kind = kind;
  beam.points = [tipA, tipB];
  beam.links = [makeLink(tipA, tipB, 1, kind)];
  beam.width = width;
  beam.mass = mass;
  return beam;
}

// A balloon: one light, buoyant point with a wide envelope. It floats up
// on its own, and tied with a rope to a crate it can lift the crate too —
// the lift is strong enough for one crate, not for a whole tower.
export function makeBalloon(x, y, radius = BALLOON.radius, mass = 0.6) {
  const dot = makePoint(x, y, mass);
  dot.radius = radius;
  dot.buoyant = true;
  const balloon = {};
  balloon.kind = 'balloon';
  balloon.points = [dot];
  balloon.links = [];
  balloon.radius = radius;
  balloon.mass = mass;
  return balloon;
}

// A wheel: a hub with eight rim points, an octagonal tyre and spokes.
// The rim points are bouncy, so the wheel rebounds and rolls instead of
// skidding flat; the spokes keep it round under load.
export function makeWheel(x, y, radius = 18, mass = 3) {
  const centrePt = makePoint(x, y, mass / 2);
  centrePt.radius = 3;
  const ringPts = [];
  let i = 0;
  while (i < 8) {
    const theta = (i / 8) * Math.PI * 2;
    const dot = makePoint(x + Math.cos(theta) * radius, y + Math.sin(theta) * radius, mass / 16);
    dot.radius = 3;
    dot.bouncy = true;
    ringPts.push(dot);
    i += 1;
  }
  const links = [];
  let j = 0;
  while (j < 8) {
    links.push(makeLink(ringPts[j], ringPts[(j + 1) % 8], 1, 'wheel'));
    links.push(makeLink(centrePt, ringPts[j], 1, 'wheel'));
    j += 1;
  }
  const wheel = {};
  wheel.kind = 'wheel';
  wheel.points = [centrePt, ...ringPts];
  wheel.links = links;
  wheel.radius = radius;
  wheel.mass = mass;
  return wheel;
}

// A spring link between two existing points: stretchy, never stiff.
export function makeSpring(a, b) {
  return makeLink(a, b, 0.12, 'spring');
}

// A rope link between two existing points: it only holds when pulled taut.
export function makeRope(a, b) {
  return Object.assign(makeLink(a, b, 1, 'rope'), { slack: true });
}

// The whole simulated world: bodies, free links, anchors and blasts.
export function createPhysics() {
  const physics = {};
  physics.bodies = [];
  physics.links = [];
  physics.anchors = [];
  physics.blasts = [];
  physics.gravity = GRAVITY;
  physics.wind = 0;
  physics.time = 0;
  physics.paused = false;
  // Pinned ground points the player can build from.
  physics.pegs = [];
  // Refilled on every step: hard hits for dust puffs, snapped links for chips.
  physics.impacts = [];
  physics.snapped = [];
  return physics;
}

export function addBody(physics, body) {
  physics.bodies.push(body);
  body.links.forEach((link) => physics.links.push(link));
  return body;
}

export function removeBody(physics, body) {
  const keptBodies = [];
  for (const other of physics.bodies) {
    if (other !== body) keptBodies.push(other);
  }
  physics.bodies = keptBodies;
  const dead = new Set(body.links);
  const keptLinks = [];
  for (const link of physics.links) {
    if (!dead.has(link)) keptLinks.push(link);
  }
  physics.links = keptLinks;
}

export function addAnchor(physics, x, y) {
  const peg = makePoint(x, y, 1, true);
  peg.radius = 5;
  physics.anchors.push(peg);
  return peg;
}

// Push every point apart from the blast centre. The push falls off with
// the square of the distance, so a close hit launches things while a far
// one only shoves them.
export function explode(physics, x, y, radius = 170, power = 900) {
  const blast = { x, y, radius };
  blast.age = 0;
  blast.maxAge = 0.45;
  physics.blasts.push(blast);
  for (const dot of allPoints(physics)) {
    if (dot.pinned) continue;
    const offX = dot.x - x;
    const offY = dot.y - y;
    const dist = Math.hypot(offX, offY) || 1;
    if (dist >= radius) continue;
    const drop = 1 - dist / radius;
    const force = drop * drop * power / dot.mass;
    dot.px -= (offX / dist) * force * 0.016;
    dot.py -= (offY / dist) * force * 0.016;
  }
}

// Every simulated point exactly once: beam endpoints are shared between
// beams, so iterating bodies' point lists would integrate the same point
// several times a step (gravity applied once per body that holds it).
export function allPoints(physics) {
  const pool = [...physics.anchors];
  for (const body of physics.bodies) pool.push(...body.points);
  const seen = new Set();
  const list = [];
  for (const dot of pool) {
    if (seen.has(dot)) continue;
    seen.add(dot);
    list.push(dot);
  }
  return list;
}

// Move one point a single step: verlet, with its old position standing in
// for velocity. Buoyant points rise instead of falling, and heavy air drag
// caps the climb to a gentle float. The lift is strong on purpose — a
// balloon hauling a crate on a rope needs pull to spare — so the rise
// speed itself is capped directly (px per step): strong when loaded,
// still slow when free.
function stepPoint(dot, pull, breeze, liftUp, damp, buoyant) {
  if (dot.pinned) return;
  const velX = damp * (dot.x - dot.px);
  let velY = damp * (dot.y - dot.py);
  if (buoyant && velY < -BALLOON.rise) velY = -BALLOON.rise;
  dot.px = dot.x;
  dot.py = dot.y;
  dot.x += velX + breeze;
  dot.y += velY + pull - liftUp;
}

function integratePoints(physics, dt) {
  const pull = physics.gravity * dt * dt;
  const breeze = physics.wind * dt * dt;
  for (const dot of allPoints(physics)) {
    const damp = dot.buoyant ? BALLOON.damping : 0.995;
    const liftUp = dot.buoyant ? physics.gravity * BALLOON.lift * dt * dt : 0;
    stepPoint(dot, pull, breeze, liftUp, damp, dot.buoyant);
  }
}

// Shove one link's two ends back toward their rest length, splitting the
// correction by inverse mass so a pinned end stays put and a light end
// moves most. Returns false when both ends are pinned and nothing moved.
function correctLink(link, stretch, stiff) {
  const { a, b } = link;
  let spanX = b.x - a.x;
  let spanY = b.y - a.y;
  spanX *= stretch * 0.5 * stiff;
  spanY *= stretch * 0.5 * stiff;
  const invA = a.pinned ? 0 : 1 / a.mass;
  const invB = b.pinned ? 0 : 1 / b.mass;
  const total = invA + invB;
  if (total === 0) return false;
  a.x += spanX * (invA / total) * 2;
  a.y += spanY * (invA / total) * 2;
  b.x -= spanX * (invB / total) * 2;
  b.y -= spanY * (invB / total) * 2;
  return true;
}

// Drain a strained link's health and break it when it is past its snap
// strain or its health runs out — whichever comes first.
function wearLink(physics, link) {
  const excess = link.strain - WEAR_LIMIT;
  if (excess > 0) link.health -= excess * 0.03;
  const snapAt = SNAP_LIMIT[link.kind];
  const overSnap = snapAt !== undefined && link.strain > snapAt;
  if (link.health <= 0 || overSnap) {
    link.broken = true;
    physics.snapped.push({ x: (link.a.x + link.b.x) / 2, y: (link.a.y + link.b.y) / 2, kind: link.kind });
  }
}

// One constraint pass: pull every link back toward its rest length,
// tracking strain and fatigue. A link breaks instantly past its snap
// strain, or when its health runs out after being held over the fatigue
// strain — whichever comes first.
function solveLinks(physics) {
  for (const link of physics.links) {
    if (link.broken) continue;
    const { a, b } = link;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    // Coincident points have no direction to correct along; skip them.
    if (len < 1) continue;
    const stretch = (len - link.rest) / len;
    link.strain = Math.abs(stretch);
    // Ropes only pull, never push; springs pull gently both ways.
    if (link.slack && stretch <= 0) continue;
    const stiff = link.kind === 'spring' ? link.stiffness : 1;
    if (correctLink(link, stretch, stiff)) wearLink(physics, link);
  }
  const live = [];
  for (const link of physics.links) {
    if (!link.broken) live.push(link);
  }
  physics.links = live;
  for (const body of physics.bodies) {
    const kept = [];
    for (const link of body.links) {
      if (!link.broken) kept.push(link);
    }
    body.links = kept;
  }
}

// Settle one point onto a flat surface at height `topY` (ground or a
// cliff top). Bouncy points rebound with restitution and report the hit;
// structural points grip, killing their velocity on contact — that grip
// is friction, and it is what keeps a tower standing when one foot is
// pinned to a peg, instead of the free foot sliding away.
function landOnSurface(physics, dot, topY, recordImpacts) {
  const rad = dot.radius || 2;
  if (dot.y + rad <= topY) return;
  const speedY = dot.y - dot.py;
  dot.y = topY - rad;
  const hardBounce = dot.bouncy && speedY > HIT_FLOOR;
  if (!hardBounce) {
    // Clamping a point also resets its previous position on that axis, so
    // the surface does not inject phantom velocity into the verlet solver.
    dot.py = dot.y;
    if (rad <= 2) dot.px = dot.x;
    return;
  }
  dot.py = dot.y + BOUNCE * speedY;
  dot.px = dot.x - 0.985 * (dot.x - dot.px);
  if (recordImpacts) physics.impacts.push({ x: dot.x, y: dot.y + rad, mag: speedY });
}

// Bucket points into a uniform grid so each point only tests neighbours.
function bucketPoints(points) {
  const buckets = new Map();
  const cellFor = (dot) => {
    const key = `${Math.floor(dot.x / GRID)},${Math.floor(dot.y / GRID)}`;
    if (!buckets.has(key)) buckets.set(key, []);
    return buckets.get(key);
  };
  for (const dot of points) cellFor(dot).push(dot);
  return buckets;
}

// Keep one point inside the left, right and top walls of the field.
function keepInside(dot) {
  const rad = dot.radius || 2;
  const pastLeft = dot.x - rad < 0;
  const pastRight = dot.x + rad > FIELD.width;
  const pastTop = dot.y - rad < 0;
  if (pastLeft) {
    dot.x = rad;
    dot.px = dot.x;
  }
  if (pastRight) {
    dot.x = FIELD.width - rad;
    dot.px = dot.x;
  }
  if (pastTop) {
    dot.y = rad;
    dot.py = dot.y;
  }
}

// Cliff tops: solid ledges at the gap edges. A point arriving from
// above lands on top; one genuinely inside is pushed out sideways.
function settleOnCliff(physics, dot, cliff, recordImpacts) {
  const rad = dot.radius || 2;
  const insideX = dot.x > cliff.x && dot.x < cliff.x + cliff.w;
  const insideY = dot.y + rad > cliff.y && dot.y - rad < cliff.y + cliff.h;
  if (!insideX || !insideY) return;
  const landing = dot.py + rad <= cliff.y + 8;
  if (landing) {
    landOnSurface(physics, dot, cliff.y, recordImpacts);
    if (rad <= 2) dot.px = dot.x;
    return;
  }
  if (dot.x - cliff.x < cliff.w / 2) {
    dot.x = cliff.x - rad;
  } else {
    dot.x = cliff.x + cliff.w + rad;
  }
  dot.px = dot.x;
}

function collideAll(physics, recordImpacts) {
  const points = allPoints(physics);
  // Ground, walls and the two cliffs that frame the bridge gap.
  for (const dot of points) {
    if (dot.pinned) continue;
    landOnSurface(physics, dot, FIELD.groundY, recordImpacts);
    keepInside(dot);
    for (const cliff of physics.cliffs || []) settleOnCliff(physics, dot, cliff, recordImpacts);
  }
  // Point-to-point bumps through the grid. The push is bounded by the
  // overlap itself, never divided by the distance: nearly coincident points
  // (the stacked corners of two boxes) separate along the direction between
  // their owning bodies' centres — the upper box's corner is pushed up, the
  // lower box's corner down. A guessed direction would be a coin flip and
  // would push the stack into itself.
  const owners = new Map();
  const noteOwner = (dot, body) => {
    const list = owners.get(dot);
    if (list) list.push(body);
    else owners.set(dot, [body]);
  };
  for (const body of physics.bodies) {
    for (const dot of body.points) noteOwner(dot, body);
  }
  const avgCentre = (dot) => {
    const list = owners.get(dot) || [];
    if (list.length === 0) return { x: dot.x, y: dot.y };
    const total = list.reduce(
      (sum, owner) => {
        const mid = bodyCentre(owner);
        return { x: sum.x + mid.x, y: sum.y + mid.y };
      },
      { x: 0, y: 0 },
    );
    return { x: total.x / list.length, y: total.y / list.length };
  };
  const separationDir = (a, b, offX, offY, dist) => {
    if (dist >= 0.5) return { x: offX / dist, y: offY / dist };
    const midA = avgCentre(a);
    const midB = avgCentre(b);
    const gapX = midB.x - midA.x;
    const gapY = midB.y - midA.y;
    const gapLen = Math.hypot(gapX, gapY);
    if (gapLen >= 0.5) return { x: gapX / gapLen, y: gapY / gapLen };
    return { x: 0, y: a.py <= b.py ? 1 : -1 };
  };
  const pushApart = (a, b) => {
    if (a.pinned && b.pinned) return;
    const minGap = (a.radius || 2) + (b.radius || 2);
    const offX = b.x - a.x;
    const offY = b.y - a.y;
    const dist = Math.hypot(offX, offY);
    if (dist >= minGap) return;
    const dir = separationDir(a, b, offX, offY, dist);
    const shove = 0.5 * (minGap - dist);
    if (!a.pinned) {
      a.x -= dir.x * shove;
      a.y -= dir.y * shove;
    }
    if (!b.pinned) {
      b.x += dir.x * shove;
      b.y += dir.y * shove;
    }
  };
  const buckets = bucketPoints(points);
  const offsets = [];
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dy = -1; dy <= 1; dy += 1) offsets.push([dx, dy]);
  }
  for (const first of points) {
    const cellX = Math.floor(first.x / GRID);
    const cellY = Math.floor(first.y / GRID);
    for (const [offX, offY] of offsets) {
      const cell = buckets.get(`${cellX + offX},${cellY + offY}`);
      if (!cell) continue;
      for (const second of cell) {
        // Only handle each pair once, in id order.
        if (second.id <= first.id) continue;
        pushApart(first, second);
      }
    }
  }

  // (Point-to-segment contact was tried and removed: applying the full
  // overlap correction on every solver iteration pumps energy into the stack
  // and launches the crates. The inter-box links hold the castle, and balls
  // roll across a bridge on its joints, so point-to-point contact is enough.)
}

// Advance the world one fixed step. Impacts are recorded on the first
// solver pass only, so one hard landing reports once instead of twelve
// times.
export function stepPhysics(physics, dt) {
  if (physics.paused) return;
  physics.time += dt;
  physics.impacts = [];
  physics.snapped = [];
  integratePoints(physics, dt);
  let pass = 0;
  while (pass < ITERATIONS) {
    solveLinks(physics);
    collideAll(physics, pass === 0);
    pass += 1;
  }
  const liveBlasts = [];
  for (const ringFx of physics.blasts) {
    ringFx.age += dt;
    if (ringFx.age < ringFx.maxAge) liveBlasts.push(ringFx);
  }
  physics.blasts = liveBlasts;
  physics.wind *= 0.94;
}

// The smallest y any body passing `accept` reaches (smaller y = taller).
function scanPeak(physics, accept) {
  let peak = FIELD.groundY;
  for (const body of physics.bodies) {
    if (!accept(body)) continue;
    for (const dot of body.points) {
      if (dot.y < peak) peak = dot.y;
    }
  }
  return peak;
}

// Highest point any built part reaches (smaller y = taller).
export function highestBuiltY(physics) {
  return scanPeak(physics, () => true);
}

// Highest point any beam or plank reaches: the tower goal counts built
// structure, not a crate or a ball flung into the air by a blast.
export function highestBeamY(physics) {
  return scanPeak(physics, (body) => body.kind === 'beam' || body.kind === 'plank');
}

// Centre of a body, for labels and grabbing.
export function bodyCentre(body) {
  const total = body.points.reduce(
    (sum, dot) => ({ x: sum.x + dot.x, y: sum.y + dot.y }),
    { x: 0, y: 0 },
  );
  return { x: total.x / body.points.length, y: total.y / body.points.length };
}

// How to tell whether a click at (x, y) lands on a body of each shape:
// round bodies by distance to the hub, boxes by their half extents,
// beams by distance to the segment.
const HIT_TESTS = {
  round(body, x, y) {
    const dot = body.points[0];
    return Math.hypot(x - dot.x, y - dot.y) <= body.radius + 6;
  },
  box(body, x, y) {
    const mid = bodyCentre(body);
    return Math.abs(x - mid.x) < body.w / 2 + 6 && Math.abs(y - mid.y) < body.h / 2 + 6;
  },
  beam(body, x, y) {
    const [endA, endB] = body.points;
    const spanX = endB.x - endA.x;
    const spanY = endB.y - endA.y;
    const lenSq = spanX * spanX + spanY * spanY || 1;
    const along = Math.max(0, Math.min(1, ((x - endA.x) * spanX + (y - endA.y) * spanY) / lenSq));
    const nearX = endA.x + spanX * along;
    const nearY = endA.y + spanY * along;
    return Math.hypot(x - nearX, y - nearY) <= (body.width || 7) / 2 + 8;
  },
};

const TEST_BY_KIND = { ball: 'round', wheel: 'round', balloon: 'round', box: 'box' };

// The body whose shape contains (x, y), if any.
export function bodyAt(physics, x, y) {
  for (let idx = physics.bodies.length - 1; idx >= 0; idx -= 1) {
    const body = physics.bodies[idx];
    const test = HIT_TESTS[TEST_BY_KIND[body.kind] || 'beam'];
    if (test(body, x, y)) return body;
  }
  return null;
}

// Nearest free point (or anchor peg) within `radius` of (x, y).
export function nearestPoint(physics, x, y, radius = 26) {
  let closest = null;
  let closestD = radius;
  for (const dot of allPoints(physics)) {
    const dist = Math.hypot(dot.x - x, dot.y - y);
    if (dist >= closestD) continue;
    closestD = dist;
    closest = dot;
  }
  return closest;
}
