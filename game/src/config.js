// Tumbleworks — every knob the game turns on, kept in one file so tuning
// never means hunting through the simulation. The playfield is a fixed
// 1280 by 720 logical space; the renderer stretches it to fit the window,
// so none of these numbers care about the screen you play on.
export const FIELD = { width: 1280, height: 720, groundY: 648 };

// One simulation tick, in seconds. The loop runs 60 of these a second no
// matter how fast the display refreshes, so the physics never depends on
// the monitor.
export const STEP = 1 / 60;

// How hard gravity pulls, in px per second squared.
export const GRAVITY = 1500;

// Solver passes per tick: each pass pulls every link back toward its rest
// length and re-checks collisions, so structures settle instead of sagging.
export const ITERATIONS = 12;

// The wheel tool's shape: how big the tyre is, and how many rim points
// make up its ring.
export const WHEEL = { radius: 18, spokes: 8 };

// The balloon tool's shape and lift: envelope radius, how hard it pulls
// upward (as a multiple of gravity) and its extra air drag. The pull is
// deliberately strong — six times gravity — so a single balloon can haul a
// crate up on a rope; `rise` caps the free climb speed (pixels per tick),
// so all that strength still reads as a slow float rather than a rocket.
export const BALLOON = { radius: 26, lift: 6.0, damping: 0.90, rise: 3.5 };

// Ceiling on live particles, so a long demolition never grows the list
// without bound.
export const PARTICLE_MAX = 400;

export const TOOLS = [
  {
    id: 'beam', key: '1', label: 'Beam',
    hint: 'Drag to lay a wooden beam',
  },
  {
    id: 'plank', key: '2', label: 'Plank',
    hint: 'Drag to lay a wide plank',
  },
  {
    id: 'ball', key: '3', label: 'Ball',
    hint: 'Click to drop a steel ball',
  },
  {
    id: 'box', key: '4', label: 'Crate',
    hint: 'Click to drop a wooden crate',
  },
  {
    id: 'spring', key: '5', label: 'Spring',
    hint: 'Drag between two points to spring them',
  },
  {
    id: 'rope', key: '6', label: 'Rope',
    hint: 'Drag to tie two points with rope',
  },
  {
    id: 'bomb', key: '7', label: 'Boom',
    hint: 'Click to blast everything nearby',
  },
  {
    id: 'grab', key: '8', label: 'Grab',
    hint: 'Drag any part around',
  },
  {
    id: 'balloon', key: '9', label: 'Balloon',
    hint: 'Click to drop a balloon that floats up',
  },
  {
    id: 'erase', key: 'e', label: 'Erase',
    hint: 'Click a part to remove it',
  },
  {
    id: 'wind', key: '0', label: 'Wind',
    hint: 'Hold and drag to blow a gust',
  },
  {
    id: 'wheel', key: 'w', label: 'Wheel',
    hint: 'Click to drop a rolling wheel',
  },
];

// What one use of each tool costs. Tools missing from this table — grab,
// erase, wind — are free. Bombs are free too: demolition is the reward.
export const COSTS = {
  beam: 2, plank: 3, ball: 4, box: 6, spring: 2,
  rope: 1, bomb: 0, wheel: 5, balloon: 8,
};

// Total budget for one build. Spending past this is refused, not allowed
// to go negative.
export const BUDGET = 120;

export const GOALS = [
  {
    id: 'tower', label: 'Tower: reach the star line',
    target: 300, kind: 'height',
  },
  {
    id: 'bridge', label: 'Bridge: span the gap',
    target: 1, kind: 'bridge',
  },
  {
    id: 'castle', label: 'Castle: knock every block down',
    target: 1, kind: 'castle',
  },
];

// Every colour the renderer uses, so the look can be retuned in one place.
export const PALETTE = {
  // Sky and ground.
  skyTop: '#2b4a6f', skyBottom: '#8fb8d8',
  ground: '#5d4a33', groundTop: '#7a6242', cliff: '#6b5a44',
  // Wood and steel.
  beam: '#c98f4a', beamEdge: '#8a5f2a', plank: '#d9a75e',
  steel: '#9fb4c8', steelEdge: '#5d7488', crate: '#b07a3e',
  // Links and markers.
  rope: '#e8dcc0', spring: '#e5534b',
  star: '#ffd94a', towerLine: '#ffd94a',
  // Text and panels.
  text: '#ffffff', muted: '#d7e2ec',
  panel: 'rgba(16, 28, 44, 0.88)', panelEdge: '#3d5a76',
  accent: '#ffd94a', danger: '#ff6b5e', good: '#7be495',
  // Wheel parts.
  wheel: '#3d5a76', wheelTread: '#22303f',
  wheelSpoke: '#9fb4c8', wheelHub: '#ffd94a',
  // Castle, dust and chips.
  castleBlock: '#c98f5e', dust: '#cbb98a', chip: '#c98f4a',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const BEST_KEY = 'tumbleworks.best';
