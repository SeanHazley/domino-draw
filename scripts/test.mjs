/**
 * Tests the finished "Domino Draw.html", exactly as a player opens it.
 *
 *   npm test                          everything, side by side
 *   npm test -- levels desert-twin    one suite; levels can be picked by name
 *   npm test -- levels --verbose      also print the routes
 */
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { testDrawing } from "./test-drawing.mjs";
import { testGame } from "./test-game.mjs";
import { testLevels } from "./test-levels.mjs";
import { testPuzzles } from "./test-puzzles.mjs";

const SUITES = { puzzles: testPuzzles, game: testGame, drawing: testDrawing, levels: testLevels };

const args = process.argv.slice(2);
const verbose = args.includes("--verbose");
const words = args.filter((a) => !a.startsWith("--"));
const chosen = words.length ? words.filter((w) => SUITES[w]) : Object.keys(SUITES);
const filters = words.filter((w) => !SUITES[w]);
if (!chosen.length) throw new Error(`Pick from: ${Object.keys(SUITES).join(", ")}`);

const gameUrl = pathToFileURL(resolve("Domino Draw.html")).href;
const shots = resolve(tmpdir(), "domino-draw-shots");
mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });

async function run(name) {
  const lines = [];
  let failed = 0;
  const started = Date.now();
  const check = (what, ok, detail = "") => {
    const extra = detail === "" ? "" : `  (${typeof detail === "string" ? detail : JSON.stringify(detail)})`;
    lines.push(`${ok ? "ok  " : "FAIL"} ${what}${extra}`);
    if (!ok) failed++;
  };
  /** A fresh visitor: own storage, with any error or web request a failure. */
  const open = async (viewport) => {
    const page = await (await browser.newContext({ viewport })).newPage();
    page.on("pageerror", (err) => check(`page error: ${err}`, false));
    page.on("console", (msg) => msg.type() === "error" && check(`console error: ${msg.text()}`, false));
    page.on("request", (req) => /^https?:/.test(req.url()) && check(`the game asked the web for ${req.url()}`, false));
    await page.goto(gameUrl);
    await page.waitForFunction(() => window.__dominoDraw?.ready);
    return page;
  };
  const shot = (page, file) => page.screenshot({ path: resolve(shots, `${file.replace(/\.png$/, "")}.png`) });
  try {
    await SUITES[name]({ open, check, shot, filters, verbose, log: (line) => lines.push(line) });
  } catch (err) {
    check(`stopped early: ${err.message}`, false);
  }
  console.log(`\n== ${name} (${((Date.now() - started) / 1000).toFixed(1)}s)\n${lines.join("\n")}`);
  return failed;
}

const failures = (await Promise.all(chosen.map(run))).reduce((a, b) => a + b, 0);
await browser.close();
console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
