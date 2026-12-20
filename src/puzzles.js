export const FIRST_AREA_ID = "garden";

export const ORB_COUNT = 3;
export const ORB_POINTS = 100;
export const PUZZLE_BONUS = 400;
export const FIXTURE_SPACING = 0.52;

/**
 * Pre-placed map tiles. yaw 0 faces +z (same convention as ramps).
 * These sit on the board, do not cost draw stock, and cannot be undone.
 */
export function fixtureLine({ x, z, y, yaw = 0, count }) {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const tiles = [];
  for (let i = 0; i < count; i++) {
    tiles.push({
      x: x + fx * FIXTURE_SPACING * i,
      y,
      z: z + fz * FIXTURE_SPACING * i,
      yaw,
    });
  }
  return tiles;
}

function inRadius(point, zone) {
  if (!point || !zone) return false;
  const dx = point.x - zone.x;
  const dy = (point.y ?? zone.y) - zone.y;
  const dz = point.z - zone.z;
  return dx * dx + dy * dy + dz * dz <= zone.radius * zone.radius;
}

/**
 * Four Terrace Garden sublevels. Every level is a button-press puzzle with
 * a draw budget, pre-placed fixture tiles, and optional extra constraints.
 * Orbs are bonus score and never change success.
 */
export const GARDEN_SUBLEVELS = [
  {
    id: "garden-cascade",
    areaId: FIRST_AREA_ID,
    name: "Terrace Cascade",
    tagline: "Ride the ramps, slam the pond button",
    type: "button-press",
    gimmick: "ramps",
    objective: "Draw a short line from the lowest stone line to the pond button, then tip it. Bonus: link the upper terraces down the ramps to grab all three orbs (14 tiles).",
    camera: { pos: [16, 13, 16], target: [0, 1.5, 1] },
    maxDraw: 14,
    layout: {
      button: { x: -6.4, y: 0.4, z: 11.8, radius: 0.85 },
      fixtures: [
        ...fixtureLine({ x: -2.3, z: -9.5, y: 2.62, yaw: 0, count: 5 }),
        ...fixtureLine({ x: 3.4, z: -1.4, y: 1.42, yaw: 0, count: 6 }),
        ...fixtureLine({ x: -5.8, z: 8.6, y: 0.4, yaw: 0, count: 4 }),
      ],
    },
    orbs: [
      { id: "orb-1", x: -4.0, y: 3.08, z: -5.4, radius: 0.72 },
      { id: "orb-2", x: 4.6, y: 1.88, z: 2.4, radius: 0.72 },
      { id: "orb-3", x: 3.6, y: 0.86, z: 8.2, radius: 0.72 },
    ],
  },
  {
    id: "garden-detour",
    areaId: FIRST_AREA_ID,
    name: "Fountain Detour",
    tagline: "Around the fountain, onto the lantern pad",
    type: "button-press",
    gimmick: "forbidden",
    objective: "Use 12 tiles to reach the lantern button. Do not place anything inside the fountain ring.",
    camera: { pos: [12, 10, 11], target: [0, 1.4, 1.4] },
    maxDraw: 12,
    layout: {
      forbidden: { x: -5.1, y: 1.4, z: 2.6, radius: 2.05 },
      button: { x: 5.2, y: 1.42, z: 0.2, radius: 0.8 },
      fixtures: fixtureLine({ x: 1.0, z: 0.2, y: 1.42, yaw: Math.PI / 2, count: 5 }),
    },
    orbs: [
      { id: "orb-1", x: -3.4, y: 3.08, z: -9.2, radius: 0.7 },
      { id: "orb-2", x: 6.6, y: 1.88, z: 3.5, radius: 0.7 },
      { id: "orb-3", x: 2.6, y: 0.86, z: 7.6, radius: 0.72 },
    ],
  },
  {
    id: "garden-thrift",
    areaId: FIRST_AREA_ID,
    name: "Thrifty Span",
    tagline: "Eight tiles to close the gap",
    type: "button-press",
    gimmick: "tight",
    objective: "The west and east stone lines are already set. Spend at most 8 tiles bridging them, then tip onto the east button.",
    camera: { pos: [1, 10, 13], target: [0, 1.4, 0.7] },
    maxDraw: 8,
    layout: {
      button: { x: 3.55, y: 1.42, z: 0.7, radius: 0.78 },
      fixtures: [
        ...fixtureLine({ x: -2.64, z: 0.7, y: 1.42, yaw: Math.PI / 2, count: 3 }),
        ...fixtureLine({ x: 2.0, z: 0.7, y: 1.42, yaw: Math.PI / 2, count: 3 }),
      ],
    },
    orbs: [
      { id: "orb-1", x: -5.4, y: 1.88, z: -2.6, radius: 0.7 },
      { id: "orb-2", x: 0.3, y: 1.88, z: 3.6, radius: 0.7 },
      { id: "orb-3", x: 5.6, y: 1.88, z: -2.6, radius: 0.7 },
    ],
  },
  {
    id: "garden-rail",
    areaId: FIRST_AREA_ID,
    name: "Rail Catch",
    tagline: "Knock the marble onto the cup button",
    type: "button-press",
    gimmick: "marble",
    objective: "Tip the stone line into the marble so it rolls down the rail onto the catch-cup button. Your 9 tiles are for the bonus orbs.",
    camera: { pos: [9.5, 8.5, 7], target: [0.3, 1.6, 0.4] },
    maxDraw: 9,
    layout: {
      button: { x: 0.3, y: 1.5, z: 3.72, radius: 0.9 },
      fixtures: fixtureLine({ x: 0.3, z: -3.3, y: 0, yaw: 0, count: 2 }),
    },
    orbs: [
      { id: "orb-1", x: 0.3, y: 2.35, z: -3.6, radius: 0.7 },
      { id: "orb-2", x: 4.8, y: 1.88, z: 0.2, radius: 0.7 },
      { id: "orb-3", x: -3.6, y: 0.86, z: 6.4, radius: 0.72 },
    ],
  },
];

