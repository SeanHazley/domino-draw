import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const GAME_FILE = fileURLToPath(new URL("./Domino Draw.html", import.meta.url));

/**
 * `npm run build` folds the script and styles into one HTML file that runs
 * from a double-click, with nothing to install, serve or download.
 */
function singleFile() {
  return {
    name: "single-file",
    enforce: "post",
    apply: "build",
    async generateBundle(_, bundle) {
      const files = Object.values(bundle);
      const page = files.find((f) => f.fileName.endsWith(".html"));
      const js = files.filter((f) => f.type === "chunk");
      const css = files.filter((f) => f.fileName.endsWith(".css"));
      if (!page || js.length !== 1 || css.length !== 1 || files.length !== 3) {
        this.error(`Expected one page, script and stylesheet, got: ${files.map((f) => f.fileName).join(", ")}`);
      }
      // Let the title screen appear before the game starts loading behind it.
      const code = `requestAnimationFrame(() => setTimeout(() => {\n${js[0].code}\n}));`;
      const script = code.replaceAll("</script", "<\\/script");
      const style = String(css[0].source).replaceAll("</style", "<\\/style");
      // Browsers refuse module scripts from file://, so it must also be valid
      // as a classic script. This throws if it is not.
      new Function(script);

      const html = String(page.source)
        .replace(/\s*<script type="module"[^>]*><\/script>/, "")
        .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${style}</style>`)
        .replace("</body>", () => `  <script>${script}</script>\n  </body>`);
      const shell = html.replace(script, "").replace(style, "");
      if (/<script[^>]+src=|type="module"|rel="stylesheet"|https?:\/\/(?!www\.w3\.org)/.test(shell)) {
        this.error("The game file still depends on something outside itself.");
      }
      await writeFile(GAME_FILE, html, "utf8");
      this.info(`wrote Domino Draw.html (${Math.round(html.length / 1024)} KB)`);
    },
  };
}

export default defineConfig({
  root: "src",
  base: "./",
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  build: {
    write: false,
    modulePreload: false,
    chunkSizeWarningLimit: 1200,
  },
  plugins: [singleFile()],
});
