import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type ImagePreset = "footprint" | "paper" | "portrait";

export interface OptimizedImage {
  thumbSrc: string;
  fullSrc: string;
  width: number;
  height: number;
  placeholder?: string;
}

interface PresetConfig {
  version: string;
  thumb: { width: number; height: number; quality: number; effort: number; smartSubsample?: boolean };
  full?: { width: number; height: number; quality: number; effort: number };
  withPlaceholder: boolean;
}

interface DiskCacheMeta {
  key: string;
  thumbFile: string;
  fullFile: string;
  width: number;
  height: number;
  placeholder?: string;
}

const PRESETS: Record<ImagePreset, PresetConfig> = {
  footprint: {
    version: "fp-v2-680-1600",
    thumb: { width: 680, height: 1020, quality: 76, effort: 5, smartSubsample: true },
    full: { width: 1600, height: 1600, quality: 82, effort: 5 },
    withPlaceholder: true,
  },
  paper: {
    version: "paper-v1-640-1800",
    thumb: { width: 640, height: 480, quality: 82, effort: 5 },
    full: { width: 1800, height: 1400, quality: 86, effort: 5 },
    withPlaceholder: false,
  },
  portrait: {
    version: "portrait-v1-600",
    thumb: { width: 600, height: 750, quality: 84, effort: 5 },
    withPlaceholder: true,
  },
};

const RASTER_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif", ".tif", ".tiff"]);

let sharpPromise: Promise<any> | null = null;
const inFlightCache = new Map<string, Promise<OptimizedImage | null>>();
const registeredOriginals = new Set<string>();
const registeredOutputs = new Set<string>();

function loadSharp(): Promise<any> {
  if (!sharpPromise) {
    sharpPromise = import("sharp")
      .then((mod) => mod.default || mod)
      .catch(() => null);
  }
  return sharpPromise;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

function resolveLocalRaster(repoRoot: string, inputPath: string): string | null {
  if (!inputPath || inputPath.includes("://")) return null;
  const rel = inputPath.replace(/^\/+/, "");
  const fullPath = path.resolve(repoRoot, rel);
  if (!fullPath.startsWith(repoRoot) || !fs.existsSync(fullPath)) return null;
  const ext = path.extname(fullPath).toLowerCase();
  if (!RASTER_EXTS.has(ext)) return null;
  return fullPath;
}

function flushManifest(cacheDir: string): void {
  const manifestPath = path.join(cacheDir, "_manifest.json");
  fs.writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        optimizedOriginals: Array.from(registeredOriginals),
        activeOutputs: Array.from(registeredOutputs),
      },
      null,
      2
    )
  );
}

export async function optimizeSiteImage(
  webPathOrRel: string,
  preset: ImagePreset
): Promise<OptimizedImage | null> {
  const repoRoot = process.cwd();
  const localFile = resolveLocalRaster(repoRoot, webPathOrRel);
  if (!localFile) return null;

  const cacheKey = `${preset}:${localFile}`;
  const existing = inFlightCache.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<OptimizedImage | null> => {
    const sharp = await loadSharp();
    if (!sharp) return null;

    const cfg = PRESETS[preset];
    const cacheDir = path.join(repoRoot, ".astro", "img-opt");
    fs.mkdirSync(cacheDir, { recursive: true });

    try {
      const stat = fs.statSync(localFile);
      const relPath = path.relative(repoRoot, localFile);
      const stem = path
        .basename(localFile, path.extname(localFile))
        .replace(/[^a-zA-Z0-9_-]+/g, "-")
        .slice(0, 64);
      const key = crypto
        .createHash("sha1")
        .update(`${cfg.version}:${relPath}:${stat.size}:${Math.floor(stat.mtimeMs)}`)
        .digest("hex")
        .slice(0, 10);

      const metaPath = path.join(cacheDir, `${preset}-${stem}.json`);
      const thumbFile = `${preset}-${stem}-${key}-thumb.webp`;
      const fullFile = cfg.full ? `${preset}-${stem}-${key}-full.webp` : thumbFile;
      const thumbPath = path.join(cacheDir, thumbFile);
      const fullPath = path.join(cacheDir, fullFile);

      let meta: DiskCacheMeta | null = null;
      if (fs.existsSync(metaPath) && fs.existsSync(thumbPath) && fs.existsSync(fullPath)) {
        try {
          const cached = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as DiskCacheMeta;
          if (cached && cached.key === key && cached.width > 0 && cached.height > 0) {
            meta = cached;
          }
        } catch {
          meta = null;
        }
      }

      if (!meta) {
        const base = sharp(localFile).rotate();

        const thumbJob = base
          .clone()
          .resize({
            width: cfg.thumb.width,
            height: cfg.thumb.height,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({
            quality: cfg.thumb.quality,
            effort: cfg.thumb.effort,
            smartSubsample: cfg.thumb.smartSubsample,
          })
          .toFile(thumbPath);

        const fullJob = cfg.full
          ? base
              .clone()
              .resize({
                width: cfg.full.width,
                height: cfg.full.height,
                fit: "inside",
                withoutEnlargement: true,
              })
              .webp({
                quality: cfg.full.quality,
                effort: cfg.full.effort,
              })
              .toFile(fullPath)
          : Promise.resolve(null);

        const colorJob = cfg.withPlaceholder
          ? base.clone().resize(1, 1, { fit: "cover" }).removeAlpha().raw().toBuffer()
          : Promise.resolve(null);

        const [thumbInfo, _fullInfo, avgBuf] = await Promise.all([thumbJob, fullJob, colorJob]);

        const placeholder =
          cfg.withPlaceholder && avgBuf && avgBuf.length >= 3
            ? rgbToHex(avgBuf[0], avgBuf[1], avgBuf[2])
            : undefined;

        meta = {
          key,
          thumbFile,
          fullFile,
          width: thumbInfo.width,
          height: thumbInfo.height,
          placeholder,
        };
        fs.writeFileSync(metaPath, JSON.stringify(meta));
      }

      registeredOriginals.add(relPath);
      registeredOutputs.add(meta.thumbFile);
      registeredOutputs.add(meta.fullFile);
      flushManifest(cacheDir);

      return {
        thumbSrc: `/assets/img/_opt/${meta.thumbFile}`,
        fullSrc: `/assets/img/_opt/${meta.fullFile}`,
        width: meta.width,
        height: meta.height,
        placeholder: meta.placeholder,
      };
    } catch (err) {
      console.warn(`[imageOpt] Failed to optimize ${webPathOrRel}:`, err);
      return null;
    }
  })();

  inFlightCache.set(cacheKey, task);
  return task;
}