export const SANDBOX_ORBS = {
  garden: GARDEN_SUBLEVELS[0].orbs,
  desert: [
    { id: "orb-1", x: -6.5, y: 3.02, z: 4.5, radius: 0.7 },
    { id: "orb-2", x: 0.1, y: 3.0, z: 3.8, radius: 0.7 },
    { id: "orb-3", x: 1.2, y: 1.02, z: -7.4, radius: 0.7 },
  ],
  alpine: [
    { id: "orb-1", x: -5.5, y: 0.9, z: 8.4, radius: 0.7 },
    { id: "orb-2", x: 3.4, y: 1.9, z: -0.6, radius: 0.7 },
    { id: "orb-3", x: 1.6, y: 3.38, z: -8.4, radius: 0.7 },
  ],
  harbor: [
    { id: "orb-1", x: -2.5, y: 1.02, z: 4.2, radius: 0.7 },
    { id: "orb-2", x: 8.6, y: 1.92, z: 3.0, radius: 0.7 },
    { id: "orb-3", x: 8.4, y: 3.02, z: -5.4, radius: 0.7 },
  ],
  bloom: [
    { id: "orb-1", x: 0.0, y: 0.92, z: 3.4, radius: 0.7 },
    { id: "orb-2", x: 5.8, y: 1.82, z: -7.4, radius: 0.7 },
    { id: "orb-3", x: -8.2, y: 0.76, z: -8.2, radius: 0.7 },
  ],
};

