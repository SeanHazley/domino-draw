import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { levelsForArea, puzzleById } from "../src/puzzles.js";

const stockOf = (id) => puzzleById(id).maxDraw;

const outDir = process.argv[2] || resolve(tmpdir(), "domino-draw-orbs");
mkdirSync(outDir, { recursive: true });
const url = process.argv[3] || "http://127.0.0.1:5173/";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (err) => errors.push(String(err)));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});

await page.goto(url, { waitUntil: "networkidle", timeout: 30000 });
await page.waitForSelector("#title-screen");
await page.waitForTimeout(400);
await page.click("#btn-title-start");
await page.waitForSelector("#main-menu:not([hidden])");
await page.waitForSelector("#sublevel-select .sublevel-card");

const menu = await page.evaluate(() => ({
  sublevels: [...document.querySelectorAll("#sublevel-select .sublevel-card")].map((el) => el.dataset.id),
  hud: Boolean(document.getElementById("orb-pips")),
  stock: Boolean(document.getElementById("hud-stock")),
  complete: Boolean(document.getElementById("complete-banner")),
}));
assert(menu.sublevels.length === levelsForArea("garden").length, `sublevels ${menu.sublevels.length}`);
assert(menu.hud, "orb HUD missing");
assert(menu.stock, "stock HUD missing");
assert(menu.complete, "complete banner missing");

await page.click("#btn-play-level");
await page.waitForFunction(() => window.__dominoDraw && !window.__dominoDraw.paused, { timeout: 10000 });
await page.waitForTimeout(700);

const play = await page.evaluate(() => {
  const game = window.__dominoDraw;
  const orbs = game.worldBuild?.scoreOrbs || [];
  return {
    envId: game.envId,
    puzzleId: game.puzzleId,
    maxDraw: game.maxDraw,
    remaining: game.remaining(),
    fixtures: game.fixtures.length,
    fixtureFlag: game.fixtures[0]?.fixture === true,
    button: Boolean(game.worldBuild?.goalButton),
    buttonPressed: Boolean(game.worldBuild?.goalButton?.pressed),
    orbCount: orbs.length,
    collected: game.collectedCount(),
    score: game.currentScore(),
    pips: document.querySelectorAll("#orb-pips .orb-pip").length,
    got: document.querySelectorAll("#orb-pips .orb-pip.got").length,
    hudScore: document.getElementById("hud-score")?.textContent,
    hudStock: document.getElementById("hud-stock")?.textContent,
    zoom: game.controls.enableZoom,
    left: game.controls.mouseButtons.LEFT,
    mode: game.mode,
    celebration: Boolean(game.celebration),
  };
});
assert(play.envId === "garden", `env ${play.envId}`);
assert(play.puzzleId === "garden-cascade", `puzzle ${play.puzzleId}`);
assert(play.maxDraw === stockOf("garden-cascade"), `cascade stock ${play.maxDraw}`);
assert(play.remaining === stockOf("garden-cascade"), `remaining ${play.remaining}`);
assert(play.fixtures >= 4, `fixtures ${play.fixtures}`);
assert(play.fixtureFlag, "map tiles must be marked fixture");
assert(play.button, "goal button missing");
assert(play.buttonPressed === false, "button should start unpressed");
assert(play.orbCount === 3, `orbs in world ${play.orbCount}`);
assert(play.pips === 3, `pips ${play.pips}`);
assert(play.got === 0, `pips already filled ${play.got}`);
assert(play.score === 0, `score ${play.score}`);
assert(play.hudStock.includes(String(stockOf("garden-cascade"))), `stock HUD ${play.hudStock}`);
assert(play.zoom === true, "zoom should stay on in camera mode");
assert(play.celebration, "celebration fx missing");

await page.screenshot({ path: resolve(outDir, "cascade-play.png") });

await page.keyboard.press("Tab");
await page.waitForTimeout(100);
const pen = await page.evaluate(() => {
  const game = window.__dominoDraw;
  return {
    mode: game.mode,
    zoom: game.controls.enableZoom,
    left: game.controls.mouseButtons.LEFT,
    right: game.controls.mouseButtons.RIGHT,
    enabled: game.controls.enabled,
    bodyPen: document.body.classList.contains("mode-pen"),
  };
});
assert(pen.mode === "pen", `tab should switch to pen, got ${pen.mode}`);
assert(pen.zoom === true, "pen mode must keep zoom");
assert(pen.left === -1, `pen left button should be unbound, got ${pen.left}`);
assert(pen.enabled === true, "pen mode must keep orbit controls enabled for zoom/right-drag");

