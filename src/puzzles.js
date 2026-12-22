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
    tagline: "Ride the ramp down to the pond button",
    type: "button-press",
    gimmick: "ramps",
    objective: "Draw from the gold starter's line down the ramp to the button on the lower lawn, then press Space. Bend the line through the orbs for bonus score.",
    camera: { pos: [13, 11, 17], target: [2.6, 0.9, 6.6] },
    maxDraw: 22,
    layout: {
      button: { x: 1.2, z: 11.8, radius: 0.85 },
      fixtures: fixtureLine({ x: 3.5, z: 1.6, y: 0, yaw: 0, count: 4 }),
    },
    orbs: [
      { id: "orb-1", x: 3.0, z: 5.6, radius: 0.7 },
      { id: "orb-2", x: 4.0, z: 8.0, radius: 0.7 },
      { id: "orb-3", x: 3.2, z: 11.0, radius: 0.7 },
    ],
  },
  {
    id: "garden-detour",
    areaId: FIRST_AREA_ID,
    name: "Fountain Detour",
    tagline: "Slip between the fountain and the rail",
    type: "button-press",
    gimmick: "forbidden",
    objective: "Carry the wave past the fountain to the button by the south edge. No tiles inside the red fountain ring.",
    camera: { pos: [-11, 11, 11], target: [-3.4, 1.2, 0.8] },
    maxDraw: 18,
    layout: {
      forbidden: { x: -5.1, y: 1.4, z: 2.6, radius: 2.05 },
      button: { x: -2.0, z: 4.2, radius: 0.8 },
      fixtures: fixtureLine({ x: -6.2, z: -3.2, y: 0, yaw: 0, count: 3 }),
    },
    orbs: [
      { id: "orb-1", x: -4.6, z: -1.0, radius: 0.7 },
      { id: "orb-2", x: -3.0, z: 1.0, radius: 0.7 },
      { id: "orb-3", x: -1.2, z: 2.4, radius: 0.7 },
    ],
  },
  {
    id: "garden-thrift",
    areaId: FIRST_AREA_ID,
    name: "Thrifty Span",
    tagline: "Ten tiles to close the gap",
    type: "button-press",
    gimmick: "tight",
    objective: "The west and east stone lines are already set. Bridge them with as few tiles as you can; there are only 10.",
    camera: { pos: [1, 10, 13], target: [0, 1.4, 0.7] },
    maxDraw: 10,
    layout: {
      button: { x: 3.55, z: 0.7, radius: 0.78 },
      fixtures: [
        ...fixtureLine({ x: -2.64, z: 0.7, y: 1.42, yaw: Math.PI / 2, count: 3 }),
        ...fixtureLine({ x: 2.0, z: 0.7, y: 1.42, yaw: Math.PI / 2, count: 3 }),
      ],
    },
    orbs: [
      { id: "orb-1", x: -2.1, z: 0.7, radius: 0.7 },
      { id: "orb-2", x: -0.8, z: 1.3, radius: 0.7 },
      { id: "orb-3", x: 2.5, z: 0.7, radius: 0.7 },
    ],
  },
  {
    id: "garden-rail",
    areaId: FIRST_AREA_ID,
    name: "Rail Catch",
    tagline: "Over the plank and into the marble",
    type: "button-press",
    gimmick: "marble",
    objective: "The button is out of reach on foot. Run the wave along the top terrace, over the plank and into the steel marble, and let it roll down the rail onto the button.",
    camera: { pos: [9.5, 11, 3], target: [-0.8, 1.8, -3.6] },
    maxDraw: 17,
    layout: {
      button: { x: 0.3, y: 1.5, z: 3.72, radius: 0.9 },
      fixtures: fixtureLine({ x: -3.4, z: -9.0, y: 0, yaw: 0, count: 3 }),
    },
    orbs: [
      { id: "orb-1", x: -3.0, z: -6.4, radius: 0.7 },
      { id: "orb-2", x: -0.6, z: -5.4, radius: 0.7 },
      { id: "orb-3", x: 0.3, y: 2.1, z: 0.8, radius: 0.7 },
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
    objective: "Run the wave down the stone bridge and through the ruin arch. The dark stones under the arch are free: join them instead of drawing past.",
    camera: { pos: [18, 13, 16], target: [5, 1.7, 2.6] },
    maxDraw: 18,
    layout: {
      button: { x: 6.15, z: 1.32, radius: 0.8 },
      fixtures: [
        ...fixtureLine({ x: -3.6, z: 3.8, y: 0, yaw: Math.PI / 2, count: 4 }),
        ...fixtureLine({ x: 6.1, z: 4.4, y: 0, yaw: Math.PI, count: 5 }),
      ],
    },
    orbs: [
      { id: "orb-1", x: 0.2, z: 3.8, radius: 0.7 },
      { id: "orb-2", x: 3.6, z: 5.2, radius: 0.7 },
      { id: "orb-3", x: 6.1, z: 3.4, radius: 0.7 },
    ],
  },
  alpine: {
    id: "alpine-lake",
    areaId: "alpine",
    name: "Frozen Bell",
    tagline: "Village stones down to the lake button",
    type: "button-press",
    gimmick: "slope",
    objective: "Carry the cabin stones down the snowy ramp and around the bench to the frozen-lake button.",
    camera: { pos: [8, 12, 15], target: [-2.6, 1, 4.6] },
    maxDraw: 17,
    layout: {
      button: { x: -5.5, z: 8.4, radius: 0.85 },
      fixtures: fixtureLine({ x: -1.8, z: 1.3, y: 0, yaw: 0, count: 3 }),
    },
    orbs: [
      { id: "orb-1", x: -1.4, z: 4.8, radius: 0.7 },
      { id: "orb-2", x: -3.6, z: 6.6, radius: 0.7 },
      { id: "orb-3", x: -3.6, z: 9.6, radius: 0.7 },
    ],
  },
  harbor: {
    id: "harbor-loft",
    areaId: "harbor",
    name: "Loft Button",
    tagline: "Up the wharf ramp to the loft pad",
    type: "button-press",
    gimmick: "docks",
    objective: "Run the wharf stones up the ramp and across the loft to the warehouse button.",
    camera: { pos: [18, 14, 6], target: [8, 2, -1] },
    maxDraw: 18,
    layout: {
      button: { x: 8.4, z: -5.4, radius: 0.85 },
      fixtures: fixtureLine({ x: 8.5, z: 4.0, y: 0, yaw: Math.PI, count: 4 }),
    },
    orbs: [
      { id: "orb-1", x: 8.0, z: 0.4, radius: 0.7 },
      { id: "orb-2", x: 9.6, z: -2.8, radius: 0.7 },
      { id: "orb-3", x: 7.0, z: -3.8, radius: 0.7 },
    ],
  },
  bloom: {
    id: "bloom-gate",
    areaId: "bloom",
    name: "Gate Press",
    tagline: "Lawn stones to the garden button",
    type: "button-press",
    gimmick: "lawn",
    objective: "Join the lawn stones to the garden button on the far side of the gate.",
    camera: { pos: [16, 12, 18], target: [0, 1.0, 0] },
    maxDraw: 17,
    layout: {
      button: { x: 6.4, z: 3.4, radius: 0.82 },
      fixtures: fixtureLine({ x: -4.2, z: 3.4, y: 0.47, yaw: Math.PI / 2, count: 6 }),
    },
    orbs: [
      { id: "orb-1", x: 0.4, z: 4.4, radius: 0.7 },
      { id: "orb-2", x: 2.4, z: 2.6, radius: 0.7 },
      { id: "orb-3", x: 4.6, z: 4.2, radius: 0.7 },
    ],
  },
};

