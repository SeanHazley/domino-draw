import { readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distRoot = resolve(projectRoot, "dist");
const sourcePath = resolve(distRoot, "index.html");
const outputPath = resolve(projectRoot, "Domino Draw.html");

let html = await readFile(sourcePath, "utf8");

const scriptMatch = html.match(
  /<script type="module"(?: crossorigin)? src="([^"]+)"><\/script>/,
);
const styleMatch = html.match(
  /<link rel="stylesheet"(?: crossorigin)? href="([^"]+)">/,
);

if (!scriptMatch || !styleMatch) {
  throw new Error("Could not find Vite's generated script and stylesheet tags.");
}

const assetPath = (href) => resolve(distRoot, href.replace(/^\.\//, ""));
const javascript = (await readFile(assetPath(scriptMatch[1]), "utf8")).replaceAll(
  "</script",
  "<\\/script",
);
const css = (await readFile(assetPath(styleMatch[1]), "utf8")).replaceAll(
  "</style",
  "<\\/style",
);

// Vite emits a self-contained bundle for this app. Confirm it is valid as a
// classic script so file:// does not need the browser's module loader at all.
new Function(javascript);

html = html
  // The standalone build should have no network dependency. System fonts are
  // already present as fallbacks in the stylesheet.
  .replace(/\s*<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com" \/>/, "")
  .replace(/\s*<link rel="preconnect" href="https:\/\/fonts\.gstatic\.com" crossorigin \/>/, "")
  .replace(/\s*<link\s+href="https:\/\/fonts\.googleapis\.com\/css2[^>]+rel="stylesheet"\s*\/>/, "")
  .replace(scriptMatch[0], "")
  .replace(styleMatch[0], () => `<style>${css}</style>`)
  .replace(
    "<head>",
    '<head>\n    <script>window.__DOMINO_STANDALONE__ = true;</script>',
  )
  // A classic inline script at the end of body is the most permissive option
  // for a page launched directly from disk.
  .replace("</body>", () => `    <script>${javascript}</script>\n  </body>`);

await writeFile(outputPath, html, "utf8");
// dist/ is only a stepping stone: everything is now inside the one HTML file.
if (!process.argv.includes("--keep-dist")) await rm(distRoot, { recursive: true, force: true });
console.log(`Standalone game written to ${outputPath}`);
