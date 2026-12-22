/**
 * Plays with a real mouse and keyboard: drawing, snapping, pulling back to
 * erase, straight lines, joining, tipping and winning a level by hand.
 *
 *   npm run dev            (in another terminal)
 *   npm run test:drawing
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const url = process.env.DOMINO_URL || "http://127.0.0.1:5173/";
const outDir = process.argv[2] || resolve(tmpdir(), "domino-draw-drawing");
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
const errors = [];
page.on("pageerror", (err) => errors.push(String(err)));

const failures = [];
function check(name, ok, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail === "" ? "" : `  (${typeof detail === "string" ? detail : JSON.stringify(detail)})`}`);
  if (!ok) failures.push(name);
}

/** Load a level and look at it from above so the mouse can be aimed. */
async function load(area, id, [x, y, z], height = 13) {
  await page.evaluate(
    ([a, i, cx, cy, cz, h]) => {
      const g = window.__dominoDraw;
      g.loadEnvironment(a, i);
      g.controls.target.set(cx, cy, cz);
      g.camera.position.set(cx + 0.5, cy + h, cz + h * 0.55);
      g.controls.update();
    },
    [area, id, x, y, z, height],
  );
  await page.waitForTimeout(500);
}

/** Ground position [x, z] to a pixel on screen. */
const pixel = ([x, z]) =>
  page.evaluate(
    ([px, pz]) => {
      const g = window.__dominoDraw;
      const at = g.surfaceBelow({ x: px, y: 20, z: pz }).point.clone();
      g.camera.updateMatrixWorld();
      at.project(g.camera);
      const r = g.canvas.getBoundingClientRect();
      return [r.left + ((at.x + 1) / 2) * r.width, r.top + ((1 - at.y) / 2) * r.height];
    },
    [x, z],
  );

/** Drag through ground points with the unsteadiness of a real hand. */
async function drag(points, { wobble = 0, release = true, steps = 14 } = {}) {
  const pixels = [];
  for (const p of points) pixels.push(await pixel(p));
  await page.mouse.move(...pixels[0]);
  await page.mouse.down();
  let n = 0;
  for (let i = 1; i < pixels.length; i++) {
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const off = Math.sin(++n * 1.7) * wobble * (k === steps ? 0 : 1);
      await page.mouse.move(
        pixels[i - 1][0] + (pixels[i][0] - pixels[i - 1][0]) * t + off,
        pixels[i - 1][1] + (pixels[i][1] - pixels[i - 1][1]) * t - off,
      );
    }
  }
  if (release) await page.mouse.up();
}

const state = () =>
  page.evaluate(() => {
    const g = window.__dominoDraw;
    const info = (s) => ({
      tiles: s.tiles.map((t) => [+t.startPos.x.toFixed(3), +t.startPos.z.toFixed(3)]),
      anchored: Boolean(s.anchor),
      joined: Boolean(s.joined),
      gap: g.hasGap(s),
    });
    return {
      mode: g.mode,
      current: g.current && info(g.current),
      strokes: g.strokes.map(info),
      drawn: g.drawnCount(),
      down: g.allTiles().filter((t) => !g.isStanding(t)).length,
      solved: g.puzzleSolved,
      fast: Boolean(g.fastForward),
      toast: document.getElementById("toast").hidden ? "" : document.getElementById("toast").textContent,
      banner: !document.getElementById("complete-banner").hidden,
    };
  });

/** Longest and shortest step between neighbouring tiles. */
const stepRange = (tiles) => {
  const steps = tiles.slice(1).map((t, i) => Math.hypot(t[0] - tiles[i][0], t[1] - tiles[i][1]));
  return [Math.min(...steps), Math.max(...steps)].map((v) => +v.toFixed(3));
};

await page.goto(url, { waitUntil: "networkidle" });
await page.click("#btn-title-start");
await page.click("#btn-play-level");
await page.waitForFunction(() => window.__dominoDraw && !window.__dominoDraw.paused);

// 1. Win the first level with a shaky, hand-drawn line and the Space key.
await load("garden", "garden-cascade", [2.4, 0.9, 7]);
await page.keyboard.press("2");
const last = await page.evaluate(() => {
  const t = window.__dominoDraw.fixtures.at(-1).startPos;
  return [t.x, t.z];
});
await drag([last, [3.5, 6], [3.4, 9.5], [2.4, 11], [1.2, 11.8]], { wobble: 5 });
let s = await state();
check("a line started on a tile attaches to it", s.strokes[0]?.anchored);
check("a shaky line has no gaps", s.strokes[0]?.gap === null, s.strokes[0]?.gap ?? "none");
check("a shaky line keeps even spacing", stepRange(s.strokes[0].tiles)[1] < 0.58 && stepRange(s.strokes[0].tiles)[0] > 0.4, stepRange(s.strokes[0].tiles));
await page.screenshot({ path: resolve(outDir, "1-drawn.png") });
await page.keyboard.press("Space");
await page.waitForTimeout(900);
await page.screenshot({ path: resolve(outDir, "2-running.png") });
await page.waitForFunction(() => window.__dominoDraw.puzzleSolved, null, { timeout: 60000 }).catch(() => {});
s = await state();
check("Space tips the starter and the hand-drawn line wins", s.solved && s.banner, { down: s.down, drawn: s.drawn });
await page.screenshot({ path: resolve(outDir, "3-won.png") });

