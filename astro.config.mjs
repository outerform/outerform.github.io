import { defineConfig } from "astro/config";
import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = process.cwd();
const FOOTPRINTS_OPT_DIR = path.join(REPO_ROOT, ".astro", "footprints-opt");

const MIME_TYPES = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".json": "application/json; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function copyRecursive(src, dest, filterFn) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (entry === ".DS_Store" || entry === ".gitkeep") continue;
      const srcPath = path.join(src, entry);
      const destPath = path.join(dest, entry);
      if (filterFn && !filterFn(srcPath)) continue;
      copyRecursive(srcPath, destPath, filterFn);
    }
  } else {
    if (filterFn && !filterFn(src)) return;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

/**
 * Serves existing ./assets directly during `astro dev` (so bin/footprints_admin edits
 * show up live with zero duplication) and copies runtime assets into ./dist on build.
 * Also serves and emits cached WebP derivatives from .astro/footprints-opt/.
 */
function legacyAssetsIntegration() {
  return {
    name: "outerform-runtime-assets",
    hooks: {
      "astro:config:setup": ({ updateConfig }) => {
        updateConfig({
          vite: {
            plugins: [
              {
                name: "serve-runtime-assets",
                configureServer(server) {
                  server.middlewares.use((req, res, next) => {
                    const urlPath = decodeURIComponent((req.url || "").split("?")[0]);

                    // Serve build-cached WebP thumbnails/HD photos in dev mode
                    if (urlPath.startsWith("/assets/img/footprints/_opt/")) {
                      const optName = path.basename(urlPath);
                      const optPath = path.resolve(FOOTPRINTS_OPT_DIR, optName);
                      if (
                        optPath.startsWith(FOOTPRINTS_OPT_DIR) &&
                        fs.existsSync(optPath) &&
                        !fs.statSync(optPath).isDirectory()
                      ) {
                        const ext = path.extname(optPath).toLowerCase();
                        res.setHeader("Content-Type", MIME_TYPES[ext] || "image/webp");
                        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
                        fs.createReadStream(optPath).pipe(res);
                        return;
                      }
                    }

                    if (!urlPath.startsWith("/assets/") && urlPath !== "/robots.txt") {
                      return next();
                    }
                    const filePath = path.resolve(REPO_ROOT, "." + urlPath);
                    if (
                      !filePath.startsWith(REPO_ROOT) ||
                      !fs.existsSync(filePath) ||
                      fs.statSync(filePath).isDirectory()
                    ) {
                      return next();
                    }
                    const ext = path.extname(filePath).toLowerCase();
                    res.setHeader("Content-Type", MIME_TYPES[ext] || "application/octet-stream");
                    fs.createReadStream(filePath).pipe(res);
                  });
                },
              },
            ],
          },
        });
      },
      "astro:build:done": ({ dir }) => {
        const outDir = dir.pathname;

        // Read footprints optimization manifest (skip redundant heavy originals in dist/)
        const optimizedOriginals = new Set();
        let activeOutputs = [];
        const manifestPath = path.join(FOOTPRINTS_OPT_DIR, "_manifest.json");
        if (fs.existsSync(manifestPath)) {
          try {
            const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
            for (const rel of manifest.optimizedOriginals || []) {
              optimizedOriginals.add(path.resolve(REPO_ROOT, rel));
            }
            activeOutputs = manifest.activeOutputs || [];
          } catch {
            // Fall back to copying originals if manifest is unreadable
          }
        }

        // Copy runtime asset trees (explicitly excluding private CVs, LaTeX files, and superseded footprint originals)
        const isSafeAsset = (p) => {
          if (path.basename(p).includes("_private")) return false;
          if (optimizedOriginals.has(path.resolve(p))) return false;
          return true;
        };

        copyRecursive(path.join(REPO_ROOT, "assets/img"), path.join(outDir, "assets/img"), isSafeAsset);
        copyRecursive(path.join(REPO_ROOT, "assets/pdf"), path.join(outDir, "assets/pdf"), isSafeAsset);
        copyRecursive(path.join(REPO_ROOT, "assets/video"), path.join(outDir, "assets/video"), isSafeAsset);

        // Emit active optimized WebP derivatives for Footprints
        if (activeOutputs.length > 0) {
          const optOutDir = path.join(outDir, "assets/img/footprints/_opt");
          fs.mkdirSync(optOutDir, { recursive: true });
          for (const filename of activeOutputs) {
            const src = path.join(FOOTPRINTS_OPT_DIR, filename);
            if (fs.existsSync(src)) {
              fs.copyFileSync(src, path.join(optOutDir, filename));
            }
          }
        }

        const singleFiles = [
          ["assets/json/world-110m.json", "assets/json/world-110m.json"],
          ["assets/js/footprints-atlas.js", "assets/js/footprints-atlas.js"],
          ["robots.txt", "robots.txt"],
        ];
        for (const [srcRel, destRel] of singleFiles) {
          const src = path.join(REPO_ROOT, srcRel);
          if (fs.existsSync(src)) {
            const dest = path.join(outDir, destRel);
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            fs.copyFileSync(src, dest);
          }
        }
        // GitHub Pages static marker
        fs.writeFileSync(path.join(outDir, ".nojekyll"), "");
      },
    },
  };
}

export default defineConfig({
  site: "https://outerform.site",
  output: "static",
  trailingSlash: "always",
  integrations: [legacyAssetsIntegration()],
  build: {
    assets: "_astro",
  },
});
