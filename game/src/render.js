// Tumbleworks — the renderer: draws the sky, cliffs, castle, every built
// part, flying debris, the toolbar and the goal panel onto one canvas.
// Nothing here changes the world; it only shows it.
//
// Drifting clouds slide with world time, cliff faces carry strata and
// grass, wood-grain beams glow orange as their links fatigue, wheels are
// drawn as spoked tyres, and particles mark the action — dust puffs where
// balls land hard, wood chips where beams snap, confetti when a goal is
// completed. Screen shake is driven by the world's seeded rng, so the same
// seed always renders the same frame.

import { BUDGET, COSTS, FIELD, GOALS, PALETTE, TOOLS } from './config.js';
import { GAP, STAR_Y, CASTLE } from './world.js';
import { bodyCentre } from './physics.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';

// Scale the 1280x720 field onto the canvas, letterboxed.
export function fitScale(canvas) {
  const scaleX = canvas.width / FIELD.width;
  const scaleY = canvas.height / FIELD.height;
  const scale = Math.min(scaleX, scaleY);
  const offX = (canvas.width - FIELD.width * scale) / 2;
  const offY = (canvas.height - FIELD.height * scale) / 2;
  return { s: scale, ox: offX, oy: offY };
}

function roundedBox(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  const corners = [
    [x + w, y, x + w, y + h],
    [x + w, y + h, x, y + h],
    [x, y + h, x, y],
    [x, y, x + w, y],
  ];
  for (const [cx, cy, nx, ny] of corners) ctx.arcTo(cx, cy, nx, ny, r);
  ctx.closePath();
}

// A gradient built from a table of [stop, colour] pairs, in order.
function linearGrad(ctx, x0, y0, x1, y1, stops) {
  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [at, color] of stops) grad.addColorStop(at, color);
  return grad;
}

function radialGrad(ctx, x0, y0, r0, x1, y1, r1, stops) {
  const grad = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
  for (const [at, color] of stops) grad.addColorStop(at, color);
  return grad;
}

