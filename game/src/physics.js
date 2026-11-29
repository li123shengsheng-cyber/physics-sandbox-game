// Tumbleworks — the physics core: verlet points, distance constraints
// and circle collision over a spatial hash.
//
// Everything the player builds is points tied together by constraints, so
// beams bend, towers wobble, wheels roll and castles tumble. Collision
// never scans every pair of points: points are bucketed into a uniform
// grid and each point only tests the nine cells around it, so a busy scene
// with hundreds of points stays fast instead of slowing down
// quadratically. Links also carry health: a beam held past its strain
// limit fatigues and snaps after a while instead of breaking only on one
// hard spike — an overloaded tower creaks (glows orange) before it comes
// down, which reads fairer. Round things bounce: balls and wheel rims
// rebound off the ground with restitution and kick up dust, while
// structural points grip.

import { BALLOON, FIELD, GRAVITY, ITERATIONS } from './config.js';

// Running ids, so every point and link is unique and pairs can be ordered.
let pointSeq = 1;
let linkSeq = 1;

// Grid cell size for the collision hash, in pixels.
const GRID = 36;
// Instant snap strain by link kind: past this the link breaks at once.
const SNAP_LIMIT = { beam: 0.5, plank: 0.5, box: 0.6 };
// Strain above which a link starts fatiguing (loses health over time).
const WEAR_LIMIT = 0.34;
// How much speed a bounce keeps (0 = dead thud, 1 = perfect bounce).
const BOUNCE = 0.34;
// Impact speed, px per step (about 150 px/s), before a bounce counts as a hit.
const HIT_FLOOR = 2.5;

// One simulated point: position, previous position, mass and pin state.
export function makePoint(x, y, mass = 1, pinned = false) {
  return { id: pointSeq++, x, y, px: x, py: y, mass, pinned, radius: 0, bouncy: false };
}

// A distance constraint between two points. `stiffness` 1 is rigid, lower
// is springy. `health` starts at 1 and drains while the link is strained.
export function makeLink(a, b, stiffness = 1, kind = 'beam') {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    id: linkSeq++, a, b, rest: Math.hypot(dx, dy),
    stiffness, kind, strain: 0, broken: false, health: 1,
  };
}

// A round body: a single point with a radius that collides and rolls.
export function makeBall(x, y, radius, mass = 2) {
  const p = makePoint(x, y, mass);
  p.radius = radius; p.bouncy = true;
  return { kind: 'ball', points: [p], links: [], radius, mass };
}

// A rectangular body: four points with edge and cross constraints.
export function makeBox(x, y, w, h, mass = 2) {
  const hw = w / 2;
  const hh = h / 2;
  const tl = makePoint(x - hw, y - hh, mass / 4);
  const tr = makePoint(x + hw, y - hh, mass / 4);
  const br = makePoint(x + hw, y + hh, mass / 4);
  const bl = makePoint(x - hw, y + hh, mass / 4);
  for (const p of [tl, tr, br, bl]) {
    p.radius = 2;
  }
  const links = [
    makeLink(tl, tr, 1, 'box'), makeLink(tr, br, 1, 'box'),
    makeLink(br, bl, 1, 'box'), makeLink(bl, tl, 1, 'box'),
    makeLink(tl, br, 1, 'box'), makeLink(tr, bl, 1, 'box'),
  ];
  return { kind: 'box', points: [tl, tr, br, bl], links, w, h, mass };
}

// A beam: two points with one stiff link. Wide planks are beams with a width.
export function makeBeam(x1, y1, x2, y2, width = 7, mass = 1) {
  const a = makePoint(x1, y1, mass / 2);
  const b = makePoint(x2, y2, mass / 2);
  a.radius = 2;
  b.radius = 2;
  const kind = width > 10 ? 'plank' : 'beam';
  const links = [makeLink(a, b, 1, kind)];
  return { kind, points: [a, b], links, width, mass };
}

// A balloon: one light, buoyant point with a wide envelope. It floats up
// on its own, and tied with a rope to a crate it can lift the crate too —
// the lift is strong enough for one crate, not for a whole tower.
export function makeBalloon(x, y, radius = BALLOON.radius, mass = 0.6) {
  const p = makePoint(x, y, mass);
  p.radius = radius; p.buoyant = true;
  return { kind: 'balloon', points: [p], links: [], radius, mass };
}