const stockGate = await page.evaluate(() => {
  const game = window.__dominoDraw;
  const line = [[-2, 9], [-2, 9.3]];
  const saved = game.maxDraw;
  game.maxDraw = 0;
  const refusedAtCap = game.drawLine(line) === null;
  const drawnAtCap = game.drawnCount();
  game.maxDraw = saved;
  const placed = game.drawLine(line) !== null;
  return { refusedAtCap, drawnAtCap, placed, drawn: game.drawnCount(), remaining: game.remaining() };
});
assert(stockGate.refusedAtCap && stockGate.drawnAtCap === 0, "zero stock must refuse a new line");
assert(stockGate.placed === true, "a line should be placed while stock remains");
assert(stockGate.drawn === 1, `drawn ${stockGate.drawn}`);

const standingOrb = await page.evaluate(() => {
  const game = window.__dominoDraw;
  const orb = game.worldBuild.scoreOrbs[0];
  const tile = game.fixtures[0];
  tile.body.position.set(orb.mesh.position.x, orb.mesh.position.y, orb.mesh.position.z);
  tile.mesh.position.copy(tile.body.position);
  const standing = game.isStanding(tile);
  const touched = game.orbTouched(orb);
  game.updateOrbs();
  return {
    standing,
    touched,
    collected: game.collectedCount(),
  };
});
assert(standingOrb.standing === true, "fixture used for the orb test should still be standing");
assert(standingOrb.touched === false, "orbTouched must ignore standing tiles");
assert(standingOrb.collected === 0, "standing tiles must not collect orbs");

const tipped = await page.evaluate(() => {
  const game = window.__dominoDraw;
  const orb = game.worldBuild.scoreOrbs[0];
  const tile = game.fixtures[0];
  tile.body.quaternion.set(0.70710678, 0, 0, 0.70710678);
  tile.body.position.set(orb.mesh.position.x, orb.mesh.position.y, orb.mesh.position.z);
  tile.mesh.position.copy(tile.body.position);
  tile.mesh.quaternion.copy(tile.body.quaternion);
  const standing = game.isStanding(tile);
  // A fallen tile only counts once the starter's wave has reached it.
  const touchedDead = game.orbTouched(orb);
  tile.live = true;
  const touched = game.orbTouched(orb);
  game.updateOrbs();
  return {
    standing,
    touchedDead,
    touched,
    collected: game.collectedCount(),
    score: game.currentScore(),
    got: document.querySelectorAll("#orb-pips .orb-pip.got").length,
    hudScore: document.getElementById("hud-score")?.textContent,
  };
});
assert(tipped.standing === false, "flopped tile should not count as standing");
assert(!tipped.touchedDead, "a tile outside the starter's wave must not collect");
assert(tipped.touched === true, "falling tile on an orb must collect");
assert(tipped.collected === 1, `expected 1 orb collected, got ${tipped.collected}`);
assert(tipped.score === 100, `expected 100 score, got ${tipped.score}`);
assert(tipped.got === 1, `expected 1 pip filled, got ${tipped.got}`);
assert(tipped.hudScore === "100", `HUD score ${tipped.hudScore}`);

await page.screenshot({ path: resolve(outDir, "orb-collected.png") });

const press = await page.evaluate(() => {
  const game = window.__dominoDraw;
  const btn = game.worldBuild.goalButton;
  btn.contact = true;
  game.updateButton();
  return {
    pressed: btn.pressed,
    solved: game.puzzleSolved,
    celebrate: game.celebration.active,
    score: game.currentScore(),
    banner: !document.getElementById("complete-banner").hidden,
  };
});
assert(press.pressed === true, "contacting the pad should press the button");
assert(press.solved === true, "button press should solve the puzzle");
assert(press.celebrate === true, "button slam should start fireworks");
assert(press.score === 500, `400 bonus + 100 orb, got ${press.score}`);
assert(press.banner === true, "complete banner should show");

await page.screenshot({ path: resolve(outDir, "button-press.png") });

