// Tumbleworks — every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to
// the window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720, groundY: 648 };

/** Fixed simulation step, in seconds: 60 updates a second whatever the display rate. */
export const STEP = 1 / 60;

export const GRAVITY = 1500;
export const ITERATIONS = 12;

/** The wheel tool's shape: radius in pixels and rim points per wheel. */
export const WHEEL = { radius: 18, spokes: 8 };

/** The balloon tool's shape and lift: radius in pixels, how hard it pulls
 *  up (as a multiple of gravity) and its extra air drag, which caps how
 *  fast it rises so it floats up gently instead of rocketing to the ceiling.
 *  The lift is deliberately strong — 6x gravity — so one balloon can haul a
 *  crate up on a rope; `rise` caps the free rise speed (px per step) so
 *  that strength still reads as a slow float, not a rocket. */
export const BALLOON = { radius: 26, lift: 6.0, damping: 0.90, rise: 3.5 };

/** Cap on live particles, so a long demolition never grows the list forever. */
export const PARTICLE_MAX = 400;

export const TOOLS = [
  { id: 'beam', key: '1', label: 'Beam', hint: 'Drag to lay a wooden beam' },
  { id: 'plank', key: '2', label: 'Plank', hint: 'Drag to lay a wide plank' },
  { id: 'ball', key: '3', label: 'Ball', hint: 'Click to drop a steel ball' },
  { id: 'box', key: '4', label: 'Crate', hint: 'Click to drop a wooden crate' },
  { id: 'spring', key: '5', label: 'Spring', hint: 'Drag between two points to spring them' },
  { id: 'rope', key: '6', label: 'Rope', hint: 'Drag to tie two points with rope' },
  { id: 'bomb', key: '7', label: 'Boom', hint: 'Click to blast everything nearby' },
  { id: 'grab', key: '8', label: 'Grab', hint: 'Drag any part around' },
  { id: 'balloon', key: '9', label: 'Balloon', hint: 'Click to drop a balloon that floats up' },
  { id: 'erase', key: 'e', label: 'Erase', hint: 'Click a part to remove it' },
  { id: 'wind', key: '0', label: 'Wind', hint: 'Hold and drag to blow a gust' },
  { id: 'wheel', key: 'w', label: 'Wheel', hint: 'Click to drop a rolling wheel' },
];

export const COSTS = { beam: 2, plank: 3, ball: 4, box: 6, spring: 2, rope: 1, bomb: 0, wheel: 5, balloon: 8 };
export const BUDGET = 120;

export const GOALS = [
  { id: 'tower', label: 'Tower: reach the star line', target: 300, kind: 'height' },
  { id: 'bridge', label: 'Bridge: span the gap', target: 1, kind: 'bridge' },
  { id: 'castle', label: 'Castle: knock every block down', target: 1, kind: 'castle' },
];

export const PALETTE = {
  skyTop: '#2b4a6f', skyBottom: '#8fb8d8', ground: '#5d4a33', groundTop: '#7a6242',
  cliff: '#6b5a44', beam: '#c98f4a', beamEdge: '#8a5f2a', plank: '#d9a75e',
  steel: '#9fb4c8', steelEdge: '#5d7488', crate: '#b07a3e', rope: '#e8dcc0',
  spring: '#e5534b', star: '#ffd94a', towerLine: '#ffd94a', text: '#ffffff',
  muted: '#d7e2ec', panel: 'rgba(16, 28, 44, 0.88)', panelEdge: '#3d5a76',
  accent: '#ffd94a', danger: '#ff6b5e', good: '#7be495',
  wheel: '#3d5a76', wheelTread: '#22303f', wheelSpoke: '#9fb4c8', wheelHub: '#ffd94a',
  castleBlock: '#c98f5e', dust: '#cbb98a', chip: '#c98f4a',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const BEST_KEY = 'tumbleworks.best';