// A wheel: a hub with eight rim points, an octagonal tyre and spokes.
// The rim points are bouncy, so the wheel rebounds and rolls instead of
// skidding flat; the spokes keep it round under load.
export function makeWheel(x, y, radius = 18, mass = 3) {
  const hub = makePoint(x, y, mass / 2);
  hub.radius = 3;
  const rim = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2;
    const p = makePoint(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, mass / 16);
    p.radius = 3; p.bouncy = true;
    rim.push(p);
  }
  const links = [];
  for (let i = 0; i < 8; i += 1) {
    links.push(makeLink(rim[i], rim[(i + 1) % 8], 1, 'wheel'));
    links.push(makeLink(hub, rim[i], 1, 'wheel'));
  }
  return { kind: 'wheel', points: [hub, ...rim], links, radius, mass };
}

// A spring link between two existing points: elastic, never rigid.
export function makeSpring(a, b) {
  return makeLink(a, b, 0.12, 'spring');
}

// A rope link between two existing points: holds only when pulled taut.
export function makeRope(a, b) {
  const link = makeLink(a, b, 1, 'rope');
  link.slack = true;
  return link;
}

// The whole simulated world: bodies, free links, anchors and blasts.
export function createPhysics() {
  return {
    bodies: [], links: [], anchors: [], blasts: [],
    gravity: GRAVITY, wind: 0, time: 0, paused: false,
    // Static anchor points the player can build from (ground pegs + cliff tops).
    pegs: [],
    // Fresh every step: hard hits for dust puffs, snapped links for chips.
    impacts: [], snapped: [],
  };
}

export function addBody(physics, body) {
  physics.bodies.push(body);
  for (const link of body.links) physics.links.push(link);
  return body;
}

export function removeBody(physics, body) {
  physics.bodies = physics.bodies.filter((b) => b !== body);
  const dead = new Set(body.links);
  physics.links = physics.links.filter((l) => !dead.has(l));
}

export function addAnchor(physics, x, y) {
  const p = makePoint(x, y, 1, true);
  p.radius = 5;
  physics.anchors.push(p);
  return p;
}

// Push every point apart from the blast centre. The push falls off with
// the square of the distance, so a close hit launches things while a far
// one only shoves them.
export function explode(physics, x, y, radius = 170, power = 900) {
  physics.blasts.push({ x, y, radius, age: 0, maxAge: 0.45 });
  for (const p of allPoints(physics)) {
    if (p.pinned) continue;
    const dx = p.x - x;
    const dy = p.y - y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < radius) {
      const falloff = 1 - d / radius;
      const f = falloff * falloff * power / p.mass;
      p.px -= (dx / d) * f * 0.016;
      p.py -= (dy / d) * f * 0.016;
    }
  }
}

// Every simulated point exactly once: beam endpoints are shared between
// beams, so iterating bodies' point lists would integrate the same point
// several times a step (gravity applied once per body that holds it).
export function allPoints(physics) {
  const seen = new Set();
  const out = [];
  const collect = (p) => {
    if (!seen.has(p)) {
      seen.add(p);
      out.push(p);
    }
  };
  for (const p of physics.anchors) collect(p);
  for (const body of physics.bodies) {
    for (const p of body.points) collect(p);
  }
  return out;
}

// Verlet integration for one step. A buoyant point rises instead of
// falling: its lift is a multiple of gravity pulling up, and heavy air
// drag caps the rise to a gentle float. The lift is strong on purpose —
// a balloon hauling a crate on a rope needs pull to spare — so the rise
// speed itself is capped directly (px per step): strong when loaded,
// still slow when free.
function integratePoints(physics, dt) {
  const grav = physics.gravity * dt * dt;
  const gust = physics.wind * dt * dt;
  for (const p of allPoints(physics)) {
    if (p.pinned) continue;
    const drag = p.buoyant ? BALLOON.damping : 0.995;
    const up = p.buoyant ? physics.gravity * BALLOON.lift * dt * dt : 0;
    const vx = drag * (p.x - p.px);
    let vy = drag * (p.y - p.py);
    if (p.buoyant && vy < -BALLOON.rise) vy = -BALLOON.rise;
    p.px = p.x;
    p.py = p.y;
    p.x += vx + gust;
    p.y += vy + grav - up;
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
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    // Coincident points have no direction to correct along; skip them.
    if (d < 1) continue;
    const diff = (d - link.rest) / d;
    link.strain = Math.abs(diff);
    // Ropes only pull, never push; springs pull gently both ways.
    if (link.slack && diff <= 0) continue;
    const k = link.kind === 'spring' ? link.stiffness : 1;
    dx *= diff * 0.5 * k;
    dy *= diff * 0.5 * k;
    const wa = a.pinned ? 0 : 1 / a.mass;
    const wb = b.pinned ? 0 : 1 / b.mass;
    const sum = wa + wb;
    if (sum === 0) continue;
    a.x += dx * (wa / sum) * 2;
    a.y += dy * (wa / sum) * 2;
    b.x -= dx * (wb / sum) * 2;
    b.y -= dy * (wb / sum) * 2;
    // Fatigue: holding a link over its strain limit drains its health.
    const over = link.strain - WEAR_LIMIT;
    if (over > 0) link.health -= over * 0.03;
    const cap = SNAP_LIMIT[link.kind];
    if ((cap !== undefined && link.strain > cap) || link.health <= 0) {
      link.broken = true;
      physics.snapped.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, kind: link.kind });
    }
  }
  physics.links = physics.links.filter((l) => !l.broken);
  for (const body of physics.bodies) body.links = body.links.filter((l) => !l.broken);
}

