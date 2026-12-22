import "./style.css";
import { Game } from "./game.js";
import { ENVIRONMENTS } from "./environments.js";
import { bestScoreKey, ORB_COUNT, levelsForArea, allLevels, puzzleById } from "./puzzles.js";
import { COLOR_OPTIONS } from "./domino.js";

const canvas = document.getElementById("view");
const titleScreen = document.getElementById("title-screen");
const titleStartLabel = document.getElementById("title-start-label");
const titleLevelsBtn = document.getElementById("btn-title-levels");
const mainMenu = document.getElementById("main-menu");
const levelSelect = document.getElementById("level-select");
const playLevelBtn = document.getElementById("btn-play-level");
const areaPuzzlesIntro = document.getElementById("area-puzzles-intro");
const sublevelSelect = document.getElementById("sublevel-select");
const puzzleBrief = document.getElementById("puzzle-brief");
const puzzleObjective = document.getElementById("puzzle-objective");
const puzzleTag = document.getElementById("puzzle-tag");
const menuBtn = document.getElementById("btn-menu");
const pauseMenu = document.getElementById("pause-menu");
const resumeBtn = document.getElementById("btn-resume");
const pauseMainMenuBtn = document.getElementById("btn-main-menu");
const pauseRestartBtn = document.getElementById("btn-pause-restart");
const swatches = document.getElementById("color-swatches");
const hint = document.getElementById("mode-hint");
const toast = document.getElementById("toast");
const cameraBtn = document.getElementById("mode-camera");
const penBtn = document.getElementById("mode-pen");
const completeBanner = document.getElementById("complete-banner");
const completeTitle = document.getElementById("complete-title");
const completeScore = document.getElementById("complete-score");
const completeOrbs = document.getElementById("complete-orbs");
const hudScore = document.getElementById("hud-score");
const statScore = document.getElementById("stat-score");
const statBest = document.getElementById("stat-best");
const orbPips = [...document.querySelectorAll("#orb-pips .orb-pip")];

const HINTS = {
  camera: "Space tips the gold starter. Click any tile to push it. Drag to orbit, right-drag pans, scroll zooms.",
  pen: "Drag from a tile to continue or fork its line. Pull back to erase. Hold Shift for a straight line. Right-drag orbits.",
};

function showToast(text) {
  toast.hidden = false;
  toast.textContent = text;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    toast.hidden = true;
  }, 1600 + Math.max(0, text.length - 40) * 28);
}

const PUZZLE_TOAST = {
  "button-complete": "Button slammed. Puzzle complete.",
  "button-miss": "The wave stopped at the red ring. Press R to stand everything back up.",
  "over-budget": "That run used more tiles than the level allows.",
  "forbidden-touched": "A tile sat in the fountain ring.",
  "trap-touched": "A tile landed on a red trap pad. Press R to reset the run.",
  "wrong-order": "Wrong order. The pads must go down 1, 2, 3. Press R to reset the run.",
  "out-of-sync": "Too far apart. Both pads must go down almost together. Press R to reset.",
  "too-many-lines": "Too many lines for this puzzle. Undo and draw it in fewer strokes.",
};

function readBest(envId, puzzleId) {
  try {
    return Number(localStorage.getItem(bestScoreKey(envId, puzzleId))) || 0;
  } catch {
    return 0;
  }
}

/** The level you were last on, so opening the game carries on from there. */
const LAST_LEVEL_KEY = "domino-draw-last";

function readLastLevel() {
  try {
    return puzzleById(localStorage.getItem(LAST_LEVEL_KEY));
  } catch {
    return null;
  }
}

function saveLastLevel(id) {
  try {
    localStorage.setItem(LAST_LEVEL_KEY, id);
  } catch {
    // Private windows can refuse storage; the game just starts at level one.
  }
}

function setOrbPips(count, root = orbPips) {
  const n = Math.max(0, Math.min(ORB_COUNT, count || 0));
  for (const pip of root) {
    pip.classList.toggle("got", Number(pip.dataset.index) < n);
  }
}