/** One button puzzle per sandbox world. */
export const WORLD_LEVELS = {
  desert: {
    id: "desert-bridge",
    areaId: "desert",
    name: "Mesa Crossing",
    tagline: "Bridge stones through the ruin arch",
    type: "button-press",
    gimmick: "bridge",
    objective: "16 tiles to join the bridge stones to the arch line, then tip a falling tile onto the mesa button in front of the ruin.",
    camera: { pos: [18, 13, 16], target: [5, 1.7, 2.6] },
    maxDraw: 16,
    layout: {
      button: { x: 6.15, y: 1.72, z: 1.32, radius: 0.8 },
      fixtures: [
        ...fixtureLine({ x: -3.0, z: 3.8, y: 2.55, yaw: Math.PI / 2, count: 6 }),
        ...fixtureLine({ x: 6.1, z: 4.18, y: 1.72, yaw: Math.PI, count: 4 }),
      ],
    },
    orbs: SANDBOX_ORBS.desert,
  },
  alpine: {
    id: "alpine-lake",
    areaId: "alpine",
    name: "Frozen Bell",
    tagline: "Village stones down to the lake button",
    type: "button-press",
    gimmick: "slope",
    objective: "18 tiles to carry the cabin stones down the ramp, around the bench, to the frozen-lake button.",
    camera: { pos: [8, 12, 15], target: [-2.6, 1, 4.6] },
    maxDraw: 18,
    layout: {
      button: { x: -5.5, z: 8.4, radius: 0.85 },
      fixtures: fixtureLine({ x: -1.8, z: 1.3, y: 0, yaw: 0, count: 3 }),
    },
    orbs: SANDBOX_ORBS.alpine,
  },
  harbor: {
    id: "harbor-loft",
    areaId: "harbor",
    name: "Loft Button",
    tagline: "Up the wharf ramp to the loft pad",
    type: "button-press",
    gimmick: "docks",
    objective: "14 tiles to run the wharf stones up the ramp and across the loft to the warehouse button.",
    camera: { pos: [18, 14, 6], target: [8, 2, -1] },
    maxDraw: 14,
    layout: {
      button: { x: 8.4, z: -5.4, radius: 0.85 },
      fixtures: fixtureLine({ x: 8.5, z: 4.0, y: 0, yaw: Math.PI, count: 4 }),
    },
    orbs: SANDBOX_ORBS.harbor,
  },
  bloom: {
    id: "bloom-gate",
    areaId: "bloom",
    name: "Gate Press",
    tagline: "Lawn stones to the garden button",
    type: "button-press",
    gimmick: "lawn",
    objective: "14 tiles to join the lawn stones and slam the garden button.",
    camera: { pos: [16, 12, 18], target: [0, 1.0, 0] },
    maxDraw: 14,
    layout: {
      button: { x: 6.4, y: 0.48, z: 3.4, radius: 0.82 },
      fixtures: fixtureLine({ x: -4.2, z: 3.4, y: 0.47, yaw: Math.PI / 2, count: 6 }),
    },
    orbs: SANDBOX_ORBS.bloom,
  },
};

/**
 * Extra puzzles per world, played after that world's first puzzle. These use
 * the newer mechanics:
 *   layout.buttons  - several buttons; every one must be pressed (fork a line)
 *   layout.traps    - red pads; a falling tile landing on one fails the run
 *   maxStrokes      - the whole solution must be drawn in this many lines
 */