/**
 * Extra puzzles per world, played after that world's first puzzle. These use
 * the newer mechanics:
 *   layout.buttons  - several buttons; every one must be pressed (fork a line)
 *   layout.traps    - red pads; a falling tile landing on one fails the run
 *   layout.switches - blue pads that free the marble in a tower (layout.tracks)
 *   maxStrokes      - the whole solution must be drawn in this many lines
 *   ordered         - buttons must go down in the order they are listed
 *   syncWindow      - every button must go down within this many seconds
 *   keyOrbs         - the button stays locked until all three orbs are hit
 * The gold starter is the first fixture unless layout.starter names another.
 */
export const EXTRA_LEVELS = {
  garden: [
    {
      id: "garden-stones",
      areaId: "garden",
      name: "Stepping Stones",
      tagline: "Hop between the free stone lines",
      rule: "Stones",
      type: "button-press",
      gimmick: "stones",
      objective: "The dark stone lines are free and carry the wave for you, but you cannot afford to join them all. Pick the right ones to cross the lawn.",
      camera: { pos: [0, 15, 22], target: [0, 0.4, 9] },
      maxDraw: 24,
      layout: {
        button: { x: 7.2, z: 12.4, radius: 0.8 },
        fixtures: [
          ...fixtureLine({ x: -7.8, z: 9.4, y: 0, yaw: Math.PI / 2, count: 3 }),
          ...fixtureLine({ x: -5.0, z: 6.4, y: 0, yaw: Math.PI / 2, count: 6 }),
          ...fixtureLine({ x: -0.8, z: 8.0, y: 0, yaw: 0.9, count: 6 }),
          ...fixtureLine({ x: -5.6, z: 12.2, y: 0, yaw: Math.PI / 2, count: 5 }),
          ...fixtureLine({ x: 5.8, z: 7.4, y: 0, yaw: 0, count: 5 }),
        ],
      },
      orbs: [
        { id: "orb-1", x: -3.6, z: 6.4, radius: 0.7 },
        { id: "orb-2", x: 0.4, z: 9.0, radius: 0.7 },
        { id: "orb-3", x: 4.4, z: 11.4, radius: 0.7 },
      ],
    },
  ],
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
      maxDraw: 18,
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
      objective: "Red pads are traps: one falling tile on them ends the run. Weave between the two trap walls to the button.",
      camera: { pos: [-1.5, 14, 10.5], target: [-6.6, 2.5, 2.8] },
      maxDraw: 20,
      layout: {
        button: { x: -2.6, z: 1.2, radius: 0.8 },
        traps: [
          { x: -8.0, z: 0.9, radius: 0.75 },
          { x: -6.0, z: 3.0, radius: 0.75 },
          { x: -6.0, z: 4.7, radius: 0.75 },
          { x: -4.0, z: 0.9, radius: 0.75 },
        ],
        fixtures: fixtureLine({ x: -10.6, z: 1.2, y: 0, yaw: Math.PI / 2, count: 3 }),
      },
      orbs: [
      { id: "orb-1", x: -8.6, z: 2.6, radius: 0.7 },
      { id: "orb-2", x: -6.0, z: 1.2, radius: 0.7 },
      { id: "orb-3", x: -4.0, z: 3.0, radius: 0.7 },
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
      { id: "orb-2", x: 7.5, y: 2.9, z: -11.4, radius: 0.7 },
      { id: "orb-3", x: 4.0, z: -11.4, radius: 0.7 },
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
    {
      id: "desert-order",
      areaId: "desert",
      name: "Three Wells",
      tagline: "One, two, three, and in that order",
      rule: "In order",
      type: "button-press",
      gimmick: "order",
      ordered: true,
      objective: "The wells must go down in order: 1, then 2, then 3. The wave takes time to travel, so a longer branch arrives later.",
      camera: { pos: [-6, 16, 14], target: [-6.4, 2.4, 4.6] },
      maxDraw: 32,
      layout: {
        buttons: [
          { x: -8.4, z: 7.6, radius: 0.8 },
          { x: -4.6, z: 3.4, radius: 0.8 },
          { x: -9.8, z: 3.0, radius: 0.8 },
        ],
        fixtures: fixtureLine({ x: -2.4, z: 8.2, y: 0, yaw: -Math.PI / 2, count: 3 }),
      },
      orbs: [
        { id: "orb-1", x: -5.8, z: 7.8, radius: 0.7 },
        { id: "orb-2", x: -6.6, z: 5.0, radius: 0.7 },
        { id: "orb-3", x: -7.4, z: 1.4, radius: 0.7 },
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
      maxDraw: 20,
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
      { id: "orb-3", x: -7.2, z: 9.6, radius: 0.7 },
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
      maxDraw: 25,
      layout: {
        button: { x: 6.6, z: -7.6, radius: 0.8 },
        fixtures: fixtureLine({ x: 5.6, z: 1.2, y: 0, yaw: -Math.PI / 2, count: 3 }),
      },
      orbs: [
      { id: "orb-1", x: 3.6, z: 0.0, radius: 0.7 },
      { id: "orb-2", x: 2.2, z: -4.4, radius: 0.7 },
      { id: "orb-3", x: 4.6, z: -6.8, radius: 0.7 },
    ],
    },
    {
      id: "alpine-sync",
      areaId: "alpine",
      name: "Echo Bells",
      tagline: "Two bells, one ring",
      rule: "In sync",
      type: "button-press",
      gimmick: "sync",
      syncWindow: 0.4,
      objective: "Both bells must go down almost together. One is much closer, so give its branch a detour until the two arrive at the same time.",
      camera: { pos: [-5, 13, 17], target: [-5.6, 0.4, 7.8] },
      maxDraw: 24,
      layout: {
        buttons: [
          { x: -9.6, z: 8.2, radius: 0.8 },
          { x: -3.0, z: 6.2, radius: 0.8 },
        ],
        fixtures: fixtureLine({ x: -5.5, z: 4.4, y: 0, yaw: 0, count: 3 }),
      },
      orbs: [
        { id: "orb-1", x: -7.4, z: 6.8, radius: 0.7 },
        { id: "orb-2", x: -5.4, z: 7.2, radius: 0.7 },
        { id: "orb-3", x: -4.6, z: 9.0, radius: 0.7 },
      ],
    },
    {
      id: "alpine-avalanche",
      areaId: "alpine",
      name: "Avalanche",
      tagline: "Send a marble down the mountain",
      rule: "Marble",
      type: "button-press",
      gimmick: "tower",
      objective: "The village button is far below. Hit the blue switch to drop the marble down its tower and along the ramp, then catch it at the bottom with a line that carries on to the button.",
      camera: { pos: [-9, 14, 8], target: [2, 1.8, -3.4] },
      maxDraw: 22,
      layout: {
        button: { x: -4.8, z: 1.9, radius: 0.8 },
        switches: [{ x: 5.6, z: -7.2, radius: 0.75 }],
        tracks: [{ x: 3.0, z: -9.4, yaw: 0, levels: 3 }],
        fixtures: fixtureLine({ x: 9.4, z: -7.2, y: 0, yaw: -Math.PI / 2, count: 3 }),
      },
      orbs: [
        { id: "orb-1", x: 2.0, z: -5.8, radius: 0.7 },
        { id: "orb-2", x: 0.4, z: 0.4, radius: 0.7 },
        { id: "orb-3", x: -2.0, z: 2.0, radius: 0.7 },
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
      maxDraw: 26,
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
      maxDraw: 18,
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
    {
      id: "harbor-keys",
      areaId: "harbor",
      name: "Night Cargo",
      tagline: "Every orb is a key",
      rule: "Key orbs",
      type: "button-press",
      gimmick: "keys",
      keyOrbs: true,
      objective: "The button is locked until the wave has hit all three orbs. Any order will do, and branches count.",
      camera: { pos: [-3, 14, 18], target: [-3, 0.6, 4.2] },
      maxDraw: 32,
      layout: {
        button: { x: 2.4, z: 6.8, radius: 0.8 },
        fixtures: fixtureLine({ x: -9.6, z: 4.2, y: 0, yaw: Math.PI / 2, count: 3 }),
      },
      orbs: [
        { id: "orb-1", x: -6.2, z: 2.0, radius: 0.7 },
        { id: "orb-2", x: -3.0, z: 6.6, radius: 0.7 },
        { id: "orb-3", x: -0.4, z: 3.2, radius: 0.7 },
      ],
    },
    {
      id: "harbor-relay",
      areaId: "harbor",
      name: "Double Drop",
      tagline: "One marble sets off the next",
      rule: "Marble",
      type: "button-press",
      gimmick: "tower",
      objective: "Two towers in a chain. Tip onto the first switch, catch that marble below the wharf, and use it to throw the second switch.",
      camera: { pos: [16, 14, 13], target: [2.4, 0.8, 2.6] },
      maxDraw: 15,
      layout: {
        button: { x: -7.4, z: 0.6, radius: 0.8 },
        switches: [
          { x: 8.6, z: 3.6, radius: 0.75, track: 0 },
          { x: 0.0, z: 3.6, radius: 0.75, track: 1 },
        ],
        tracks: [
          { x: 8.2, z: 6.4, yaw: Math.PI / 2, levels: 4 },
          { x: -3.6, z: 0.6, yaw: Math.PI / 2, levels: 4 },
        ],
        fixtures: fixtureLine({ x: 12.4, z: 3.0, y: 0, yaw: -Math.PI / 2, count: 3 }),
      },
      orbs: [
        { id: "orb-1", x: 10.4, z: 3.0, radius: 0.7 },
        { id: "orb-2", x: 5.0, z: 6.4, radius: 0.7 },
        { id: "orb-3", x: -5.9, z: 0.6, radius: 0.7 },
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
      maxDraw: 26,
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
      maxDraw: 24,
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
    {
      id: "bloom-order",
      areaId: "bloom",
      name: "Petal Order",
      tagline: "Count the flowers down",
      rule: "In order",
      type: "button-press",
      gimmick: "order",
      ordered: true,
      objective: "Press the pads in order: 1, 2, 3. Number 3 is the closest to the start, so do not let the wave get there first.",
      camera: { pos: [-4, 14, 16], target: [-4.4, 0.4, 3] },
      maxDraw: 30,
      layout: {
        buttons: [
          { x: -4.0, z: 0.6, radius: 0.8 },
          { x: -1.4, z: 4.4, radius: 0.8 },
          { x: -7.4, z: 4.4, radius: 0.8 },
        ],
        fixtures: fixtureLine({ x: -8.6, z: -1.2, y: 0, yaw: 0, count: 3 }),
      },
      orbs: [
        { id: "orb-1", x: -6.6, z: 0.0, radius: 0.7 },
        { id: "orb-2", x: -3.3, z: 2.3, radius: 0.7 },
        { id: "orb-3", x: -5.4, z: 4.2, radius: 0.7 },
      ],
    },
    {
      id: "bloom-stones",
      areaId: "bloom",
      name: "Garden Path",
      tagline: "From the far terrace to the last flower",
      rule: "Stones",
      type: "button-press",
      gimmick: "stones",
      objective: "A long way across three lawns. Lean on the free stone lines, and leave the ones that lead you astray.",
      camera: { pos: [2, 18, 20], target: [-1, 0.4, 0.4] },
      maxDraw: 30,
      layout: {
        button: { x: 7.6, z: 5.2, radius: 0.8 },
        fixtures: [
          ...fixtureLine({ x: -9.4, z: -6.0, y: 0, yaw: Math.PI / 2, count: 3 }),
          ...fixtureLine({ x: -4.4, z: -0.4, y: 0, yaw: 0.9, count: 6 }),
          ...fixtureLine({ x: 1.2, z: 3.8, y: 0, yaw: Math.PI / 2, count: 6 }),
          ...fixtureLine({ x: -7.8, z: 2.0, y: 0, yaw: 0, count: 6 }),
          ...fixtureLine({ x: 0.6, z: 6.6, y: 0, yaw: Math.PI / 2, count: 5 }),
        ],
      },
      orbs: [
        { id: "orb-1", x: -5.4, z: -3.4, radius: 0.7 },
        { id: "orb-2", x: -0.6, z: 2.6, radius: 0.7 },
        { id: "orb-3", x: 5.4, z: 4.4, radius: 0.7 },
      ],
    },
  ],
};

/** Every area's puzzles, in play order. */
export const AREA_PUZZLES = {
  [FIRST_AREA_ID]: [...GARDEN_SUBLEVELS, ...EXTRA_LEVELS[FIRST_AREA_ID]],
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
    if (snapshot?.orderBroken) {
      return { success: false, reason: "wrong-order" };
    }
    if (snapshot?.syncBroken) {
      return { success: false, reason: "out-of-sync" };
    }
    const pressed = Boolean(snapshot?.buttonPressed);
    return { success: pressed, reason: pressed ? "button-complete" : "button-miss" };
  }

  return { success: false, reason: "unknown-type" };
}