await page.keyboard.press("Shift+R");
await page.waitForTimeout(400);
const restarted = await page.evaluate(() => {
  const game = window.__dominoDraw;
  return {
    collected: game.collectedCount(),
    score: game.currentScore(),
    orbs: game.worldBuild.scoreOrbs.length,
    visible: game.worldBuild.scoreOrbs.filter((o) => o.mesh.visible).length,
    fixtures: game.fixtures.length,
    remaining: game.remaining(),
    pressed: Boolean(game.worldBuild.goalButton?.pressed),
    solved: game.puzzleSolved,
  };
});
assert(restarted.collected === 0, "restart should reset orbs");
assert(restarted.orbs === 3, "restart still has 3 orbs");
assert(restarted.visible === 3, "restarted orbs should be visible");
assert(restarted.fixtures >= 4, "restart keeps map fixtures");
assert(restarted.remaining === stockOf("garden-cascade"), "restart restores draw stock");
assert(restarted.pressed === false, "restart lifts the button");
assert(restarted.solved === false, "restart clears solved");

await page.click("#btn-menu");
await page.waitForSelector("#main-menu:not([hidden])");
await page.click('.level-card[data-id="desert"]');
await page.click("#btn-play-level");
await page.waitForFunction(() => window.__dominoDraw && window.__dominoDraw.envId === "desert" && !window.__dominoDraw.paused);
await page.waitForTimeout(400);
const desert = await page.evaluate(() => {
  const game = window.__dominoDraw;
  return {
    envId: game.envId,
    puzzleId: game.puzzleId,
    maxDraw: game.maxDraw,
    fixtures: game.fixtures.length,
    button: Boolean(game.worldBuild?.goalButton),
    orbs: game.worldBuild.scoreOrbs.length,
    briefHidden: document.getElementById("puzzle-brief")?.hidden,
  };
});
assert(desert.envId === "desert", "desert world");
assert(desert.puzzleId === "desert-bridge", `desert puzzle ${desert.puzzleId}`);
assert(desert.maxDraw === stockOf("desert-bridge"), `desert stock ${desert.maxDraw}`);
assert(desert.fixtures >= 4, `desert fixtures ${desert.fixtures}`);
assert(desert.button, "desert button missing");
assert(desert.orbs === 3, `desert orbs ${desert.orbs}`);
assert(desert.briefHidden === false, "desert is a puzzle and should show the brief");
await page.screenshot({ path: resolve(outDir, "desert-sandbox.png") });

await page.click("#btn-menu");
await page.waitForSelector("#main-menu:not([hidden])");
await page.click('.level-card[data-id="garden"]');
await page.click('.sublevel-card[data-id="garden-detour"]');
await page.click("#btn-play-level");
await page.waitForFunction(() => window.__dominoDraw?.puzzleId === "garden-detour" && !window.__dominoDraw.paused);
await page.waitForTimeout(500);
const detour = await page.evaluate(() => {
  const game = window.__dominoDraw;
  return {
    orbs: game.worldBuild.scoreOrbs.length,
    maxDraw: game.maxDraw,
    fixtures: game.fixtures.length,
    forbidden: Boolean(game.level?.layout?.forbidden),
  };
});
assert(detour.orbs === 3, `detour orbs ${detour.orbs}`);
assert(detour.maxDraw === stockOf("garden-detour"), `detour stock ${detour.maxDraw}`);
assert(detour.fixtures >= 3, `detour fixtures ${detour.fixtures}`);
assert(detour.forbidden, "detour must keep the fountain ring");
await page.screenshot({ path: resolve(outDir, "garden-detour.png") });

await page.evaluate(() => {
  const game = window.__dominoDraw;
  game.puzzleSolved = true;
  game.saveBest();
  game.emit({ celebrate: true, result: { success: true, reason: "button-complete" } });
});
await page.waitForSelector("#complete-banner:not([hidden])");
const banner = await page.evaluate(() => ({
  hidden: document.getElementById("complete-banner").hidden,
  title: document.getElementById("complete-title")?.textContent,
  score: document.getElementById("complete-score")?.textContent,
}));
assert(banner.hidden === false, "complete banner should show");
assert(banner.title.includes("Fountain"), `banner title ${banner.title}`);
await page.screenshot({ path: resolve(outDir, "complete-banner.png") });
await page.click("#btn-complete-stay");
assert(await page.evaluate(() => document.getElementById("complete-banner").hidden) === true, "keep playing hides banner");

if (errors.length) throw new Error(`page errors: ${JSON.stringify(errors)}`);

console.log("VERIFY_OK");
console.log(JSON.stringify({ play, pen, stockGate, standingOrb, tipped, press, restarted, desert, detour, errors }, null, 2));
await browser.close();