// One circle path, filled by disc and stroked by ring. Filling leaves the
// path in place, so a stroke right after still outlines the same circle.
function circlePath(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

function disc(ctx, x, y, r) {
  circlePath(ctx, x, y, r);
  ctx.fill();
}

function ring(ctx, x, y, r) {
  circlePath(ctx, x, y, r);
  ctx.stroke();
}

function paintSky(ctx, world) {
  ctx.fillStyle = linearGrad(ctx, 0, 0, 0, FIELD.height, [[0, PALETTE.skyTop], [1, PALETTE.skyBottom]]);
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  // Sun with a soft halo.
  ctx.fillStyle = radialGrad(ctx, 1120, 90, 10, 1120, 90, 110, [
    [0, 'rgba(255, 233, 168, 0.55)'],
    [1, 'rgba(255, 233, 168, 0)'],
  ]);
  ctx.fillRect(990, -40, 260, 260);
  ctx.fillStyle = '#ffe9a8';
  disc(ctx, 1120, 90, 42);
  // Clouds drift slowly with world time, wrapping around the field.
  const clock = world.physics.time;
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  const clouds = [
    { x: 220, y: 110, w: 130, drift: 6 },
    { x: 640, y: 70, w: 160, drift: 4 },
    { x: 980, y: 150, w: 110, drift: 8 },
  ];
  for (const cloud of clouds) {
    const cloudX = ((cloud.x + clock * cloud.drift) % (FIELD.width + 240)) - 120;
    ctx.beginPath();
    ctx.ellipse(cloudX, cloud.y, cloud.w / 2, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cloudX + cloud.w / 4, cloud.y - 8, cloud.w / 4, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // The star line: build above this to finish the tower goal.
  paintStarLine(ctx);
}

// The dashed star line across the field, with its label above it.
function paintStarLine(ctx) {
  const dash = [10, 8];
  ctx.strokeStyle = PALETTE.towerLine;
  ctx.setLineDash(dash);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, STAR_Y);
  ctx.lineTo(FIELD.width, STAR_Y);
  ctx.stroke();
  ctx.setLineDash([]);
  const label = '★ STAR LINE — build above it!';
  ctx.fillStyle = PALETTE.star;
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(label, 24, STAR_Y - 10);
}

function paintGround(ctx) {
  // Left and right cliffs with the gap between them.
  const cliffs = [
    { x: 0, w: GAP.x },
    { x: GAP.x + GAP.w, w: FIELD.width - GAP.x - GAP.w },
  ];
  ctx.fillStyle = PALETTE.ground;
  for (const cliff of cliffs) ctx.fillRect(cliff.x, FIELD.groundY, cliff.w, FIELD.height - FIELD.groundY);
  // Strata: darker bands down each cliff face so the rock reads as rock.
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  const strata = [
    { y: FIELD.groundY + 24, h: 5 },
    { y: FIELD.groundY + 48, h: 4 },
  ];
  for (const band of strata) {
    for (const cliff of cliffs) ctx.fillRect(cliff.x, band.y, cliff.w, band.h);
  }
  ctx.fillStyle = PALETTE.groundTop;
  for (const cliff of cliffs) ctx.fillRect(cliff.x, FIELD.groundY, cliff.w, 10);
  // The pit under the gap.
  ctx.fillStyle = '#1c2733';
  ctx.fillRect(GAP.x, FIELD.groundY, GAP.w, FIELD.height - FIELD.groundY);
  ctx.fillStyle = '#31465c';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText('THE GAP — bridge it!', GAP.x + 18, FIELD.groundY + 42);
  // Grass tufts along the cliff tops.
  ctx.strokeStyle = '#7fae62';
  ctx.lineWidth = 2;
  let tuftX = 30;
  while (tuftX < FIELD.width) {
    const overGap = tuftX > GAP.x - 20 && tuftX < GAP.x + GAP.w + 20;
    if (!overGap) {
      ctx.beginPath();
      ctx.moveTo(tuftX, FIELD.groundY);
      ctx.lineTo(tuftX - 5, FIELD.groundY - 12);
      ctx.moveTo(tuftX + 6, FIELD.groundY);
      ctx.lineTo(tuftX + 10, FIELD.groundY - 10);
      ctx.stroke();
    }
    tuftX += 90;
  }
}

// A particle: a fading fleck of dust, a wood chip or a piece of confetti.
function paintParticles(ctx, world) {
  world.particles.forEach((fleck) => {
    const fade = Math.max(0, 1 - fleck.age / fleck.life);
    ctx.fillStyle = fleck.color;
    ctx.globalAlpha = fade;
    ctx.fillRect(fleck.x - fleck.size / 2, fleck.y - fleck.size / 2, fleck.size, fleck.size);
  });
  ctx.globalAlpha = 1;
}

function paintBall(ctx, body) {
  const centrePt = body.points[0];
  ctx.fillStyle = radialGrad(ctx, centrePt.x - 5, centrePt.y - 6, 2, centrePt.x, centrePt.y, body.radius, [
    [0, '#d7e6f2'],
    [1, PALETTE.steelEdge],
  ]);
  disc(ctx, centrePt.x, centrePt.y, body.radius);
  ctx.strokeStyle = PALETTE.steelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  disc(ctx, centrePt.x - 5, centrePt.y - 6, 4);
}

function paintBalloon(ctx, body) {
  const centrePt = body.points[0];
  // Envelope: a warm red balloon with a glossy highlight and a knot.
  ctx.fillStyle = radialGrad(ctx, centrePt.x - 8, centrePt.y - 12, 3, centrePt.x, centrePt.y, body.radius + 6, [
    [0, '#ff9d8a'],
    [0.55, '#e5534b'],
    [1, '#a83226'],
  ]);
  ctx.beginPath();
  ctx.ellipse(centrePt.x, centrePt.y, body.radius, body.radius + 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120, 30, 20, 0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath();
  ctx.ellipse(centrePt.x - 9, centrePt.y - 12, 6, 9, -0.4, 0, Math.PI * 2);
  ctx.fill();
  // Knot and string: the string hangs loose below the envelope, ready
  // for a rope tie — it is drawn, not simulated, so it never snags. A
  // balloon already tied to a crate shows only a short tail, since the
  // rope links themselves draw the lines down to the crate.
  ctx.fillStyle = '#a83226';
  ctx.beginPath();
  ctx.moveTo(centrePt.x - 6, centrePt.y + body.radius + 4);
  ctx.lineTo(centrePt.x + 6, centrePt.y + body.radius + 4);
  ctx.lineTo(centrePt.x, centrePt.y + body.radius + 12);
  ctx.closePath();
  ctx.fill();
  let stringLen = 38;
  if (body.links.length > 0) stringLen = 14;
  ctx.strokeStyle = '#e8dcc0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centrePt.x, centrePt.y + body.radius + 12);
  ctx.quadraticCurveTo(centrePt.x + 7, centrePt.y + body.radius + 12 + stringLen / 2, centrePt.x - 2, centrePt.y + body.radius + 12 + stringLen);
  ctx.stroke();
}

function paintWheel(ctx, body) {
  const axle = body.points[0];
  const tyrePts = body.points.slice(1);
  // Tyre: a ring through the rim points, with a darker tread.
  const rings = [
    { color: PALETTE.wheel, width: 6, r: body.radius },
    { color: PALETTE.wheelTread, width: 2, r: body.radius + 2 },
  ];
  for (const ringSpec of rings) {
    ctx.strokeStyle = ringSpec.color;
    ctx.lineWidth = ringSpec.width;
    ring(ctx, axle.x, axle.y, ringSpec.r);
  }
  // Spokes from the hub to each rim point, so the spin is visible.
  ctx.strokeStyle = PALETTE.wheelSpoke;
  ctx.lineWidth = 2.5;
  tyrePts.forEach((spokePt) => {
    ctx.beginPath();
    ctx.moveTo(axle.x, axle.y);
    ctx.lineTo(spokePt.x, spokePt.y);
    ctx.stroke();
  });
  ctx.fillStyle = PALETTE.wheelHub;
  disc(ctx, axle.x, axle.y, 5);
  ctx.fillStyle = '#fff';
  disc(ctx, axle.x, axle.y, 2);
  // A bright dot on the first rim point, so the wheel's spin reads at a glance.
  const firstRim = tyrePts[0];
  if (firstRim) {
    ctx.fillStyle = PALETTE.accent;
    disc(ctx, firstRim.x, firstRim.y, 3);
  }
}

function paintBox(ctx, body) {
  ctx.fillStyle = body.castle ? PALETTE.castleBlock : PALETTE.crate;
  ctx.beginPath();
  body.points.forEach((corner, i) => {
    if (i === 0) ctx.moveTo(corner.x, corner.y);
    else ctx.lineTo(corner.x, corner.y);
  });
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#7a4d1f';
  ctx.lineWidth = 2;
  ctx.stroke();
  const mid = bodyCentre(body);
  ctx.strokeStyle = 'rgba(122,77,31,0.7)';
  ctx.beginPath();
  for (const [a, b] of [[0, 2], [1, 3]]) {
    ctx.moveTo(body.points[a].x, body.points[a].y);
    ctx.lineTo(body.points[b].x, body.points[b].y);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  disc(ctx, mid.x, mid.y, 4);
}

// Beam / plank: a thick line with a wood-grain stripe and strain colour.
// A beam whose link snapped is drawn as loose chunks, never as a line
// stretched between two points that are no longer tied together.
function paintBeam(ctx, body) {
  const [endA, endB] = body.points;
  if (body.links.length === 0) {
    ctx.fillStyle = PALETTE.beam;
    for (const endPt of [endA, endB]) disc(ctx, endPt.x, endPt.y, (body.width || 7) / 2);
    return;
  }
  const firstLink = body.links[0];
  const stretch = firstLink ? firstLink.strain : 0;
  const wear = firstLink ? firstLink.health : 1;
  const thickness = body.width || 7;
  ctx.lineCap = 'round';
  // Fatigued wood glows amber before it snaps; over-strain goes orange-red.
  let beamColor = PALETTE.beam;
  if (stretch > 0.2) beamColor = '#ff8a5e';
  else if (wear < 0.7) beamColor = '#e8b25e';
  ctx.strokeStyle = beamColor;
  ctx.lineWidth = thickness;
  ctx.beginPath();
  ctx.moveTo(endA.x, endA.y);
  ctx.lineTo(endB.x, endB.y);
  ctx.stroke();
  // Wood grain: a thin darker line along the beam.
  ctx.strokeStyle = 'rgba(138,95,42,0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(endA.x, endA.y);
  ctx.lineTo(endB.x, endB.y);
  ctx.stroke();
  // End bolts.
  ctx.fillStyle = PALETTE.beamEdge;
  for (const endPt of [endA, endB]) disc(ctx, endPt.x, endPt.y, 3);
}

// One painter per body shape; beams and planks share the beam painter.
const BODY_PAINTERS = {
  ball: paintBall,
  balloon: paintBalloon,
  wheel: paintWheel,
  box: paintBox,
};

function paintBody(ctx, body) {
  const painter = BODY_PAINTERS[body.kind] || paintBeam;
  painter(ctx, body);
}

// A spring: a zig-zag coil drawn between its two ends.
function paintSpring(ctx, link) {
  const { a, b } = link;
  ctx.strokeStyle = PALETTE.spring;
  ctx.lineWidth = 3;
  ctx.beginPath();
  const turns = 7;
  let i = 0;
  while (i <= turns * 2) {
    const frac = i / (turns * 2);
    const coilX = a.x + (b.x - a.x) * frac;
    const coilY = a.y + (b.y - a.y) * frac + (i % 2 === 0 ? 0 : 7);
    if (i === 0) ctx.moveTo(coilX, coilY);
    else ctx.lineTo(coilX, coilY);
    i += 1;
  }
  ctx.stroke();
}

// A rope: one straight line between its two ends.
function paintRope(ctx, link) {
  ctx.strokeStyle = PALETTE.rope;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(link.a.x, link.a.y);
  ctx.lineTo(link.b.x, link.b.y);
  ctx.stroke();
}

function paintLinks(ctx, world) {
  for (const link of world.physics.links) {
    if (link.kind === 'spring') paintSpring(ctx, link);
    else if (link.kind === 'rope') paintRope(ctx, link);
  }
  // Blast rings.
  world.physics.blasts.forEach((ringFx) => {
    const ageFrac = ringFx.age / ringFx.maxAge;
    ctx.strokeStyle = `rgba(255, 180, 60, ${1 - ageFrac})`;
    ctx.lineWidth = 6 * (1 - ageFrac) + 2;
    ring(ctx, ringFx.x, ringFx.y, ringFx.radius * (0.3 + 0.7 * ageFrac));
    ctx.fillStyle = `rgba(255, 220, 120, ${0.5 * (1 - ageFrac)})`;
    disc(ctx, ringFx.x, ringFx.y, ringFx.radius * 0.25 * (1 - ageFrac) + 6);
  });
  // Anchor pegs.
  world.physics.anchors.forEach((peg) => {
    ctx.fillStyle = '#3d5a76';
    disc(ctx, peg.x, peg.y, 6);
    ctx.fillStyle = '#fff';
    disc(ctx, peg.x, peg.y, 2.5);
  });
}

// One toolbar button: name on top, price small underneath. Returns the
// button's width so the caller can lay the next one out beside it.
function paintToolButton(ctx, world, tool, x, barY, barH) {
  const caption = `${tool.key} ${tool.label}`;
  ctx.font = 'bold 15px system-ui, sans-serif';
  const btnW = ctx.measureText(caption).width + 22;
  const active = world.tool === tool.id;
  ctx.fillStyle = active ? PALETTE.accent : PALETTE.panel;
  ctx.strokeStyle = active ? '#fff' : PALETTE.panelEdge;
  ctx.lineWidth = active ? 3 : 1.5;
  roundedBox(ctx, x, barY, btnW, barH, 9);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = active ? '#1c2733' : '#fff';
  ctx.fillText(caption, x + 11, barY + 22);
  // The price of one use, small under the name. Tools with no entry
  // (grab, erase, wind) cost nothing and show a dash, never "undefined".
  const price = COSTS[tool.id];
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = active ? 'rgba(28,39,51,0.75)' : 'rgba(255,255,255,0.65)';
  ctx.fillText(price === undefined ? '—' : price === 0 ? 'free' : `cost ${price}`, x + 11, barY + 40);
  ctx.font = 'bold 15px system-ui, sans-serif';
  return btnW;
}

// Budget bar on the right of the toolbar.
function paintBudget(ctx, world, barY, barH) {
  const budgetW = 190;
  const budgetX = FIELD.width - budgetW - 8;
  ctx.fillStyle = PALETTE.panel;
  roundedBox(ctx, budgetX, barY, budgetW, barH, 9);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText(`Budget ${world.spent}/${BUDGET}`, budgetX + 12, barY + 21);
  ctx.fillStyle = '#31465c';
  ctx.fillRect(budgetX + 12, barY + 30, budgetW - 24, 10);
  ctx.fillStyle = world.spent > BUDGET * 0.8 ? PALETTE.danger : PALETTE.good;
  ctx.fillRect(budgetX + 12, barY + 30, (budgetW - 24) * (1 - world.spent / BUDGET), 10);
}

// The line a drag is about to lay, plus the bomb's blast radius.
function paintDragPreview(ctx, world, mouse) {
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
    ring(ctx, mouse.x, mouse.y, 60);
  }
}

function paintToolbar(ctx, world, mouse) {
  const barY = 8;
  const barH = 52;
  const barGap = 6;
  let cursorX = 8;
  for (const tool of TOOLS) {
    cursorX += paintToolButton(ctx, world, tool, cursorX, barY, barH) + barGap;
  }
  paintBudget(ctx, world, barY, barH);
  paintDragPreview(ctx, world, mouse);
}

// One row of the help overlay: the tool's key, its name and hint, and
// its price on the right.
function paintHelpRow(ctx, tool, panelX, y, panelW) {
  const price = COSTS[tool.id];
  ctx.fillStyle = PALETTE.accent;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(`[${tool.key}]`, panelX + 20, y);
  ctx.fillStyle = '#fff';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(`${tool.label} — ${tool.hint}`, panelX + 58, y);
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(price === undefined || price === 0 ? 'free' : `cost ${price}`, panelX + panelW - 62, y);
}

// The help overlay (H): every tool with its key and cost, the other keys,
// and a hint for each of the three goals. Drawn only while open.
function paintHelp(ctx, world) {
  const panelW = 560;
  const rowH = 26;
  const panelH = 64 + TOOLS.length * rowH + 5 * 24 + 46;
  const panelX = (FIELD.width - panelW) / 2;
  const panelY = (FIELD.height - panelH) / 2;
  ctx.fillStyle = 'rgba(10, 18, 30, 0.72)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.fillStyle = PALETTE.panel;
  roundedBox(ctx, panelX, panelY, panelW, panelH, 12);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('HOW TO PLAY — press H to close', panelX + 20, panelY + 36);
  let rowY = panelY + 64;
  for (const tool of TOOLS) {
    paintHelpRow(ctx, tool, panelX, rowY, panelW);
    rowY += rowH;
  }
  rowY += 8;
  const keyLines = [
    'Space — pause / resume',
    'U — undo last part (refunds it)   •   C — clear everything',
    'G — flip gravity   •   Right-click — erase a part   •   H — this help',
  ];
  const hintLines = [
    'Goals: build a tower above the ★ star line, bridge the gap,',
    'and knock every castle block down. A balloon tied with rope',
    'to a crate lifts the crate — float one over the castle wall!',
  ];
  ctx.font = '15px system-ui, sans-serif';
  const drawLines = (rows, color) => {
    ctx.fillStyle = color;
    rows.forEach((row) => {
      ctx.fillText(row, panelX + 20, rowY);
      rowY += 24;
    });
  };
  drawLines(keyLines, '#fff');
  rowY += 6;
  drawLines(hintLines, PALETTE.accent);
}

// The castle tally shown after the castle goal's label.
function castleSuffix(goal, world) {
  if (goal.id !== 'castle') return '';
  return `  ${world.castleFallen}/${world.castleBlocks} down`;
}

// The message toast, centred near the top. It fades out after 3 seconds.
function paintToast(ctx, world) {
  if (!world.message || world.messageAge >= 3) return;
  ctx.fillStyle = 'rgba(16,28,44,0.9)';
  const toastW = ctx.measureText(world.message).width + 28;
  const toastX = (FIELD.width - toastW) / 2;
  roundedBox(ctx, toastX, 74, toastW, 36, 9);
  ctx.fill();
  ctx.fillStyle = PALETTE.accent;
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(world.message, toastX + 14, 98);
}

// The pause veil and its prompt.
function paintPaused(ctx) {
  ctx.fillStyle = 'rgba(16,28,44,0.75)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PAUSED — press Space to play', FIELD.width / 2, FIELD.height / 2);
  ctx.textAlign = 'left';
}

function paintPanel(ctx, world) {
  const panelX = 8;
  const panelY = 68;
  const panelW = 268;
  const goalsMet = Object.values(world.goalsDone).reduce((n, met) => n + (met ? 1 : 0), 0);
  const panelH = 30 + GOALS.length * 26 + 56;
  ctx.fillStyle = PALETTE.panel;
  roundedBox(ctx, panelX, panelY, panelW, panelH, 10);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(`TUMBLEWORKS  •  Score ${world.score}`, panelX + 12, panelY + 24);
  ctx.font = '15px system-ui, sans-serif';
  GOALS.forEach((goal, i) => {
    const done = world.goalsDone[goal.id];
    ctx.fillStyle = done ? PALETTE.good : '#fff';
    ctx.fillText(`${done ? '✓' : '○'} ${goal.label}${castleSuffix(goal, world)}`, panelX + 12, panelY + 52 + i * 26);
  });
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText(`${goalsMet}/3 goals  •  ${world.stats.parts} parts  •  Space: pause`, panelX + 12, panelY + panelH - 32);
  ctx.fillText('U: undo last part  •  right-click: erase', panelX + 12, panelY + panelH - 12);
  // Castle label.
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('🏰 THE CASTLE — knock it down!', CASTLE.x - 110, CASTLE.baseY - 240);
  paintToast(ctx, world);
  if (world.paused) paintPaused(ctx);
}

// Draw the whole game for one frame. `screen` is title / play / over.
export function renderWorld(ctx, canvas, world, screen, mouse) {
  const { s: scale, ox: offX, oy: offY } = fitScale(canvas);
  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#0e1622';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(offX, offY);
  ctx.scale(scale, scale);
  // Seeded shake: the same seed renders the same frame.
  if (world.shake > 0) {
    const shakeX = (world.rng() - 0.5) * world.shake;
    const shakeY = (world.rng() - 0.5) * world.shake;
    ctx.translate(shakeX, shakeY);
  }
  paintSky(ctx, world);
  paintGround(ctx);
  paintLinks(ctx, world);
  for (const body of world.physics.bodies) paintBody(ctx, body);
  paintParticles(ctx, world);
  paintToolbar(ctx, world, mouse);
  paintPanel(ctx, world);
  if (world.helpOpen) paintHelp(ctx, world);
  if (screen === SCREEN_TITLE) {
    ctx.fillStyle = 'rgba(16,28,44,0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    const titleLines = [
      { font: 'bold 64px system-ui, sans-serif', color: '#fff', text: 'TUMBLEWORKS', y: 250 },
      { font: '24px system-ui, sans-serif', color: PALETTE.accent, text: 'Build it. Break it. Build it better.', y: 300 },
      { font: '19px system-ui, sans-serif', color: '#fff', text: 'Drag beams to build towers and bridges — roll wheels across them, then smash them.', y: 350 },
      { font: '19px system-ui, sans-serif', color: '#fff', text: 'Finish all 3 goals: reach the star line, span the gap, knock down the castle.', y: 382 },
      { font: '19px system-ui, sans-serif', color: '#fff', text: 'Press H anytime for help — every tool, key and goal hint.', y: 414 },
      { font: 'bold 22px system-ui, sans-serif', color: PALETTE.good, text: 'Click anywhere to start building', y: 440 },
    ];
    for (const line of titleLines) {
      ctx.font = line.font;
      ctx.fillStyle = line.color;
      ctx.fillText(line.text, FIELD.width / 2, line.y);
    }
    ctx.textAlign = 'left';
  }
  ctx.restore();
}
