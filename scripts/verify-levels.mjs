/**
 * Proves every level can be won, and can be won with all three orbs, inside
 * its tile budget, by planning a route and playing it through the real physics.
 *
 *   npm run dev                          (in another terminal)
 *   npm run test:levels                  every level
 *   npm run test:levels -- desert-twin   only ids containing this text
 */
import { chromium } from "playwright";
import { allLevels } from "../src/puzzles.js";
import { installPlanner } from "./level-planner.mjs";
import { MANUAL_SOLUTIONS } from "./level-solutions.mjs";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const verbose = process.argv.includes("--verbose");
const url = process.env.DOMINO_URL || "http://127.0.0.1:5173/";
const levels = allLevels().filter((level) => !args.length || args.some((a) => level.id.includes(a)));

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
const errors = [];
page.on("pageerror", (err) => errors.push(String(err)));
await page.goto(url, { waitUntil: "networkidle" });
await page.evaluate(installPlanner);

/** Plan and play; nudge the planner's safety margins if a run falls short. */
async function attempt(level, orbs) {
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

let failed = 0;
console.log("level".padEnd(20), "win".padStart(4), "3orb".padStart(5), "budget".padStart(7), " time  result");
for (const level of levels) {
  // Locked buttons need the orbs, so there a win and a perfect run are the same.
  const win = await attempt(level, Boolean(level.keyOrbs));
  const perfect = await attempt(level, true);
  const cheat = await page.evaluate(([a, id]) => (window.__planner.load(a, id), window.__planner.cheat()), [level.areaId, level.id]);
  const problems = [];
  if (!win?.ok) problems.push("cannot be won");
  else if (win.drawn > level.maxDraw) problems.push(`win needs ${win.drawn}`);
  if (!perfect?.ok) problems.push(`3 orbs not reached (${perfect?.orbs ?? "no route"})`);
  else if (perfect.drawn > level.maxDraw) problems.push(`3 orbs need ${perfect.drawn}`);
  if (cheat.pressed) problems.push("a stray tile can press the button");
  if (problems.length) failed++;
  console.log(
    level.id.padEnd(20),
    String(win?.ok ? win.drawn : "-").padStart(4),
    String(perfect?.ok ? perfect.drawn : "-").padStart(5),
    String(level.maxDraw).padStart(7),
    `${String(win?.seconds ?? "-").padStart(5)}s `,
    problems.length ? problems.join("; ") : "ok",
  );
  if (verbose || (problems.length && args.length)) {
    for (const [name, run] of [["win", win], ["perfect", perfect]]) {
      if (run) console.log(`   ${name}: ${run.map}  orbs ${run.orbs} traps ${run.traps} early ${run.early} gaps [${run.gaps}]\n      ${JSON.stringify(run.strokes)}`);
    }
  }
}
await browser.close();
if (errors.length) {
  console.log("page errors:", errors.slice(0, 3));
  failed++;
}
console.log(failed ? `LEVELS_FAILED ${failed} of ${levels.length}` : `LEVELS_OK ${levels.length}`);
process.exit(failed ? 1 : 0);