export const EXTRA_LEVELS = {
  desert: [
    {
      id: "desert-twin",
      areaId: "desert",
      name: "Twin Wells",
      tagline: "Split the wave around the ruin wall",
      rule: "Twin",
      type: "button-press",
      gimmick: "twin",
      objective: "Two wells, two buttons. The stone line runs into a ruin wall: fork your tiles around both sides so a falling tile lands on each button.",
      camera: { pos: [3.5, 13, -1.5], target: [-3.4, 0.6, -8.6] },
      maxDraw: 17,
      layout: {
        buttons: [
          { x: -5.6, z: -6.6, radius: 0.8 },
          { x: -1.2, z: -6.6, radius: 0.8 },
        ],
        fixtures: fixtureLine({ x: -3.4, z: -11.6, y: 0, yaw: 0, count: 3 }),
      },
      orbs: [
        { id: "orb-1", x: -4.9, z: -9.9, radius: 0.7 },
        { id: "orb-2", x: -1.4, z: -8.4, radius: 0.7 },
        { id: "orb-3", x: -3.4, z: -6.3, radius: 0.7 },
      ],
    },
    {
      id: "desert-slalom",
      areaId: "desert",
      name: "Ruin Slalom",
      tagline: "Weave past the red trap pads",
      rule: "Traps",
      type: "button-press",
      gimmick: "traps",
      objective: "Red pads are traps: if a falling tile lands on one, the run fails. Weave around them across the high mesa to the button.",
      camera: { pos: [-1.5, 14, 10.5], target: [-6.6, 2.5, 2.8] },
      maxDraw: 20,
      layout: {
        button: { x: -4.4, z: 1.2, radius: 0.8 },
        traps: [
          { x: -6.6, z: 1.2, radius: 0.75 },
          { x: -6.6, z: 2.9, radius: 0.75 },
        ],
        fixtures: fixtureLine({ x: -10.6, z: 1.2, y: 0, yaw: Math.PI / 2, count: 3 }),
      },
      orbs: [
        { id: "orb-1", x: -7.6, z: 3.0, radius: 0.7 },
        { id: "orb-2", x: -6.0, z: 4.4, radius: 0.7 },
        { id: "orb-3", x: -3.0, z: 6.6, radius: 0.7 },
      ],
    },
    {
      id: "desert-tower",
      areaId: "desert",
      name: "Steel Tower",
      tagline: "A marble run does the heavy lifting",
      rule: "Marble",
      type: "button-press",
      gimmick: "tower",
      objective: "Your 8 tiles cannot reach the button. Tip a tile onto the blue switch instead: it lets the marble go, and the marble zig-zags down the steel tower and rolls out over the button.",
      camera: { pos: [9, 11, -2], target: [4.4, 1, -9.6] },
      maxDraw: 8,
      layout: {
        button: { x: 1.4, z: -11.4, radius: 0.8 },
        switches: [{ x: 8.2, z: -6.4, radius: 0.75 }],
        tracks: [{ x: 7.4, z: -11.4, yaw: Math.PI / 2, levels: 4 }],
        fixtures: fixtureLine({ x: 4.0, z: -6.4, y: 0, yaw: Math.PI / 2, count: 3 }),
      },
      orbs: [
        { id: "orb-1", x: 6.4, z: -6.4, radius: 0.7 },
        { id: "orb-2", x: 4.0, z: -11.4, radius: 0.7 },
        { id: "orb-3", x: 10.2, z: -11.4, radius: 0.7 },
      ],
    },
    {
      id: "desert-relay",
      areaId: "desert",
      name: "Marble Relay",
      tagline: "Throw the switch, let the marble finish it",
      rule: "Marble",
      type: "button-press",
      gimmick: "tower",
      objective: "The button is too far for your tiles alone. Run the stones onto the blue switch to send the marble down the steel tower, then draw a line across its path: the marble knocks it over and the wave carries on to the button.",
      camera: { pos: [10, 12, -1], target: [3.6, 1, -9.4] },
      maxDraw: 15,
      layout: {
        button: { x: -1.0, z: -9.6, radius: 0.8 },
        switches: [{ x: 8.4, z: -7.8, radius: 0.75 }],
        tracks: [{ x: 7.4, z: -11.4, yaw: Math.PI / 2, levels: 4 }],
        fixtures: fixtureLine({ x: 8.4, z: -4.6, y: 0, yaw: Math.PI, count: 3 }),
      },
      orbs: [
        { id: "orb-1", x: 8.4, z: -6.4, radius: 0.7 },
        { id: "orb-2", x: 2.0, z: -11.4, radius: 0.7 },
        { id: "orb-3", x: -1.0, z: -11.0, radius: 0.7 },
      ],
    },
  ],
  alpine: [
    {
      id: "alpine-fork",
      areaId: "alpine",
      name: "Lake Fork",
      tagline: "Two bells across the frozen lake",
      rule: "Twin",
      type: "button-press",
      gimmick: "twin",
      objective: "Both lake buttons must go down. Fork the wave from the stone line: one branch west to the snowman, one around the bench.",
      camera: { pos: [-0.5, 12, 15.5], target: [-5.5, 0.4, 7.6] },
      maxDraw: 17,
      layout: {
        buttons: [
          { x: -8.4, z: 8.4, radius: 0.8 },
          { x: -3.0, z: 10.8, radius: 0.8 },
        ],
        fixtures: fixtureLine({ x: -5.5, z: 4.6, y: 0, yaw: 0, count: 3 }),
      },
      orbs: [
        { id: "orb-1", x: -6.9, z: 6.9, radius: 0.7 },
        { id: "orb-2", x: -4.0, z: 8.4, radius: 0.7 },
        { id: "orb-3", x: -10.0, z: 5.8, radius: 0.7 },
      ],
    },
    {
      id: "alpine-run",
      areaId: "alpine",
      name: "Ramp Run",
      tagline: "One unbroken line up to the top cabin",
      rule: "1 stroke",
      type: "button-press",
      gimmick: "one-stroke",
      maxStrokes: 1,
      objective: "One stroke only. Draw a single continuous line from the village stones, up the ramp and across the top platform to the button by the cabin.",
      camera: { pos: [14, 13, 4], target: [4, 2, -3.6] },
      maxDraw: 24,
      layout: {
        button: { x: 6.6, z: -7.6, radius: 0.8 },
        fixtures: fixtureLine({ x: 5.6, z: 1.2, y: 0, yaw: -Math.PI / 2, count: 3 }),
      },
      orbs: [
        { id: "orb-1", x: 3.2, z: 0.4, radius: 0.7 },
        { id: "orb-2", x: 3.0, z: -4.0, radius: 0.7 },
        { id: "orb-3", x: 8.8, z: -9.8, radius: 0.7 },
      ],
    },
  ],
  harbor: [
    {
      id: "harbor-traps",
      areaId: "harbor",
      name: "Dockside Traps",
      tagline: "Thread the gap between the red pads",
      rule: "Traps",
      type: "button-press",
      gimmick: "traps",
      objective: "Three trap pads guard the dock. Bend your line around them and tip a falling tile onto the button by the water.",
      camera: { pos: [-2, 13, 15], target: [-3.4, 0.6, 4.4] },
      maxDraw: 23,
      layout: {
        button: { x: 2.6, z: 4.4, radius: 0.8 },
        traps: [
          { x: -4.6, z: 4.4, radius: 0.75 },
          { x: -1.4, z: 6.4, radius: 0.75 },
          { x: -1.4, z: 3.0, radius: 0.75 },
        ],
        fixtures: fixtureLine({ x: -9.4, z: 4.4, y: 0, yaw: Math.PI / 2, count: 3 }),
      },
      orbs: [
        { id: "orb-1", x: -4.6, z: 2.6, radius: 0.7 },
        { id: "orb-2", x: -2.8, z: 5.2, radius: 0.7 },
        { id: "orb-3", x: 0.6, z: 6.6, radius: 0.7 },
      ],
    },
    {
      id: "harbor-fork",
      areaId: "harbor",
      name: "Wharf Fork",
      tagline: "Two loading pads, one stone line",
      rule: "Twin",
      type: "button-press",
      gimmick: "twin",
      objective: "Press both loading pads on the upper wharf. Split the wave where the stone line ends: one branch east, one north past the barrel.",
      camera: { pos: [15, 12, 11], target: [8, 1.5, 2.6] },
      maxDraw: 19,
      layout: {
        buttons: [
          { x: 10.6, z: 3.2, radius: 0.8 },
          { x: 8.4, z: 6.4, radius: 0.8 },
        ],
        fixtures: fixtureLine({ x: 5.0, z: 2.0, y: 0, yaw: Math.PI / 2, count: 3 }),
      },
      orbs: [
        { id: "orb-1", x: 8.0, z: 2.6, radius: 0.7 },
        { id: "orb-2", x: 7.0, z: 4.4, radius: 0.7 },
        { id: "orb-3", x: 11.4, z: 1.4, radius: 0.7 },
      ],
    },
  ],
  bloom: [
    {
      id: "bloom-pair",
      areaId: "bloom",
      name: "Pinwheel Pair",
      tagline: "Fork the lawn line to both pads",
      rule: "Twin",
      type: "button-press",
      gimmick: "twin",
      objective: "Two garden pads on either side of the gate. Fork your line from the stone tiles so both go down.",
      camera: { pos: [0, 13, 14], target: [0, 0.5, 4] },
      maxDraw: 23,
      layout: {
        buttons: [
          { x: -4.0, z: 1.6, radius: 0.8 },
          { x: 4.0, z: 1.6, radius: 0.8 },
        ],
        fixtures: fixtureLine({ x: 0, z: 7.8, y: 0, yaw: Math.PI, count: 3 }),
      },
      orbs: [
        { id: "orb-1", x: -2.4, z: 4.6, radius: 0.7 },
        { id: "orb-2", x: 2.4, z: 4.4, radius: 0.7 },
        { id: "orb-3", x: 0, z: 3.2, radius: 0.7 },
      ],
    },
    {
      id: "bloom-sweep",
      areaId: "bloom",
      name: "Terrace Sweep",
      tagline: "One stroke from the terrace to the lawn",
      rule: "1 stroke",
      type: "button-press",
      gimmick: "one-stroke",
      maxStrokes: 1,
      objective: "One stroke only. Sweep a single line across the upper terrace, down the ramp and onto the lawn button.",
      camera: { pos: [15, 13, 6], target: [6.4, 0.9, -3] },
      maxDraw: 22,
      layout: {
        button: { x: 4.8, z: 2.8, radius: 0.8 },
        fixtures: fixtureLine({ x: 10.2, z: -5.0, y: 0, yaw: -Math.PI / 2, count: 3 }),
      },
      orbs: [
        { id: "orb-1", x: 7.4, z: -4.6, radius: 0.7 },
        { id: "orb-2", x: 4.8, z: -1.2, radius: 0.7 },
        { id: "orb-3", x: 8.0, z: -6.6, radius: 0.7 },
      ],
    },
  ],
};

