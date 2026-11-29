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
const clampToField = (v, max) => (v < 0 ? 0 : v > max ? max : v);

function screenToField(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const { s: scale, ox: offX, oy: offY } = fitScale(canvas);
  const rawX = (clientX - rect.left - offX) / scale;
  const rawY = (clientY - rect.top - offY) / scale;
  return { x: clampToField(rawX, FIELD.width), y: clampToField(rawY, FIELD.height) };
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

  // One-shot keyboard actions, by key. Tool keys are handled before this
  // table, so 'e' never reaches it — it picks the Erase tool instead.
  const KEY_ACTIONS = {
    ' ': (e) => {
      e.preventDefault();
      togglePause(world);
    },
    h: () => {
      world.helpOpen = !world.helpOpen;
    },
    c: () => clearBuilt(world),
    u: () => undoLast(world),
    // Escape drops whatever drag or grab is in progress, no harm done.
    Escape: () => {
      world.helpOpen = false;
      world.dragStart = null;
      world.dragCurrent = null;
      world.grabbed = null;
      world.windFrom = null;
    },
    g: () => {
      world.physics.gravity = world.physics.gravity > 0 ? -900 : 1500;
      world.message = world.physics.gravity < 0 ? 'Gravity flipped!' : 'Gravity normal';
      world.messageAge = 0;
    },
  };

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const tool = TOOLS.find((entry) => entry.key === e.key.toLowerCase());
    if (tool) {
      setTool(world, tool.id);
      return;
    }
    const action = KEY_ACTIONS[e.key] || KEY_ACTIONS[e.key.toLowerCase()];
    if (action) action(e);
  });
  return mouse;
}

// Which toolbar tool, if any, sits under field point (x, y).
function toolUnder(x, y) {
  // Recompute the toolbar layout the renderer uses: measure with a scratch canvas.
  const scratch = toolUnder.canvas || (toolUnder.canvas = document.createElement('canvas'));
  const measureCtx = scratch.getContext('2d');
  measureCtx.font = 'bold 15px system-ui, sans-serif';
  let cursorX = 8;
  let found = null;
  TOOLS.forEach((tool) => {
    const btnW = measureCtx.measureText(`${tool.key} ${tool.label}`).width + 22;
    const inside = x >= cursorX && x <= cursorX + btnW && y >= 8 && y <= 60;
    if (inside && !found) found = tool.id;
    cursorX += btnW + 6;
  });
  return found;
}