// Settle one point onto a flat surface at height `topY` (ground or a
// cliff top). Bouncy points rebound with restitution and report the hit;
// structural points grip, killing their velocity on contact — that grip
// is friction, and it is what keeps a tower standing when one foot is
// pinned to a peg, instead of the free foot sliding away.
function landOnSurface(physics, p, topY, recordImpacts) {
  const r = p.radius || 2;
  if (p.y + r <= topY) return;
  const vy = p.y - p.py;
  p.y = topY - r;
  if (p.bouncy && vy > HIT_FLOOR) {
    p.py = p.y + BOUNCE * vy;
    p.px = p.x - 0.985 * (p.x - p.px);
    if (recordImpacts) physics.impacts.push({ x: p.x, y: p.y + r, mag: vy });
  } else {
    // Clamping a point also resets its previous position on that axis, so
    // the surface does not inject phantom velocity into the verlet solver.
    p.py = p.y;
    if (r <= 2) p.px = p.x;
  }
}

// Bucket points into a uniform grid so each point only tests neighbours.
function bucketPoints(points) {
  const grid = new Map();
  for (const p of points) {
    const key = `${Math.floor(p.x / GRID)},${Math.floor(p.y / GRID)}`;
    let cell = grid.get(key);
    if (!cell) {
      cell = [];
      grid.set(key, cell);
    }
    cell.push(p);
  }
  return grid;
}

