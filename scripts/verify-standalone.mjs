import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const html = await readFile(resolve(projectRoot, "Domino Draw.html"), "utf8");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

assert(html.includes('<canvas id="view"></canvas>'), "Game canvas is missing.");
assert(html.includes("<style>"), "CSS was not embedded.");
assert(html.includes("window.__DOMINO_STANDALONE__ = true"), "Standalone marker is missing.");
assert(!/<script[^>]+src=/i.test(html), "An external script remains.");
assert(!/<script[^>]+type=["']module["']/i.test(html), "A module script remains.");
assert(!/<link[^>]+rel=["']stylesheet["']/i.test(html), "An external stylesheet remains.");
assert(!/fonts\.(?:googleapis|gstatic)\.com/i.test(html), "A Google Fonts request remains.");
assert(!/["']\.\/assets\//i.test(html), "A generated asset reference remains.");

const scripts = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)];
assert(scripts.length >= 3, "Expected the marker, file guard, and game bundle.");
for (const [, attributes, source] of scripts) {
  assert(!/\bsrc\s*=/.test(attributes), "Script source was not embedded.");
  new Function(source);
}

const markerAt = html.indexOf("window.__DOMINO_STANDALONE__ = true");
const guardAt = html.indexOf('location.protocol === "file:"');
assert(markerAt !== -1 && markerAt < guardAt, "Standalone marker must run before the file guard.");

console.log("Standalone HTML is self-contained and its scripts parse successfully.");
