// Tumbleworks — the renderer, revised: draws the sky, cliffs, castle,
// every built part, flying debris, the toolbar and the goal panel onto one
// canvas. Nothing here changes the world; it only shows it.
//
// New in this revision: drifting clouds that slide with world time, cliff
// faces with strata and grass, wood-grain beams that glow orange as their
// links fatigue, wheels drawn as spoked tyres, and particles — dust puffs
// where balls land hard, wood chips where beams snap, and confetti when a
// goal is completed. Screen shake is driven by the world's seeded rng, so
// the same seed always renders the same frame.

import { BUDGET, COSTS, FIELD, GOALS, PALETTE, TOOLS } from './config.js';
import { GAP, STAR_Y, CASTLE } from './world.js';
import { bodyCentre } from './physics.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';

/** Scale the 1280x720 field onto the canvas, letterboxed. */
export function fitScale(canvas) {
  const s = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
  return { s, ox: (canvas.width - FIELD.width * s) / 2, oy: (canvas.height - FIELD.height * s) / 2 };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSky(ctx, world) {
  const g = ctx.createLinearGradient(0, 0, 0, FIELD.height);
  g.addColorStop(0, PALETTE.skyTop);
  g.addColorStop(1, PALETTE.skyBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  // Sun with a soft halo.
  const halo = ctx.createRadialGradient(1120, 90, 10, 1120, 90, 110);
  halo.addColorStop(0, 'rgba(255, 233, 168, 0.55)');
  halo.addColorStop(1, 'rgba(255, 233, 168, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(990, -40, 260, 260);
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(1120, 90, 42, 0, Math.PI * 2); ctx.fill();
  // Clouds drift slowly with world time, wrapping around the field.
  const t = world.physics.time;
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (const [baseX, cy, w, speed] of [[220, 110, 130, 6], [640, 70, 160, 4], [980, 150, 110, 8]]) {
    const cx = ((baseX + t * speed) % (FIELD.width + 240)) - 120;
    ctx.beginPath();
    ctx.ellipse(cx, cy, w / 2, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx + w / 4, cy - 8, w / 4, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // The star line: build above this to finish the tower goal.
  ctx.strokeStyle = PALETTE.towerLine;
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, STAR_Y); ctx.lineTo(FIELD.width, STAR_Y); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = PALETTE.star;
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('★ STAR LINE — build above it!', 24, STAR_Y - 10);
}

function drawGround(ctx) {
  // Left and right cliffs with the gap between them.
  ctx.fillStyle = PALETTE.ground;
  ctx.fillRect(0, FIELD.groundY, GAP.x, FIELD.height - FIELD.groundY);
  ctx.fillRect(GAP.x + GAP.w, FIELD.groundY, FIELD.width - GAP.x - GAP.w, FIELD.height - FIELD.groundY);
  // Strata: darker bands down each cliff face so the rock reads as rock.
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (const [x0, w] of [[0, GAP.x], [GAP.x + GAP.w, FIELD.width - GAP.x - GAP.w]]) {
    ctx.fillRect(x0, FIELD.groundY + 24, w, 5);
    ctx.fillRect(x0, FIELD.groundY + 48, w, 4);
  }
  ctx.fillStyle = PALETTE.groundTop;
  ctx.fillRect(0, FIELD.groundY, GAP.x, 10);
  ctx.fillRect(GAP.x + GAP.w, FIELD.groundY, FIELD.width - GAP.x - GAP.w, 10);
  // The pit under the gap.
  ctx.fillStyle = '#1c2733';
  ctx.fillRect(GAP.x, FIELD.groundY, GAP.w, FIELD.height - FIELD.groundY);
  ctx.fillStyle = '#31465c';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText('THE GAP — bridge it!', GAP.x + 18, FIELD.groundY + 42);
  // Grass tufts along the cliff tops.
  ctx.strokeStyle = '#7fae62';
  ctx.lineWidth = 2;
  for (let x = 30; x < FIELD.width; x += 90) {
    if (x > GAP.x - 20 && x < GAP.x + GAP.w + 20) continue;
    ctx.beginPath();
    ctx.moveTo(x, FIELD.groundY); ctx.lineTo(x - 5, FIELD.groundY - 12);
    ctx.moveTo(x + 6, FIELD.groundY); ctx.lineTo(x + 10, FIELD.groundY - 10);
    ctx.stroke();
  }
}

/** A particle: a fading fleck of dust, a wood chip or a piece of confetti. */
function drawParticles(ctx, world) {
  for (const p of world.particles) {
    const a = Math.max(0, 1 - p.age / p.life);
    ctx.fillStyle = p.color;
    ctx.globalAlpha = a;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

function drawBody(ctx, body) {
  if (body.kind === 'ball') {
    const p = body.points[0];
    const grad = ctx.createRadialGradient(p.x - 5, p.y - 6, 2, p.x, p.y, body.radius);
    grad.addColorStop(0, '#d7e6f2');
    grad.addColorStop(1, PALETTE.steelEdge);
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(p.x, p.y, body.radius, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = PALETTE.steelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.arc(p.x - 5, p.y - 6, 4, 0, Math.PI * 2); ctx.fill();
    return;
  }
  if (body.kind === 'balloon') {
    const p = body.points[0];
    // Envelope: a warm red balloon with a glossy highlight and a knot.
    const grad = ctx.createRadialGradient(p.x - 8, p.y - 12, 3, p.x, p.y, body.radius + 6);
    grad.addColorStop(0, '#ff9d8a');
    grad.addColorStop(0.55, '#e5534b');
    grad.addColorStop(1, '#a83226');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, body.radius, body.radius + 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120, 30, 20, 0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath(); ctx.ellipse(p.x - 9, p.y - 12, 6, 9, -0.4, 0, Math.PI * 2); ctx.fill();
    // Knot and string: the string hangs loose below the envelope, ready
    // for a rope tie — it is drawn, not simulated, so it never snags. A
    // balloon already tied to a crate shows only a short tail, since the
    // rope links themselves draw the lines down to the crate.
    ctx.fillStyle = '#a83226';
    ctx.beginPath();
    ctx.moveTo(p.x - 6, p.y + body.radius + 4);
    ctx.lineTo(p.x + 6, p.y + body.radius + 4);
    ctx.lineTo(p.x, p.y + body.radius + 12);
    ctx.closePath(); ctx.fill();
    const tail = body.links.length > 0 ? 14 : 38;
    ctx.strokeStyle = '#e8dcc0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y + body.radius + 12);
    ctx.quadraticCurveTo(p.x + 7, p.y + body.radius + 12 + tail / 2, p.x - 2, p.y + body.radius + 12 + tail);
    ctx.stroke();
    return;
  }
  if (body.kind === 'wheel') {
    const hub = body.points[0];
    const rim = body.points.slice(1);
    // Tyre: a ring through the rim points, with a darker tread.
    ctx.strokeStyle = PALETTE.wheel;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(hub.x, hub.y, body.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.wheelTread;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hub.x, hub.y, body.radius + 2, 0, Math.PI * 2);
    ctx.stroke();
    // Spokes from the hub to each rim point, so the spin is visible.
    ctx.strokeStyle = PALETTE.wheelSpoke;
    ctx.lineWidth = 2.5;
    for (const p of rim) {
      ctx.beginPath(); ctx.moveTo(hub.x, hub.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    }
    ctx.fillStyle = PALETTE.wheelHub;
    ctx.beginPath(); ctx.arc(hub.x, hub.y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(hub.x, hub.y, 2, 0, Math.PI * 2); ctx.fill();
    // A bright dot on the first rim point, so the wheel's spin reads at a glance.
    if (rim.length) {
      ctx.fillStyle = PALETTE.accent;
      ctx.beginPath(); ctx.arc(rim[0].x, rim[0].y, 3, 0, Math.PI * 2); ctx.fill();
    }
    return;
  }
  if (body.kind === 'box') {
    const [tl, tr, br, bl] = body.points;
    ctx.fillStyle = body.castle ? PALETTE.castleBlock : PALETTE.crate;
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y); ctx.lineTo(tr.x, tr.y);
    ctx.lineTo(br.x, br.y); ctx.lineTo(bl.x, bl.y);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7a4d1f';
    ctx.lineWidth = 2; ctx.stroke();
    const c = bodyCentre(body);
    ctx.strokeStyle = 'rgba(122,77,31,0.7)';
    ctx.beginPath(); ctx.moveTo(tl.x, tl.y); ctx.lineTo(br.x, br.y);
    ctx.moveTo(tr.x, tr.y); ctx.lineTo(bl.x, bl.y); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.arc(c.x, c.y, 4, 0, Math.PI * 2); ctx.fill();
    return;
  }
  // Beam / plank: a thick line with a wood-grain stripe and strain colour.
  // A beam whose link snapped is drawn as loose chunks, never as a line
  // stretched between two points that are no longer tied together.
  const [a, b] = body.points;
  if (body.links.length === 0) {
    ctx.fillStyle = PALETTE.beam;
    for (const p of [a, b]) { ctx.beginPath(); ctx.arc(p.x, p.y, (body.width || 7) / 2, 0, Math.PI * 2); ctx.fill(); }
    return;
  }
  const link = body.links[0];
  const strained = link ? link.strain : 0;
  const health = link ? link.health : 1;
  const w = body.width || 7;
  ctx.lineCap = 'round';
  // Fatigued wood glows amber before it snaps; over-strain goes orange-red.
  ctx.strokeStyle = strained > 0.2 ? '#ff8a5e' : (health < 0.7 ? '#e8b25e' : PALETTE.beam);
  ctx.lineWidth = w;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  // Wood grain: a thin darker line along the beam.
  ctx.strokeStyle = 'rgba(138,95,42,0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  // End bolts.
  ctx.fillStyle = PALETTE.beamEdge;
  for (const p of [a, b]) { ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill(); }
}

function drawLinks(ctx, world) {
  for (const link of world.physics.links) {
    if (link.kind === 'spring') {
      const { a, b } = link;
      ctx.strokeStyle = PALETTE.spring;
      ctx.lineWidth = 3;
      ctx.beginPath();
      const coils = 7;
      for (let i = 0; i <= coils * 2; i += 1) {
        const t = i / (coils * 2);
        const x = a.x + (b.x - a.x) * t;
        const y = a.y + (b.y - a.y) * t + (i % 2 === 0 ? 0 : 7);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    } else if (link.kind === 'rope') {
      ctx.strokeStyle = PALETTE.rope;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(link.a.x, link.a.y); ctx.lineTo(link.b.x, link.b.y); ctx.stroke();
    }
  }
  // Blast rings.
  for (const blast of world.physics.blasts) {
    const t = blast.age / blast.maxAge;
    ctx.strokeStyle = `rgba(255, 180, 60, ${1 - t})`;
    ctx.lineWidth = 6 * (1 - t) + 2;
    ctx.beginPath(); ctx.arc(blast.x, blast.y, blast.radius * (0.3 + 0.7 * t), 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = `rgba(255, 220, 120, ${0.5 * (1 - t)})`;
    ctx.beginPath(); ctx.arc(blast.x, blast.y, blast.radius * 0.25 * (1 - t) + 6, 0, Math.PI * 2); ctx.fill();
  }
  // Anchor pegs.
  for (const p of world.physics.anchors) {
    ctx.fillStyle = '#3d5a76';
    ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2); ctx.fill();
  }
}

function drawToolbar(ctx, world, mouse) {
  const y = 8, h = 52, gap = 6;
  let x = 8;
  ctx.font = 'bold 15px system-ui, sans-serif';
  for (const tool of TOOLS) {
    const label = `${tool.key} ${tool.label}`;
    const w = ctx.measureText(label).width + 22;
    const active = world.tool === tool.id;
    ctx.fillStyle = active ? PALETTE.accent : PALETTE.panel;
    ctx.strokeStyle = active ? '#fff' : PALETTE.panelEdge;
    ctx.lineWidth = active ? 3 : 1.5;
    roundRect(ctx, x, y, w, h, 9);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = active ? '#1c2733' : '#fff';
    ctx.fillText(label, x + 11, y + 22);
    // The price of one use, small under the name. Tools with no entry
    // (grab, erase, wind) cost nothing and show a dash, never "undefined".
    const cost = COSTS[tool.id];
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = active ? 'rgba(28,39,51,0.75)' : 'rgba(255,255,255,0.65)';
    ctx.fillText(cost === undefined ? '—' : cost === 0 ? 'free' : `cost ${cost}`, x + 11, y + 40);
    ctx.font = 'bold 15px system-ui, sans-serif';
    x += w + gap;
  }
  // Budget bar on the right of the toolbar.
  const bw = 190;
  const bx = FIELD.width - bw - 8;
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, bx, y, bw, h, 9); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText(`Budget ${world.spent}/${BUDGET}`, bx + 12, y + 21);
  ctx.fillStyle = '#31465c';
  ctx.fillRect(bx + 12, y + 30, bw - 24, 10);
  ctx.fillStyle = world.spent > BUDGET * 0.8 ? PALETTE.danger : PALETTE.good;
  ctx.fillRect(bx + 12, y + 30, (bw - 24) * (1 - world.spent / BUDGET), 10);
  // Drag preview.
  if (world.dragStart && world.dragCurrent) {
    ctx.strokeStyle = 'rgba(255,217,74,0.9)';
    ctx.lineWidth = world.tool === 'plank' ? 16 : 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(world.dragStart.x, world.dragStart.y);
    ctx.lineTo(world.dragCurrent.x, world.dragCurrent.y);
    ctx.stroke();
  }
  if (mouse && world.tool === 'bomb') {
    ctx.strokeStyle = 'rgba(255,107,94,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(mouse.x, mouse.y, 60, 0, Math.PI * 2); ctx.stroke();
  }
}

/** The help overlay (H): every tool with its key and cost, the other keys,
 *  and a hint for each of the three goals. Drawn only while open. */
function drawHelp(ctx, world) {
  const w = 560, rowH = 26;
  const h = 64 + TOOLS.length * rowH + 5 * 24 + 46;
  const x = (FIELD.width - w) / 2, y = (FIELD.height - h) / 2;
  ctx.fillStyle = 'rgba(10, 18, 30, 0.72)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('HOW TO PLAY — press H to close', x + 20, y + 36);
  ctx.font = '15px system-ui, sans-serif';
  let cy = y + 64;
  for (const tool of TOOLS) {
    const cost = COSTS[tool.id];
    ctx.fillStyle = PALETTE.accent;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText(`[${tool.key}]`, x + 20, cy);
    ctx.fillStyle = '#fff';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(`${tool.label} — ${tool.hint}`, x + 58, cy);
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(cost === undefined || cost === 0 ? 'free' : `cost ${cost}`, x + w - 62, cy);
    cy += rowH;
  }
  cy += 8;
  const keys = [
    'Space — pause / resume',
    'U — undo last part (refunds it)   •   C — clear everything',
    'G — flip gravity   •   Right-click — erase a part   •   H — this help',
  ];
  const hints = [
    'Goals: build a tower above the ★ star line, bridge the gap,',
    'and knock every castle block down. A balloon tied with rope',
    'to a crate lifts the crate — float one over the castle wall!',
  ];
  ctx.fillStyle = '#fff';
  ctx.font = '15px system-ui, sans-serif';
  for (const line of keys) { ctx.fillText(line, x + 20, cy); cy += 24; }
  cy += 6;
  ctx.fillStyle = PALETTE.accent;
  for (const line of hints) { ctx.fillText(line, x + 20, cy); cy += 24; }
}

function drawPanel(ctx, world) {
  const x = 8, y = 68, w = 268;
  const done = Object.values(world.goalsDone).filter(Boolean).length;
  const h = 30 + GOALS.length * 26 + 56;
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(`TUMBLEWORKS  •  Score ${world.score}`, x + 12, y + 24);
  ctx.font = '15px system-ui, sans-serif';
  GOALS.forEach((goal, i) => {
    const ok = world.goalsDone[goal.id];
    ctx.fillStyle = ok ? PALETTE.good : '#fff';
    const extra = goal.id === 'castle' ? `  ${world.castleFallen}/${world.castleBlocks} down` : '';
    ctx.fillText(`${ok ? '✓' : '○'} ${goal.label}${extra}`, x + 12, y + 52 + i * 26);
  });
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText(`${done}/3 goals  •  ${world.stats.parts} parts  •  Space: pause`, x + 12, y + h - 32);
  ctx.fillText('U: undo last part  •  right-click: erase', x + 12, y + h - 12);
  // Castle label.
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('🏰 THE CASTLE — knock it down!', CASTLE.x - 110, CASTLE.baseY - 240);
  // Message toast.
  if (world.message && world.messageAge < 3) {
    ctx.fillStyle = 'rgba(16,28,44,0.9)';
    const mw = ctx.measureText(world.message).width + 28;
    roundRect(ctx, (FIELD.width - mw) / 2, 74, mw, 36, 9); ctx.fill();
    ctx.fillStyle = PALETTE.accent;
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(world.message, (FIELD.width - mw) / 2 + 14, 98);
  }
  if (world.paused) {
    ctx.fillStyle = 'rgba(16,28,44,0.75)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED — press Space to play', FIELD.width / 2, FIELD.height / 2);
    ctx.textAlign = 'left';
  }
}

/** Draw the whole game for one frame. `screen` is title / play / over. */
export function renderWorld(ctx, canvas, world, screen, mouse) {
  const { s, ox, oy } = fitScale(canvas);
  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#0e1622';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(ox, oy);
  ctx.scale(s, s);
  // Seeded shake: the same seed renders the same frame.
  if (world.shake > 0) {
    ctx.translate((world.rng() - 0.5) * world.shake, (world.rng() - 0.5) * world.shake);
  }
  drawSky(ctx, world);
  drawGround(ctx);
  drawLinks(ctx, world);
  for (const body of world.physics.bodies) drawBody(ctx, body);
  drawParticles(ctx, world);
  drawToolbar(ctx, world, mouse);
  drawPanel(ctx, world);
  if (world.helpOpen) drawHelp(ctx, world);
  if (screen === SCREEN_TITLE) {
    ctx.fillStyle = 'rgba(16,28,44,0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText('TUMBLEWORKS', FIELD.width / 2, 250);
    ctx.font = '24px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.accent;
    ctx.fillText('Build it. Break it. Build it better.', FIELD.width / 2, 300);
    ctx.fillStyle = '#fff';
    ctx.font = '19px system-ui, sans-serif';
    ctx.fillText('Drag beams to build towers and bridges — roll wheels across them, then smash them.', FIELD.width / 2, 350);
    ctx.fillText('Finish all 3 goals: reach the star line, span the gap, knock down the castle.', FIELD.width / 2, 382);
    ctx.fillText('Press H anytime for help — every tool, key and goal hint.', FIELD.width / 2, 414);
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.good;
    ctx.fillText('Click anywhere to start building', FIELD.width / 2, 440);
    ctx.textAlign = 'left';
  }
  ctx.restore();
}