function hideComplete() {
  completeBanner.hidden = true;
}

function showComplete(stats) {
  const puzzle = stats.puzzle;
  completeTitle.textContent = puzzle?.name || "Nice run";
  completeScore.textContent = `${stats.score} points · ${stats.collected}/${ORB_COUNT} orbs`;
  completeOrbs.innerHTML = "";
  for (let i = 0; i < ORB_COUNT; i++) {
    const pip = document.createElement("span");
    pip.className = `orb-pip${i < stats.collected ? " got" : ""}`;
    pip.dataset.index = String(i);
    completeOrbs.appendChild(pip);
  }
  const nextBtn = document.getElementById("btn-complete-next");
  nextBtn.hidden = !puzzle;
  if (puzzle) nextBtn.textContent = `Next: ${nextLevelAfter(puzzle.id).name}`;
  completeBanner.hidden = false;
}

const hudStock = document.getElementById("hud-stock");
const stockFill = document.getElementById("stock-fill");
const stockTrack = stockFill?.parentElement;

const lastLevel = readLastLevel();
const firstLevel = lastLevel || allLevels()[0];

const game = new Game(canvas, (stats) => {
  const remaining = stats.remaining ?? 0;
  const maxDraw = stats.maxDraw ?? 0;
  document.getElementById("stat-tiles").textContent = maxDraw ? `${remaining} / ${maxDraw}` : String(stats.tiles);
  document.getElementById("stat-lines").textContent =
    stats.maxStrokes != null ? `${stats.lines} / ${stats.maxStrokes}` : String(stats.lines);
  if (hudStock) hudStock.textContent = maxDraw ? `${remaining} / ${maxDraw}` : String(stats.tiles);
  if (stockFill && maxDraw) {
    const pct = Math.max(0, Math.min(1, remaining / maxDraw));
    stockFill.style.width = `${pct * 100}%`;
    stockTrack?.classList.toggle("empty", remaining <= 0);
  }
  const collected = stats.collected || 0;
  const score = stats.score || 0;
  const best = stats.best || 0;
  statScore.textContent = String(score);
  hudScore.textContent = String(score);
  statBest.textContent = String(best);
  setOrbPips(collected);
  if (stats.puzzle) {
    puzzleBrief.hidden = false;
    puzzleTag.textContent = stats.puzzle.name;
    puzzleObjective.textContent = stats.puzzle.objective;
  } else {
    puzzleBrief.hidden = true;
    puzzleTag.textContent = "Draw a path. Tip a falling tile onto the button.";
  }
  if (stats.toastStock) showToast("Out of tiles. Pull a line back to free some up, or press Space to tip.");
  if (stats.toastGap === "gap") showToast("That line has a gap where something was in the way. The wave will stop there.");
  if (stats.toastGap === "ledge") showToast("The wave can't jump that ledge. Use a ramp.");
  if (stats.locked) showToast("Locked. The wave still has to hit every orb.");
  if (stats.deadWave) showToast("Only the wave from the gold starter tile counts.");
  if (stats.toastLines) {
    showToast(stats.toastLines === 1 ? "This puzzle is one stroke only. Undo to redraw it." : `Only ${stats.toastLines} lines allowed here. Undo to redraw.`);
  }
  if (stats.buttonsLeft) showToast(`Button down! ${stats.buttonsLeft} more to go.`);
  if (stats.switchReleased) showToast("Switch thrown! The marble is rolling.");
  if (stats.orb) {
    showToast(collected >= ORB_COUNT ? "All three orbs — extra score locked in." : `Orb ${collected}/${ORB_COUNT}  +100`);
    if (!completeBanner.hidden) {
      completeScore.textContent = `${score} points · ${collected}/${ORB_COUNT} orbs`;
      setOrbPips(collected, [...completeOrbs.querySelectorAll(".orb-pip")]);
    }
  }
  if (stats.celebrate) {
    showComplete(stats);
  } else if (stats.toast && stats.result) {
    showToast(PUZZLE_TOAST[stats.result.reason] || "Not yet.");
  }
}, firstLevel);

