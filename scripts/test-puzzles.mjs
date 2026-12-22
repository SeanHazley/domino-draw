/** Checks the level data, the rules and the speed control, without a browser. */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  GARDEN_SUBLEVELS,
  FIRST_AREA_ID,
  evaluatePuzzle,
  puzzleById,
  orbsForLevel,
  scoreForRun,
  WORLD_LEVELS,
  EXTRA_LEVELS,
  levelsForArea,
  levelFor,
  allLevels,
  ORB_COUNT,
  ORB_POINTS,
  PUZZLE_BONUS,
} from "../src/puzzles.js";
import { Pacer } from "../src/pace.js";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

/** Feed the speed control a machine whose frame time depends on sharpness. */
function settle(frameMs) {
  globalThis.window ??= { devicePixelRatio: 2 };
  const pacer = new Pacer({ setPixelRatio() {} });
  for (let i = 0; i < 2000; i++) pacer.frame(frameMs(pacer.ratio));
  return pacer.ratio;
}

export async function testPuzzles({ check }) {
  check("a fast machine keeps the sharpest picture", settle(() => 16.7) === 2);
  const slow = settle((ratio) => 4 + 9 * ratio * ratio);
  check("a slow graphics card gets fewer pixels until it is smooth", slow < 1.5 && slow >= 0.75, `ratio ${slow.toFixed(2)}`);
  check("sharpness is not given up when it would not help", settle(() => 34) === 2);

  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const mainSrc = readFileSync(resolve(root, "src/main.js"), "utf8");
  const indexSrc = readFileSync(resolve(root, "src/index.html"), "utf8");
  assert(mainSrc.includes("levelsForArea"), "Area-select UI must be driven by levelsForArea().");
  assert(mainSrc.includes("sublevelSelect"), "Area-select UI must fill the sublevel list.");
  assert(indexSrc.includes('id="sublevel-select"'), "index.html must expose the garden sublevel select.");
  assert(indexSrc.includes('id="orb-pips"'), "index.html must expose the orb HUD.");
  assert(indexSrc.includes('id="hud-stock"'), "index.html must expose the tile stock HUD.");
  assert(indexSrc.includes('id="complete-banner"'), "index.html must expose the complete banner.");
  assert(mainSrc.includes("bestScoreKey"), "Area select should read stored best scores.");
  assert(mainSrc.includes("toastStock") || mainSrc.includes("Out of tiles"), "HUD must warn when the draw stock is empty.");

  const catalog = GARDEN_SUBLEVELS;
  assert(catalog.length === 4, `Expected exactly 4 garden sublevels, got ${catalog.length}.`);
  assert(
    catalog.every((entry) => entry.areaId === FIRST_AREA_ID && FIRST_AREA_ID === "garden"),
    "Every sublevel must be bound to the first area (garden).",
  );
  assert(new Set(catalog.map((entry) => entry.id)).size === 4, "Sublevel ids must be unique.");

  for (let i = 0; i < catalog.length; i++) {
    for (let j = i + 1; j < catalog.length; j++) {
      const a = catalog[i];
      const b = catalog[j];
      const sameObjective = a.objective === b.objective;
      const sameLayout = JSON.stringify(a.layout) === JSON.stringify(b.layout);
      assert(!(sameObjective && sameLayout), `${a.id} and ${b.id} are copies.`);
      assert(a.gimmick !== b.gimmick, `${a.id} and ${b.id} share a gimmick.`);
    }
  }

  function winSnapshot(puzzle) {
    return {
      tiles: [],
      drawnCount: 0,
      buttonPressed: true,
    };
  }

  function failSnapshot(puzzle) {
    return {
      tiles: [],
      drawnCount: 0,
      buttonPressed: false,
    };
  }

  const gimmicks = new Set();
  for (const puzzle of catalog) {
    gimmicks.add(puzzle.gimmick);
    assert(puzzle.type === "button-press", `${puzzle.id} must be a button-press puzzle.`);
    assert(Number(puzzle.maxDraw) > 0, `${puzzle.id} must ship a draw budget.`);
    assert(puzzle.layout?.button, `${puzzle.id} must have a ground button.`);
    assert(Array.isArray(puzzle.layout.fixtures) && puzzle.layout.fixtures.length > 0, `${puzzle.id} must ship map fixtures.`);
    assert(puzzleById(puzzle.id) === puzzle, `puzzleById(${puzzle.id}) must return the shipped record.`);
    const win = evaluatePuzzle(puzzle.id, winSnapshot(puzzle));
    const miss = evaluatePuzzle(puzzle.id, failSnapshot(puzzle));
    assert(win.success === true, `${puzzle.id} win snapshot should succeed (got ${win.reason}).`);
    assert(win.reason === "button-complete", `${puzzle.id} win reason should be button-complete.`);
    assert(miss.success === false, `${puzzle.id} miss snapshot should fail (got ${miss.reason}).`);
    const over = evaluatePuzzle(puzzle.id, {
      tiles: [],
      drawnCount: puzzle.maxDraw + 1,
      buttonPressed: true,
    });
    assert(over.success === false && over.reason === "over-budget", `${puzzle.id} over-budget must fail even if the button is down.`);
  }

  assert(gimmicks.size === catalog.length, "Each garden puzzle must use a distinct gimmick.");

  const detour = puzzleById("garden-detour");
  const forbiddenFail = evaluatePuzzle("garden-detour", {
    tiles: [{ x: detour.layout.forbidden.x, y: detour.layout.forbidden.y, z: detour.layout.forbidden.z, fallen: false }],
    drawnCount: 1,
    buttonPressed: true,
  });
  assert(forbiddenFail.reason === "forbidden-touched", "Fountain detour must fail when a drawn tile sits in the ring.");

  for (const puzzle of catalog) {
    assert(Array.isArray(puzzle.orbs) && puzzle.orbs.length === ORB_COUNT, `${puzzle.id} must ship exactly ${ORB_COUNT} orbs.`);
    assert(new Set(puzzle.orbs.map((orb) => orb.id)).size === ORB_COUNT, `${puzzle.id} orb ids must be unique.`);
    const keys = puzzle.orbs.map((orb) => `${orb.x},${orb.y},${orb.z}`);
    assert(new Set(keys).size === ORB_COUNT, `${puzzle.id} orb positions must be unique.`);
    const fromHelper = orbsForLevel(FIRST_AREA_ID, puzzle.id);
    assert(fromHelper.length === ORB_COUNT, `orbsForLevel(${puzzle.id}) should return ${ORB_COUNT}.`);
    const win = evaluatePuzzle(puzzle.id, winSnapshot(puzzle));
    assert(win.success === true, `${puzzle.id} success must stay independent of orbs.`);
    assert(
      scoreForRun({ success: win.success, collectedCount: 0 }) === PUZZLE_BONUS,
      `${puzzle.id} puzzle bonus should be ${PUZZLE_BONUS} with zero orbs.`,
    );
    assert(
      scoreForRun({ success: win.success, collectedCount: ORB_COUNT }) === PUZZLE_BONUS + ORB_COUNT * ORB_POINTS,
      `${puzzle.id} collecting ${ORB_COUNT} orbs should add ${ORB_COUNT * ORB_POINTS} without changing success.`,
    );
    assert(
      scoreForRun({ success: false, collectedCount: ORB_COUNT }) === ORB_COUNT * ORB_POINTS,
      "Orbs still score when the puzzle is unsolved.",
    );
  }

  for (const level of allLevels()) {
    assert(orbsForLevel(level.areaId, level.id).length === ORB_COUNT, `${level.id} must have ${ORB_COUNT} orbs.`);
  }

  const worlds = Object.values(WORLD_LEVELS);
  assert(worlds.length >= 4, "Every non-garden world must ship a button puzzle.");
  for (const level of worlds) {
    assert(level.type === "button-press", `${level.id} must be a button-press puzzle.`);
    assert(Number(level.maxDraw) > 0, `${level.id} must ship a draw budget.`);
    assert(level.layout?.button, `${level.id} must have a ground button.`);
    assert(Array.isArray(level.layout.fixtures) && level.layout.fixtures.length > 0, `${level.id} must ship map fixtures.`);
    assert(levelFor(level.areaId)?.id === level.id, `levelFor(${level.areaId}) should return ${level.id}.`);
    const win = evaluatePuzzle(level.id, winSnapshot(level));
    assert(win.success === true, `${level.id} button press should succeed.`);
  }

  const desert = WORLD_LEVELS.desert;
  assert(desert.layout.fixtures.length >= 9, "Mesa Crossing should ship a starter line plus an arch line.");
  assert(
    desert.layout.fixtures.some((tile) => Math.abs(tile.x - 6.1) < 0.2 && Math.abs(tile.z - 3.4) < 1.2),
    "Mesa Crossing must place onyx tiles under the ruin arch.",
  );
  assert(
    Math.abs(desert.layout.button.x - 6.15) < 0.2 && desert.layout.button.z < 2.2,
    "Mesa Crossing button should sit on the arch mesa, in front of the ruin.",
  );

  const extras = Object.values(EXTRA_LEVELS).flat();
  assert(
    allLevels().length === catalog.length + worlds.length + extras.length,
    "allLevels should union garden, world and extra puzzles.",
  );
  const ids = allLevels().map((level) => level.id);
  assert(new Set(ids).size === ids.length, "Every level id must be unique.");
  for (const level of extras) {
    assert(level.type === "button-press", `${level.id} must be a button-press puzzle.`);
    assert(Number(level.maxDraw) > 0, `${level.id} must ship a draw budget.`);
    assert(level.rule, `${level.id} must name its rule for the menu tag.`);
    assert(level.layout?.button || level.layout?.buttons?.length, `${level.id} must have a button.`);
    assert(level.layout.fixtures?.length > 0, `${level.id} must ship map fixtures.`);
    assert(levelsForArea(level.areaId).includes(level), `${level.id} must be listed in its area.`);
    assert(evaluatePuzzle(level.id, winSnapshot(level)).success === true, `${level.id} button press should succeed.`);
    if (level.layout.traps?.length) {
      const trapped = evaluatePuzzle(level.id, { ...winSnapshot(level), trapTriggered: true });
      assert(trapped.reason === "trap-touched", `${level.id} must fail when a trap is touched.`);
    }
    if (level.maxStrokes != null) {
      const extra = evaluatePuzzle(level.id, { ...winSnapshot(level), strokeCount: level.maxStrokes + 1 });
      assert(extra.reason === "too-many-lines", `${level.id} must fail past its stroke limit.`);
    }
    if (level.layout.tracks?.length) {
      assert(level.layout.switches?.length, `${level.id} needs a release switch for its marble track.`);
      for (const zone of level.layout.switches) {
        assert(zone.track == null || level.layout.tracks[zone.track], `${level.id} has a switch wired to a missing tower.`);
      }
    }
    if (level.ordered) {
      assert(level.layout.buttons?.length > 1, `${level.id} needs several buttons to have an order.`);
      const wrong = evaluatePuzzle(level.id, { ...winSnapshot(level), orderBroken: true });
      assert(wrong.reason === "wrong-order", `${level.id} must fail when the pads go down out of order.`);
    }
    if (level.syncWindow) {
      assert(level.layout.buttons?.length > 1, `${level.id} needs several buttons to be in sync.`);
      const late = evaluatePuzzle(level.id, { ...winSnapshot(level), syncBroken: true });
      assert(late.reason === "out-of-sync", `${level.id} must fail when the pads go down too far apart.`);
    }
  }
  for (const [flag, name] of [["ordered", "in-order"], ["syncWindow", "in-sync"], ["keyOrbs", "key-orb"], ["maxStrokes", "one-stroke"]]) {
    assert(allLevels().some((level) => level[flag]), `The game should ship at least one ${name} puzzle.`);
  }
  for (const level of allLevels()) {
    assert(level.layout.fixtures[level.layout.starter ?? 0], `${level.id} must have a starter tile.`);
  }
  for (const areaId of Object.keys(EXTRA_LEVELS)) {
    const opener = areaId === FIRST_AREA_ID ? GARDEN_SUBLEVELS[0] : WORLD_LEVELS[areaId];
    assert(levelsForArea(areaId)[0] === opener, `${areaId} should open with its original puzzle.`);
  }

  check(`${allLevels().length} levels have sound data and rules`, true);
}
