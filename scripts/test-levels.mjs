/**
 * Proves every level can be won, and can be won with all three orbs, inside
 * its tile budget, by planning a route and playing it through the real physics.
 */
import { allLevels } from "../src/puzzles.js";
import { installPlanner } from "./level-planner.mjs";

/** Levels are shared out between this many tabs. */
const TABS = 5;

/**
 * Hand-drawn routes for levels the planner cannot work out by itself, because
 * a marble carries the wave part of the way or because two waves have to be
 * timed. Each stroke is a list of [x, z].
 */
const MANUAL_SOLUTIONS = {
  "garden-rail": {
    win: [[[-3.4, -7.96], [-3.0, -7.0], [0.3, -4.8], [0.3, -2.3]]],
    perfect: [[[-3.4, -7.96], [-3.0, -6.4], [-0.6, -5.4], [0.3, -4.4], [0.3, -2.3]]],
  },
  "desert-tower": {
    win: [[[5.04, -6.4], [8.2, -6.4]]],
    perfect: [[[5.04, -6.4], [8.2, -6.4]]],
  },
  "desert-relay": {
    win: [[[8.4, -5.64], [8.4, -7.8]], [[3.2, -11.4], [0.4, -11.4], [-0.6, -10.6], [-1.0, -9.6]]],
    perfect: [[[8.4, -5.64], [8.4, -7.8]], [[3.2, -11.4], [0.4, -11.4], [-0.6, -10.6], [-1.0, -9.6]]],
  },
  "alpine-avalanche": {
    win: [[[8.36, -7.2], [5.6, -7.2]], [[3.0, 0.8], [1.0, 1.4], [-2.0, 2.0], [-4.8, 1.9]]],
    perfect: [[[8.36, -7.2], [5.6, -7.2]], [[3.0, 0.8], [1.0, 1.4], [-2.0, 2.0], [-4.8, 1.9]]],
  },
  "alpine-sync": {
    win: [[[-5.5, 5.44], [-7.4, 6.8], [-9.6, 8.2]], [[-5.5, 5.44], [-5.4, 7.6], [-4.0, 8.4], [-3.0, 6.2]]],
    perfect: [[[-5.5, 5.44], [-7.4, 6.8], [-9.6, 8.2]], [[-5.5, 5.44], [-5.4, 7.6], [-4.6, 8.6], [-3.4, 8.2], [-3.0, 6.2]]],
  },
  "harbor-relay": {
    win: [[[11.36, 3.0], [8.6, 3.6]], [[1.0, 6.4], [0.0, 3.6]]],
    perfect: [[[11.36, 3.0], [8.6, 3.6]], [[1.0, 6.4], [0.0, 3.6]]],
  },
};

/** Plan and play; nudge the planner's safety margins if a run falls short. */
async function attempt(page, level, orbs) {
  const manual = MANUAL_SOLUTIONS[level.id]?.[orbs ? "perfect" : "win"];
  const tries = manual ? [null] : [{}, { clear: 0.2 }, { trapMargin: 0.7, clear: 0.12 }, { clear: 0.35 }];
  let best = null;
  for (const options of tries) {
    const result = await page.evaluate(
      ([area, id, strokes, planOptions]) => {
        const p = window.__planner;
        p.load(area, id);
        const plan = strokes ? { strokes } : p.plan(planOptions);
        if (!plan) return null;
        return { ...p.play(plan.strokes, { stock: 99 }), strokes: plan.strokes };
      },
      [level.areaId, level.id, manual || null, { orbs, ...options }],
    );
    if (!result) continue;
    result.ok = result.solved && !result.early && !result.traps && (!orbs || result.orbs === 3);
    if (!best || (result.ok && !best.ok) || (result.ok && result.drawn < best.drawn)) best = result;
    if (result.ok) break;
  }
  return best;
}

async function verify(page, level, verbose) {
  // Locked buttons need the orbs, so there a win and a perfect run are the same.
  const win = await attempt(page, level, Boolean(level.keyOrbs));
  const perfect = await attempt(page, level, true);
  const cheat = await page.evaluate(([a, id]) => (window.__planner.load(a, id), window.__planner.cheat()), [level.areaId, level.id]);
  const problems = [];
  if (!win?.ok) problems.push("cannot be won");
  else if (win.drawn > level.maxDraw) problems.push(`win needs ${win.drawn}`);
  if (!perfect?.ok) problems.push(`3 orbs not reached (${perfect?.orbs ?? "no route"})`);
  else if (perfect.drawn > level.maxDraw) problems.push(`3 orbs need ${perfect.drawn}`);
  if (cheat.pressed) problems.push("a stray tile can press the button");
  const lines = [
    [
      level.id.padEnd(20),
      String(win?.ok ? win.drawn : "-").padStart(4),
      String(perfect?.ok ? perfect.drawn : "-").padStart(5),
      String(level.maxDraw).padStart(7),
      `${String(win?.seconds ?? "-").padStart(5)}s `,
      problems.length ? problems.join("; ") : "ok",
    ].join(" "),
  ];
  if (verbose || problems.length) {
    for (const [name, run] of [["win", win], ["perfect", perfect]]) {
      if (run) lines.push(`   ${name}: ${run.map}  orbs ${run.orbs} traps ${run.traps} early ${run.early} gaps [${run.gaps}]\n      ${JSON.stringify(run.strokes)}`);
    }
  }
  return { failed: problems.length > 0, text: lines.join("\n") };
}

export async function testLevels({ open, check, log, filters, verbose }) {
  const levels = allLevels().filter((level) => !filters.length || filters.some((f) => level.id.includes(f)));
  const results = [];
  let next = 0;
  const worker = async () => {
    const page = await open({ width: 640, height: 400 });
    await page.evaluate(installPlanner);
    while (next < levels.length) {
      const index = next++;
      results[index] = await verify(page, levels[index], verbose);
    }
    await page.context().close();
  };
  await Promise.all(Array.from({ length: Math.min(TABS, levels.length) }, worker));
  log(["level".padEnd(20), "win".padStart(4), "3orb".padStart(5), "budget".padStart(7), " time  result"].join(" "));
  for (const result of results) log(result.text);
  const failed = results.filter((r) => r.failed).length;
  check(`${levels.length} levels can be won with all three orbs`, levels.length > 0 && !failed, failed ? `${failed} failed` : "");
}
