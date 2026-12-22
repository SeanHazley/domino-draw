import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { levelsForArea } from "../src/puzzles.js";

const outDir = process.argv[2] || resolve(tmpdir(), "domino-draw-launch");
mkdirSync(outDir, { recursive: true });
const url = process.argv[3] || "http://127.0.0.1:5173/";
const logs = [];

function record(line) {
  logs.push(line);
  console.log(line);
}

async function openOnce(browser, label) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.goto(url, { waitUntil: "networkidle", timeout: 30000 });
  await page.waitForSelector("#title-screen");
  await page.waitForTimeout(900);

  const canvasInfo = await page.evaluate(() => {
    const canvas = document.getElementById("view");
    if (!canvas) return { ok: false, reason: "missing-canvas" };
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!ctx) return { ok: false, reason: "no-gl", w, h, clientW: canvas.clientWidth, clientH: canvas.clientHeight };
    const pixels = new Uint8Array(w * h * 4);
    ctx.readPixels(0, 0, w, h, ctx.RGBA, ctx.UNSIGNED_BYTE, pixels);
    let filled = 0;
    let nonempty = 0;
    for (let i = 0; i < pixels.length; i += 16) {
      const r = pixels[i];
      const g = pixels[i + 1];
      const b = pixels[i + 2];
      const a = pixels[i + 3];
      filled += 1;
      if (a > 8 && (r > 12 || g > 12 || b > 12)) nonempty += 1;
    }
    return {
      ok: true,
      w,
      h,
      clientW: canvas.clientWidth,
      clientH: canvas.clientHeight,
      samples: filled,
      nonempty,
      fillRatio: filled ? nonempty / filled : 0,
    };
  });

  await page.click("#btn-title-start");
  await page.waitForSelector("#main-menu:not([hidden])");
  await page.waitForSelector("#sublevel-select .sublevel-card");
  const sublevels = await page.evaluate(() => {
    const wrap = document.getElementById("garden-puzzles");
    const cards = [...document.querySelectorAll("#sublevel-select .sublevel-card")];
    return {
      hidden: wrap?.hidden === true,
      ids: cards.map((el) => el.dataset.id),
      names: cards.map((el) => el.querySelector("b")?.textContent || ""),
    };
  });
  await page.screenshot({ path: resolve(outDir, `${label}.png`) });
  await page.close();
  return { errors, canvasInfo, sublevels };
}

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});

try {
  const first = await openOnce(browser, "visit-1");
  const second = await openOnce(browser, "visit-2");
  for (const [name, visit] of [
    ["visit-1", first],
    ["visit-2", second],
  ]) {
    record(`${name} errors=${JSON.stringify(visit.errors)}`);
    record(`${name} canvas=${JSON.stringify(visit.canvasInfo)}`);
    record(`${name} sublevels=${JSON.stringify(visit.sublevels)}`);
    if (visit.errors.length) throw new Error(`${name} had page errors`);
    if (!visit.canvasInfo.ok) throw new Error(`${name} canvas not readable: ${visit.canvasInfo.reason}`);
    if (visit.canvasInfo.w < 100 || visit.canvasInfo.h < 100) throw new Error(`${name} canvas too small`);
    if (Math.abs(visit.canvasInfo.clientW - 1440) > 2 || Math.abs(visit.canvasInfo.clientH - 900) > 2) {
      throw new Error(`${name} canvas client size mismatch`);
    }
    if (visit.canvasInfo.fillRatio < 0.2) throw new Error(`${name} canvas mostly empty (${visit.canvasInfo.fillRatio})`);
    const expected = levelsForArea("garden").length;
    if (visit.sublevels.ids.length !== expected) throw new Error(`${name} expected ${expected} sublevels, got ${visit.sublevels.ids.length}`);
    if (visit.sublevels.hidden) throw new Error(`${name} garden sublevel list was hidden`);
  }
  record("LAUNCH_OK");
  writeFileSync(resolve(outDir, "launch.log"), logs.join("\n") + "\n");
} finally {
  await browser.close();
}