game.setMode("camera");
game.setPaused(true);
window.__dominoDraw = game;

let selectedEnvId = firstLevel.areaId;
// Remember the chosen puzzle per area so switching areas keeps your place.
const selectedPuzzleByArea = { [firstLevel.areaId]: firstLevel.id };
let selectedPuzzleId = firstLevel.id;
let titleOpen = true;
let menuOpen = false;
let pauseOpen = false;
let levelInProgress = false;

for (const env of ENVIRONMENTS) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "level-card";
  btn.dataset.id = env.id;
  btn.setAttribute("role", "radio");
  btn.setAttribute("aria-checked", "false");
  btn.innerHTML = `
    <span class="level-art" aria-hidden="true" style="--level-sky:${env.swatch[2]};--level-ground:${env.swatch[0]};--level-accent:${env.swatch[1]}">
      <span class="level-sun"></span>
      <span class="level-hill hill-back"></span>
      <span class="level-hill hill-front"></span>
      <span class="level-domino d-one"></span>
      <span class="level-domino d-two"></span>
      <span class="level-domino d-three"></span>
    </span>
    <span class="level-info">
      <span class="level-number">Level ${String(ENVIRONMENTS.indexOf(env) + 1).padStart(2, "0")}</span>
      <b>${env.name}</b>
      <small>${env.tagline}</small>
      <small class="card-best"></small>
    </span>
    <span class="level-check" aria-hidden="true">✓</span>
  `;
  btn.addEventListener("click", () => selectLevel(env.id));
  btn.addEventListener("dblclick", () => startLevel());
  levelSelect.appendChild(btn);
}

function renderAreaPuzzles(areaId) {
  const env = ENVIRONMENTS.find((item) => item.id === areaId) || ENVIRONMENTS[0];
  const list = levelsForArea(env.id);
  areaPuzzlesIntro.textContent = `${list.length} puzzle${list.length === 1 ? "" : "s"} in ${env.name}.`;
  sublevelSelect.setAttribute("aria-label", `${env.name} puzzles`);
  sublevelSelect.innerHTML = "";
  list.forEach((puzzle, index) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sublevel-card";
    btn.dataset.id = puzzle.id;
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", "false");
    const rule = puzzle.rule ? `<em class="rule-tag">${puzzle.rule}</em>` : "";
    btn.innerHTML = `
      <span><b>${index + 1}. ${puzzle.name}${rule}</b><small>${puzzle.tagline}</small><small class="card-best"></small></span>
      <span class="level-check" aria-hidden="true">✓</span>
    `;
    btn.addEventListener("click", () => selectPuzzle(puzzle.id));
    btn.addEventListener("dblclick", () => startLevel());
    sublevelSelect.appendChild(btn);
  });
}

function refreshBests() {
  for (const card of levelSelect.children) {
    const el = card.querySelector(".card-best");
    if (!el) continue;
    const list = levelsForArea(card.dataset.id);
    const solved = list.filter((puzzle) => readBest(card.dataset.id, puzzle.id) >= 400).length;
    el.textContent = solved ? `${solved} / ${list.length} solved` : `${list.length} puzzle${list.length === 1 ? "" : "s"}`;
  }
  for (const card of sublevelSelect.children) {
    const el = card.querySelector(".card-best");
    if (!el) continue;
    const puzzle = levelsForArea(selectedEnvId).find((item) => item.id === card.dataset.id);
    const best = readBest(selectedEnvId, card.dataset.id);
    el.textContent = best ? `Best ${best}` : `${puzzle?.maxDraw ?? 0} tiles · 3 orbs`;
    card.classList.toggle("solved", best >= 400);
  }
}

function selectPuzzle(id) {
  const list = levelsForArea(selectedEnvId);
  const puzzle = list.find((item) => item.id === id) || list[0];
  if (!puzzle) return;
  selectedPuzzleId = puzzle.id;
  selectedPuzzleByArea[selectedEnvId] = puzzle.id;
  for (const card of sublevelSelect.children) {
    const selected = card.dataset.id === puzzle.id;
    card.classList.toggle("selected", selected);
    card.setAttribute("aria-checked", String(selected));
  }
  playLevelBtn.textContent = `Play ${puzzle.name}`;
}