// 2. Pull the pen back to erase.
await load("garden", "garden-cascade", [-2, 0.4, 9]);
await page.keyboard.press("2");
await drag([[-6, 9], [-1, 9]], { release: false });
const before = (await state()).current.tiles.length;
await page.evaluate(() => (window.__marks = 0));
const back = [await pixel([-1, 9]), await pixel([-3.2, 9])];
for (let k = 1; k <= 24; k++) await page.mouse.move(back[0][0] + ((back[1][0] - back[0][0]) * k) / 24, back[0][1] + ((back[1][1] - back[0][1]) * k) / 24);
const after = (await state()).current.tiles.length;
await page.mouse.up();
check("pulling back erases tiles", before >= 9 && after <= before - 3, `${before} -> ${after}`);

// 3. Pick a finished line back up from its last tile.
s = await state();
const end = s.strokes[0].tiles.at(-1);
await drag([end, [end[0] + 0.3, 10.2], [end[0] + 0.4, 11.8]]);
s = await state();
check("dragging from the last tile carries the same line on", s.strokes.length === 1 && s.strokes[0].tiles.length > after, s.strokes.map((l) => l.tiles.length));

// 4. Fork from the middle of a line.
const middle = s.strokes[0].tiles[3];
await drag([middle, [middle[0] + 0.8, 7.6], [middle[0] + 1.6, 6.8]]);
s = await state();
check("starting on a middle tile makes a fork", s.strokes.length === 2 && s.strokes[1].anchored && s.strokes[1].gap === null, s.strokes.slice(1));
await page.screenshot({ path: resolve(outDir, "4-fork.png") });

// 5. Shift keeps the line straight however the hand moves.
await load("garden", "garden-cascade", [-2, 0.4, 9]);
await page.keyboard.press("2");
await page.keyboard.down("Shift");
await drag([[-5.4, 8.6], [-3.6, 9.0], [-1.0, 11]], { wobble: 6 });
await page.keyboard.up("Shift");
s = await state();
{
  const t = s.strokes[0].tiles;
  const [a, b] = [t[0], t.at(-1)];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const off = Math.max(...t.map((p) => Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len));
  check("Shift draws a straight line", t.length > 6 && off < 0.02, `off by ${off.toFixed(3)} over ${t.length} tiles`);
}

// 5b. Pressing on a hedge does not swallow the line.
await load("garden", "garden-cascade", [-2, 0.4, 9]);
await page.keyboard.press("2");
await drag([[-6, 7], [-5, 9.4], [-2, 9.8]]);
s = await state();
check("a drag that begins on a hedge still draws", s.strokes[0]?.tiles.length > 4, s.strokes[0]?.tiles.length ?? 0);

// 6. A line that stops just short of another tile joins it.
await load("garden", "garden-cascade", [-5, 0.4, 9.6]);
await page.keyboard.press("2");
await drag([[-2, 11.4], [-2, 8]]);
const target = (await state()).strokes[0].tiles[0];
await drag([[-6, target[1]], [target[0] - 0.75, target[1]]]);
s = await state();
check("a line let go near a tile joins up to it", s.strokes[1]?.joined && s.strokes[1].gap === null, s.strokes[1]);

// 6b. So does a line let go right on top of a tile further away.
await drag([[-6, 10.9], [-3.4, 10.4], [target[0], 10.4]]);
s = await state();
check("a line let go on a tile joins that tile", s.strokes[2]?.joined && s.strokes[2].gap === null, s.strokes[2]);

// 7. A line over a ledge warns straight away.
await load("garden", "garden-cascade", [-3, 1, 5]);
await page.keyboard.press("2");
await drag([[-3, 3], [-3, 7]]);
s = await state();
check("a line over a ledge warns you", s.strokes[0]?.gap === "ledge" && s.toast.length > 0, s.toast);

// 8. Clicking a tile in Hand mode pushes it over, but a stray wave cannot win.
await load("garden", "garden-cascade", [1.2, 0.4, 11], 9);
await page.keyboard.press("2");
await drag([[-1.4, 11.8], [1.0, 11.8]]);
await page.keyboard.press("1");
// The camera sees the far face of the end tile, so the push runs back up the line.
const first = (await state()).strokes[0].tiles.at(-1);
const spot = await page.evaluate(([x, z]) => {
  const g = window.__dominoDraw;
  const tile = g.allTiles().find((t) => Math.abs(t.startPos.x - x) < 0.01 && Math.abs(t.startPos.z - z) < 0.01);
  const p = tile.mesh.position.clone().project(g.camera);
  const r = g.canvas.getBoundingClientRect();
  return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height];
}, first);
await page.mouse.click(...spot);
await page.waitForFunction(() => window.__dominoDraw.run, null, { timeout: 5000 }).catch(() => {});
await page.waitForFunction(() => !window.__dominoDraw.run, null, { timeout: 60000 }).catch(() => {});
s = await state();
check("clicking the end tile sends the whole line over", s.down === s.drawn && s.drawn > 2, { down: s.down, drawn: s.drawn, lean: await page.evaluate(() => window.__dominoDraw.strokes[0].tiles.map((t) => +t.body.quaternion.vmult(t.body.position.clone().set(0, 1, 0)).y.toFixed(2))) });
check("a wave that did not come from the starter cannot win", !s.solved);

// 9. Holding Space hurries the run; letting go stops that.
await load("garden", "garden-cascade", [2.4, 0.9, 7]);
await page.keyboard.down("Space");
await page.keyboard.down("Space");
const held = (await state()).fast;
await page.keyboard.up("Space");
const released = (await state()).fast;
check("holding Space speeds the run up", held && !released, { held, released });

// 10. R stands everything back up and keeps the drawing.
await page.keyboard.press("r");
await page.waitForTimeout(400);
s = await state();
check("R stands every tile back up", s.down === 0, `${s.down} down`);

check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));
await browser.close();
console.log(failures.length ? `DRAWING_FAILED ${failures.length}` : "DRAWING_OK");
process.exit(failures.length ? 1 : 0);
