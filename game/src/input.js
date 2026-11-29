// Tumbleworks — keyboard and mouse input: maps screen pixels to field
// coordinates and hands presses, moves and releases to the world.
//
// Right-click erases the part under the cursor (the context menu is
// suppressed on the canvas), U undoes the last placement, and the
// coordinate mapping is plain — the canvas fills the window, so a client
// pixel is a canvas pixel and the only conversion left is undoing the
// renderer's letterbox scale and offset.

import { FIELD, TOOLS } from './config.js';
import { fitScale } from './render.js';
import {
  moveAt, pressAt, releaseAt, setTool, togglePause, clearBuilt, undoLast, eraseAt,
} from './world.js';
import { ensureAudio, playPlace, playBoom } from './audio.js';

// Client (screen) coordinates into field coordinates, clamped to the field.
function screenToField(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const { s, ox, oy } = fitScale(canvas);
  const x = (clientX - rect.left - ox) / s;
  const y = (clientY - rect.top - oy) / s;
  return { x: Math.max(0, Math.min(FIELD.width, x)), y: Math.max(0, Math.min(FIELD.height, y)) };
}

// Wire up canvas + keyboard input for a live game. Returns the mouse tracker.
export function attachInput(canvas, world, onFirstClick) {
  const mouse = { x: 0, y: 0, down: false };
  let started = false;

  // Right-click erases without opening the browser menu.
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    ensureAudio();
    const p = screenToField(canvas, e.clientX, e.clientY);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.down = true;
    if (!started) {
      started = true;
      onFirstClick();
      return;
    }
    // A click while the help overlay is open just closes the help, so the
    // player never places a part by accident while reading it.
    if (world.helpOpen) {
      world.helpOpen = false;
      return;
    }
    // Right button: quick-erase the part under the cursor.
    if (e.button === 2) {
      eraseAt(world, p.x, p.y);
      return;
    }
    // Toolbar clicks pick a tool.
    if (p.y < 60) {
      const hit = toolUnder(p.x, p.y);
      if (hit) {
        setTool(world, hit);
        return;
      }
    }
    pressAt(world, p.x, p.y);
    if (world.tool === 'ball' || world.tool === 'box' || world.tool === 'wheel' || world.tool === 'balloon') playPlace();
    if (world.tool === 'bomb') playBoom();
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = screenToField(canvas, e.clientX, e.clientY);
    mouse.x = p.x;
    mouse.y = p.y;
    if (mouse.down) moveAt(world, p.x, p.y);
  });
  const up = (e) => {
    if (!mouse.down) return;
    mouse.down = false;
    const p = screenToField(canvas, e.clientX, e.clientY);
    releaseAt(world, p.x, p.y);
    if (world.tool === 'beam' || world.tool === 'plank' || world.tool === 'spring' || world.tool === 'rope') playPlace();
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const tool = TOOLS.find((entry) => entry.key === e.key.toLowerCase());
    if (tool) {
      setTool(world, tool.id);
      return;
    }
    if (e.key === ' ') {
      e.preventDefault();
      togglePause(world);
    }
    if (e.key === 'h' || e.key === 'H') {
      world.helpOpen = !world.helpOpen;
      return;
    }
    if (e.key === 'c' || e.key === 'C') clearBuilt(world);
    if (e.key === 'u' || e.key === 'U') undoLast(world);
    // Escape drops whatever drag or grab is in progress, no harm done.
    if (e.key === 'Escape') {
      world.helpOpen = false;
      world.dragStart = null;
      world.dragCurrent = null;
      world.grabbed = null;
      world.windFrom = null;
    }
    if (e.key === 'g' || e.key === 'G') {
      world.physics.gravity = world.physics.gravity > 0 ? -900 : 1500;
      world.message = world.physics.gravity < 0 ? 'Gravity flipped!' : 'Gravity normal';
      world.messageAge = 0;
    }
  });
  return mouse;
}

// Which toolbar tool, if any, sits under field point (x, y).
function toolUnder(x, y) {
  // Recompute the toolbar layout the renderer uses: measure with a scratch canvas.
  const scratch = toolUnder.canvas || (toolUnder.canvas = document.createElement('canvas'));
  const ctx = scratch.getContext('2d');
  ctx.font = 'bold 15px system-ui, sans-serif';
  let cx = 8;
  for (const tool of TOOLS) {
    const tw = ctx.measureText(`${tool.key} ${tool.label}`).width + 22;
    if (x >= cx && x <= cx + tw && y >= 8 && y <= 60) return tool.id;
    cx += tw + 6;
  }
  return null;
}