function selectLevel(id) {
  const env = ENVIRONMENTS.find((item) => item.id === id) || ENVIRONMENTS[0];
  selectedEnvId = env.id;
  for (const card of levelSelect.children) {
    const selected = card.dataset.id === env.id;
    card.classList.toggle("selected", selected);
    card.setAttribute("aria-checked", String(selected));
  }
  renderAreaPuzzles(env.id);
  selectPuzzle(selectedPuzzleByArea[env.id]);
  refreshBests();
}

function startLevel() {
  game.clearOrbitKeys();
  hideComplete();
  // The level behind the title screen is already built and untouched.
  if (levelInProgress || game.puzzleId !== selectedPuzzleId) game.loadEnvironment(selectedEnvId, selectedPuzzleId);
  saveLastLevel(selectedPuzzleId);
  titleOpen = false;
  menuOpen = false;
  pauseOpen = false;
  titleScreen.hidden = true;
  mainMenu.hidden = true;
  pauseMenu.hidden = true;
  document.body.classList.remove("title-open", "menu-open", "pause-open");
  setMode("camera");
  levelInProgress = true;
  game.setPaused(false);
}

function closeMenuToGame() {
  if (!menuOpen || !levelInProgress) return;
  menuOpen = false;
  mainMenu.hidden = true;
  document.body.classList.remove("menu-open");
  game.setPaused(false);
}

function resetRun() {
  hideComplete();
  game.resetRun();
  showToast("Run reset. Your lines are standing again.");
}

function restartLevel() {
  hideComplete();
  pauseOpen = false;
  pauseMenu.hidden = true;
  document.body.classList.remove("pause-open");
  game.restart();
  game.setPaused(false);
  setMode("camera");
}

// Every puzzle in play order, area by area.
const LEVEL_ORDER = allLevels();

function nextLevelAfter(puzzleId) {
  const index = LEVEL_ORDER.findIndex((item) => item.id === puzzleId);
  return LEVEL_ORDER[(index + 1) % LEVEL_ORDER.length];
}

function nextPuzzle() {
  const next = nextLevelAfter(game.puzzleId || selectedPuzzleId);
  selectLevel(next.areaId);
  selectPuzzle(next.id);
  startLevel();
}

function showAreaSelect() {
  if (!titleOpen) return;
  titleOpen = false;
  menuOpen = true;
  titleScreen.hidden = true;
  mainMenu.hidden = false;
  document.body.classList.remove("title-open");
  document.body.classList.add("menu-open");
  refreshBests();
  playLevelBtn.focus({ preventScroll: true });
}

function openMenu() {
  titleOpen = false;
  menuOpen = true;
  pauseOpen = false;
  hideComplete();
  game.clearOrbitKeys();
  game.setPaused(true);
  selectLevel(game.envId);
  if (game.puzzleId) selectPuzzle(game.puzzleId);
  setMode("camera");
  titleScreen.hidden = true;
  pauseMenu.hidden = true;
  mainMenu.hidden = false;
  document.body.classList.remove("pause-open");
  document.body.classList.add("menu-open");
  refreshBests();
  playLevelBtn.focus({ preventScroll: true });
}

function openPause() {
  if (menuOpen || pauseOpen) return;
  pauseOpen = true;
  game.endStroke();
  game.setPaused(true);
  pauseMenu.hidden = false;
  document.body.classList.add("pause-open");
  resumeBtn.focus();
}

function resumeGame() {
  if (!pauseOpen) return;
  pauseOpen = false;
  pauseMenu.hidden = true;
  document.body.classList.remove("pause-open");
  game.setPaused(false);
}