/** Every area's puzzles, in play order. */
export const AREA_PUZZLES = {
  [FIRST_AREA_ID]: GARDEN_SUBLEVELS,
  ...Object.fromEntries(
    Object.entries(WORLD_LEVELS).map(([areaId, first]) => [areaId, [first, ...(EXTRA_LEVELS[areaId] || [])]]),
  ),
};

export function levelsForArea(areaId) {
  return AREA_PUZZLES[areaId] || [];
}

export function gardenSublevels() {
  return GARDEN_SUBLEVELS.filter((entry) => entry.areaId === FIRST_AREA_ID);
}

export function allLevels() {
  return Object.values(AREA_PUZZLES).flat();
}

export function puzzleById(id) {
  return allLevels().find((entry) => entry.id === id) || null;
}

export function levelFor(envId, puzzleId = null) {
  if (puzzleId) return puzzleById(puzzleId);
  return levelsForArea(envId)[0] || null;
}

/** Normalises the single `button` and multi `buttons` layout forms. */
export function buttonsOf(layout) {
  if (!layout) return [];
  if (Array.isArray(layout.buttons)) return layout.buttons;
  return layout.button ? [layout.button] : [];
}

export function orbsForLevel(envId, puzzleId = null) {
  const source = levelFor(envId, puzzleId)?.orbs || SANDBOX_ORBS[envId];
  if (!Array.isArray(source)) return [];
  return source.map((orb) => ({
    id: orb.id,
    x: orb.x,
    y: orb.y,
    z: orb.z,
    radius: orb.radius ?? 0.7,
  }));
}

