import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";

export interface FootprintItem {
  image: string;
  src: string;
  thumbSrc: string;
  fullSrc: string;
  width?: number;
  height?: number;
  placeholder?: string;
  place: string;
  date: string;
  caption: string;
  alt: string;
}

export interface FootprintPlaceMeta {
  lat: number;
  lng: number;
  region?: string;
}

interface OptCacheMeta {
  key: string;
  thumbFile: string;
  fullFile: string;
  width: number;
  height: number;
  placeholder: string;
}

const PIPELINE_VERSION = "v2-680-1600";
const RASTER_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif", ".tif", ".tiff"]);
const CONCURRENCY = 6;

function resolveLocalFile(repoRoot: string, image: string): string | null {
  if (!image || image.includes("://")) return null;
  const rel = image.includes("/") ? image.replace(/^\/+/, "") : path.join("assets/img/footprints", image);
  const fullPath = path.resolve(repoRoot, rel);
  if (!fullPath.startsWith(repoRoot) || !fs.existsSync(fullPath)) return null;
  const ext = path.extname(fullPath).toLowerCase();
  if (!RASTER_EXTS.has(ext)) return null;
  return fullPath;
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

async function optimizePhoto(
  sharpModule: any,
  cacheDir: string,
  filePath: string
): Promise<OptCacheMeta | null> {
  try {
    const stat = fs.statSync(filePath);
    const stem = path
      .basename(filePath, path.extname(filePath))
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .slice(0, 64);
    const key = crypto
      .createHash("sha1")
      .update(`${PIPELINE_VERSION}:${path.basename(filePath)}:${stat.size}:${Math.floor(stat.mtimeMs)}`)
      .digest("hex")
      .slice(0, 10);

    const metaPath = path.join(cacheDir, `${stem}.json`);
    const thumbFile = `${stem}-${key}-thumb.webp`;
    const fullFile = `${stem}-${key}-full.webp`;
    const thumbPath = path.join(cacheDir, thumbFile);
    const fullPath = path.join(cacheDir, fullFile);

    if (fs.existsSync(metaPath) && fs.existsSync(thumbPath) && fs.existsSync(fullPath)) {
      try {
        const cached = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as OptCacheMeta;
        if (cached && cached.key === key && cached.width > 0 && cached.height > 0) {
          return cached;
        }
      } catch {
        // Regenerate corrupted cache metadata
      }
    }

    const base = sharpModule(filePath).rotate();

    const [thumbInfo, _fullInfo, avgBuf] = await Promise.all([
      base
        .clone()
        .resize({ width: 680, height: 1020, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 76, effort: 5, smartSubsample: true })
        .toFile(thumbPath),
      base
        .clone()
        .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82, effort: 5 })
        .toFile(fullPath),
      base
        .clone()
        .resize(1, 1, { fit: "cover" })
        .removeAlpha()
        .raw()
        .toBuffer(),
    ]);

    const placeholder =
      avgBuf && avgBuf.length >= 3 ? rgbToHex(avgBuf[0], avgBuf[1], avgBuf[2]) : "#e8e3db";

    const result: OptCacheMeta = {
      key,
      thumbFile,
      fullFile,
      width: thumbInfo.width,
      height: thumbInfo.height,
      placeholder,
    };

    fs.writeFileSync(metaPath, JSON.stringify(result));
    return result;
  } catch (err) {
    console.warn(`[footprints] Failed to optimize ${path.basename(filePath)}:`, err);
    return null;
  }
}

export async function getFootprints(): Promise<{
  items: FootprintItem[];
  places: Record<string, FootprintPlaceMeta>;
  placeCount: number;
  regionCount: number;
}> {
  const repoRoot = process.cwd();
  const listPath = path.join(repoRoot, "_data", "footprints.yml");
  const placesPath = path.join(repoRoot, "_data", "footprint_places.yml");
  const cacheDir = path.join(repoRoot, ".astro", "footprints-opt");

  const rawList = fs.existsSync(listPath)
    ? ((yaml.load(fs.readFileSync(listPath, "utf-8")) as any[]) || [])
    : [];
  const places = fs.existsSync(placesPath)
    ? ((yaml.load(fs.readFileSync(placesPath, "utf-8")) as Record<string, FootprintPlaceMeta>) || {})
    : {};

  let sharpModule: any = null;
  try {
    const mod = await import("sharp");
    sharpModule = mod.default || mod;
  } catch {
    sharpModule = null;
  }

  if (sharpModule) {
    fs.mkdirSync(cacheDir, { recursive: true });
  }

  const validEntries = rawList.filter((entry) => entry && entry.image);
  const items: FootprintItem[] = new Array(validEntries.length);
  const optimizedOriginals: string[] = [];
  const activeOutputs: string[] = [];

  for (let start = 0; start < validEntries.length; start += CONCURRENCY) {
    const batch = validEntries.slice(start, start + CONCURRENCY);
    await Promise.all(
      batch.map(async (entry, offset) => {
        const idx = start + offset;
        const image = String(entry.image);
        const src = image.includes("://")
          ? image
          : image.includes("/")
            ? `/${image.replace(/^\/+/, "")}`
            : `/assets/img/footprints/${image}`;
        const place = String(entry.place || "").trim();
        const date = String(entry.date || "").trim();
        const caption = String(entry.caption || "").trim();
        const alt = String(entry.alt || caption || place || "Travel photo").trim();

        let thumbSrc = src;
        let fullSrc = src;
        let width: number | undefined;
        let height: number | undefined;
        let placeholder: string | undefined;

        if (sharpModule) {
          const localFile = resolveLocalFile(repoRoot, image);
          if (localFile) {
            const opt = await optimizePhoto(sharpModule, cacheDir, localFile);
            if (opt) {
              thumbSrc = `/assets/img/footprints/_opt/${opt.thumbFile}`;
              fullSrc = `/assets/img/footprints/_opt/${opt.fullFile}`;
              width = opt.width;
              height = opt.height;
              placeholder = opt.placeholder;
              optimizedOriginals.push(path.relative(repoRoot, localFile));
              activeOutputs.push(opt.thumbFile, opt.fullFile);
            }
          }
        }

        items[idx] = {
          image,
          src: fullSrc,
          thumbSrc,
          fullSrc,
          width,
          height,
          placeholder,
          place,
          date,
          caption,
          alt,
        };
      })
    );
  }

  if (sharpModule) {
    const manifestPath = path.join(cacheDir, "_manifest.json");
    fs.writeFileSync(
      manifestPath,
      JSON.stringify(
        {
          optimizedOriginals: Array.from(new Set(optimizedOriginals)),
          activeOutputs: Array.from(new Set(activeOutputs)),
        },
        null,
        2
      )
    );
  }

  const uniquePlaces = new Set(items.map((i) => i.place).filter(Boolean));
  const uniqueRegions = new Set(
    Array.from(uniquePlaces)
      .map((p) => places[p]?.region)
      .filter(Boolean)
  );

  return {
    items,
    places,
    placeCount: uniquePlaces.size,
    regionCount: uniqueRegions.size,
  };
}