function collideAll(physics, recordImpacts) {
  const points = allPoints(physics);
  // Ground, walls and the two cliffs that frame the bridge gap.
  for (const p of points) {
    if (p.pinned) continue;
    const r = p.radius || 2;
    landOnSurface(physics, p, FIELD.groundY, recordImpacts);
    if (p.x - r < 0) {
      p.x = r;
      p.px = p.x;
    }
    if (p.x + r > FIELD.width) {
      p.x = FIELD.width - r;
      p.px = p.x;
    }
    if (p.y - r < 0) {
      p.y = r;
      p.py = p.y;
    }
    // Cliff tops: solid ledges at the gap edges. A point arriving from
    // above lands on top; one genuinely inside is pushed out sideways.
    for (const cliff of physics.cliffs || []) {
      if (p.x > cliff.x && p.x < cliff.x + cliff.w && p.y + r > cliff.y && p.y - r < cliff.y + cliff.h) {
        if (p.py + r <= cliff.y + 8) {
          landOnSurface(physics, p, cliff.y, recordImpacts);
          if (r <= 2) p.px = p.x;
        } else if (p.x - cliff.x < cliff.w / 2) {
          p.x = cliff.x - r;
          p.px = p.x;
        } else {
          p.x = cliff.x + cliff.w + r;
          p.px = p.x;
        }
      }
    }
  }
  // Point-to-point bumps through the grid. The push is bounded by the
  // overlap itself, never divided by the distance: nearly coincident points
  // (the stacked corners of two boxes) separate along the direction between
  // their owning bodies' centres — the upper box's corner is pushed up, the
  // lower box's corner down. A guessed direction would be a coin flip and
  // would push the stack into itself.
  const hosts = new Map();
  for (const body of physics.bodies) {
    for (const p of body.points) {
      if (!hosts.has(p)) hosts.set(p, []);
      hosts.get(p).push(body);
    }
  }
  const meanCentre = (p) => {
    const list = hosts.get(p) || [];
    if (!list.length) return { x: p.x, y: p.y };
    let x = 0;
    let y = 0;
    for (const b of list) {
      const c = bodyCentre(b);
      x += c.x;
      y += c.y;
    }
    return { x: x / list.length, y: y / list.length };
  };
  const grid = bucketPoints(points);
  const pushApart = (a, b) => {
    if (a.pinned && b.pinned) return;
    const ra = a.radius || 2;
    const rb = b.radius || 2;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    const min = ra + rb;
    if (d >= min) return;
    let nx;
    let ny;
    if (d >= 0.5) {
      nx = dx / d;
      ny = dy / d;
    } else {
      const ca = meanCentre(a);
      const cb = meanCentre(b);
      const cdx = cb.x - ca.x;
      const cdy = cb.y - ca.y;
      const cd = Math.hypot(cdx, cdy);
      if (cd >= 0.5) {
        nx = cdx / cd;
        ny = cdy / cd;
      } else {
        nx = 0;
        ny = a.py <= b.py ? 1 : -1;
      }
    }
    const push = 0.5 * (min - d);
    if (!a.pinned) {
      a.x -= nx * push;
      a.y -= ny * push;
    }
    if (!b.pinned) {
      b.x += nx * push;
      b.y += ny * push;
    }
  };
  for (const a of points) {
    const cx = Math.floor(a.x / GRID);
    const cy = Math.floor(a.y / GRID);
    for (let ox = -1; ox <= 1; ox += 1) {
      for (let oy = -1; oy <= 1; oy += 1) {
        const cell = grid.get(`${cx + ox},${cy + oy}`);
        if (!cell) continue;
        for (const b of cell) {
          // Only handle each pair once, in id order.
          if (b.id <= a.id) continue;
          pushApart(a, b);
        }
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
  for (let i = 0; i < ITERATIONS; i += 1) {
    solveLinks(physics);
    collideAll(physics, i === 0);
  }
  for (const blast of physics.blasts) blast.age += dt;
  physics.blasts = physics.blasts.filter((b) => b.age < b.maxAge);
  physics.wind *= 0.94;
}

// Highest point any built part reaches (smaller y = taller).
export function highestBuiltY(physics) {
  let top = FIELD.groundY;
  for (const body of physics.bodies) {
    for (const p of body.points) if (p.y < top) top = p.y;
  }
  return top;
}

// Highest point any beam or plank reaches: the tower goal counts built
// structure, not a crate or a ball flung into the air by a blast.
export function highestBeamY(physics) {
  let top = FIELD.groundY;
  for (const body of physics.bodies) {
    if (body.kind !== 'beam' && body.kind !== 'plank') continue;
    for (const p of body.points) if (p.y < top) top = p.y;
  }
  return top;
}

// Centre of a body, for labels and grabbing.
export function bodyCentre(body) {
  let x = 0;
  let y = 0;
  for (const p of body.points) {
    x += p.x; y += p.y;
  }
  return { x: x / body.points.length, y: y / body.points.length };
}

// The body whose shape contains (x, y), if any.
export function bodyAt(physics, x, y) {
  for (let i = physics.bodies.length - 1; i >= 0; i -= 1) {
    const body = physics.bodies[i];
    if (body.kind === 'ball' || body.kind === 'wheel' || body.kind === 'balloon') {
      const p = body.points[0];
      if (Math.hypot(x - p.x, y - p.y) <= body.radius + 6) return body;
    } else if (body.kind === 'box') {
      const c = bodyCentre(body);
      if (Math.abs(x - c.x) < body.w / 2 + 6 && Math.abs(y - c.y) < body.h / 2 + 6) return body;
    } else {
      const [a, b] = body.points;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2));
      const px = a.x + dx * t;
      const py = a.y + dy * t;
      if (Math.hypot(x - px, y - py) <= (body.width || 7) / 2 + 8) return body;
    }
  }
  return null;
}

// Nearest free point (or anchor peg) within `radius` of (x, y).
export function nearestPoint(physics, x, y, radius = 26) {
  let best = null;
  let bestD = radius;
  const consider = (p) => {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  };
  for (const p of physics.anchors) consider(p);
  for (const body of physics.bodies) {
    for (const p of body.points) consider(p);
  }
  return best;
}
