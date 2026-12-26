import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// Levels live in the repository-root levels/ folder so they stay data, not code.
// This plugin serves them during development and copies them into dist/levels/.
function levelFiles(): Plugin {
  const dir = resolve(__dirname, "levels");
  return {
    name: "level-files",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const match = req.url?.match(/\/levels\/([a-z0-9-]+\.json)$/);
        if (!match) return next();
        try {
          res.setHeader("Content-Type", "application/json");
          res.end(readFileSync(resolve(dir, match[1])));
        } catch {
          res.statusCode = 404;
          res.end();
        }
      });
    },
    generateBundle() {
      for (const file of readdirSync(dir).filter((name) => name.endsWith(".json"))) {
        this.emitFile({ type: "asset", fileName: `levels/${file}`, source: readFileSync(resolve(dir, file)) });
      }
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), levelFiles()],
  build: { outDir: "dist", assetsInlineLimit: 0 },
});