selectLevel(selectedEnvId);
document.body.classList.add("title-open");
titleStartLabel.textContent = lastLevel ? `Continue: ${lastLevel.name}` : "Play";
titleScreen.addEventListener("click", startLevel);
titleLevelsBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  showAreaSelect();
});
playLevelBtn.addEventListener("click", startLevel);
menuBtn.addEventListener("click", openMenu);
resumeBtn.addEventListener("click", resumeGame);
pauseMainMenuBtn.addEventListener("click", openMenu);
pauseRestartBtn.addEventListener("click", restartLevel);
document.getElementById("btn-restart").addEventListener("click", restartLevel);
document.getElementById("btn-reset-run").addEventListener("click", resetRun);
document.getElementById("btn-complete-retry").addEventListener("click", restartLevel);
document.getElementById("btn-complete-stay").addEventListener("click", hideComplete);
document.getElementById("btn-complete-next").addEventListener("click", nextPuzzle);

for (const opt of COLOR_OPTIONS) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `swatch${opt.id === "ivory" ? " active" : ""}`;
  btn.title = opt.label;
  btn.style.background = opt.color;
  btn.addEventListener("click", () => {
    game.setColor(opt.id);
    for (const el of swatches.children) el.classList.toggle("active", el === btn);
  });
  swatches.appendChild(btn);
}

function setMode(mode) {
  game.setMode(mode);
  cameraBtn.classList.toggle("active", mode === "camera");
  penBtn.classList.toggle("active", mode === "pen");
  cameraBtn.setAttribute("aria-selected", String(mode === "camera"));
  penBtn.setAttribute("aria-selected", String(mode === "pen"));
  hint.textContent = HINTS[mode];
}

cameraBtn.addEventListener("click", () => setMode("camera"));
penBtn.addEventListener("click", () => setMode("pen"));

function tipStarter() {
  if (game.tipFirst() === "spent") showToast("The starter is already down. Press R to stand everything back up.");
}

document.getElementById("btn-tip").addEventListener("click", tipStarter);
document.getElementById("btn-undo").addEventListener("click", () => game.undo());
document.getElementById("btn-clear").addEventListener("click", () => {
  hideComplete();
  game.clear();
});

window.addEventListener("keydown", (e) => {
  if (e.target.matches("input, textarea")) return;
  if (titleOpen) {
    if ((e.key === "Enter" || e.key === " ") && !e.repeat && document.activeElement !== titleLevelsBtn) {
      e.preventDefault();
      startLevel();
    }
    return;
  }
  if (e.key === "Escape" && !e.repeat) {
    e.preventDefault();
    if (menuOpen) {
      closeMenuToGame();
      return;
    }
    if (!completeBanner.hidden) {
      hideComplete();
      return;
    }
    if (pauseOpen) resumeGame();
    else openPause();
    return;
  }
  if (menuOpen) return;
  if (pauseOpen) return;
  const moveKey = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (["w", "a", "s", "d", "q", "e", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(moveKey)) {
    e.preventDefault();
    game.setOrbitKey(moveKey, true);
  }
  if (e.key === "Tab") {
    e.preventDefault();
    setMode(game.mode === "pen" ? "camera" : "pen");
  }
  if (e.key === "1") setMode("camera");
  if (e.key === "2") setMode("pen");
  if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    game.frameLevel();
  }
  if ((e.key === "r" || e.key === "R") && !e.ctrlKey && !e.metaKey && !e.repeat) {
    e.preventDefault();
    if (e.shiftKey) restartLevel();
    else resetRun();
  }
  if (e.key === " ") {
    e.preventDefault();
    // Tap to tip; keep holding to hurry a long run along.
    if (e.repeat) game.fastForward = true;
    else tipStarter();
  }
  if ((e.key === "z" || e.key === "Z") && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    game.undo();
  } else if ((e.key === "z" || e.key === "Z") && !e.ctrlKey && !e.metaKey) {
    game.undo();
  }
});

window.addEventListener("keyup", (e) => {
  game.setOrbitKey(e.key, false);
  if (e.key === " ") game.fastForward = false;
});
window.addEventListener("blur", () => {
  game.clearOrbitKeys();
  game.fastForward = false;
});