export function scoreForRun({ success = false, collectedCount = 0 } = {}) {
  const n = Math.max(0, Math.min(ORB_COUNT, Number(collectedCount) || 0));
  return n * ORB_POINTS + (success ? PUZZLE_BONUS : 0);
}

export function bestScoreKey(envId, puzzleId = null) {
  return `domino-draw-best:${envId}:${puzzleId || "sandbox"}`;
}

export function evaluatePuzzle(puzzleId, snapshot) {
  const puzzle = puzzleById(puzzleId);
  if (!puzzle) return { success: false, reason: "unknown-puzzle" };
  const tiles = Array.isArray(snapshot?.tiles) ? snapshot.tiles : [];
  const { type, layout, maxDraw } = puzzle;
  const drawnCount = Number(snapshot?.drawnCount ?? tiles.length) || 0;

  if (type === "button-press") {
    if (maxDraw != null && drawnCount > maxDraw) {
      return { success: false, reason: "over-budget" };
    }
    if (puzzle.maxStrokes != null && Number(snapshot?.strokeCount ?? 0) > puzzle.maxStrokes) {
      return { success: false, reason: "too-many-lines" };
    }
    if (layout.forbidden && tiles.some((tile) => inRadius(tile, layout.forbidden))) {
      return { success: false, reason: "forbidden-touched" };
    }
    if (snapshot?.trapTriggered) {
      return { success: false, reason: "trap-touched" };
    }
    const pressed = Boolean(snapshot?.buttonPressed);
    return { success: pressed, reason: pressed ? "button-complete" : "button-miss" };
  }

  return { success: false, reason: "unknown-type" };
}
