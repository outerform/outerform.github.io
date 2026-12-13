import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { optimizeSiteImage } from "./imageOpt";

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

const CONCURRENCY = 6;

export async function getFootprints(): Promise<{
  items: FootprintItem[];
  places: Record<string, FootprintPlaceMeta>;
  placeCount: number;
  regionCount: number;
}> {
  const repoRoot = process.cwd();
  const listPath = path.join(repoRoot, "_data", "footprints.yml");
  const placesPath = path.join(repoRoot, "_data", "footprint_places.yml");

  const rawList = fs.existsSync(listPath)
    ? ((yaml.load(fs.readFileSync(listPath, "utf-8")) as any[]) || [])
    : [];
  const places = fs.existsSync(placesPath)
    ? ((yaml.load(fs.readFileSync(placesPath, "utf-8")) as Record<string, FootprintPlaceMeta>) || {})
    : {};

  const validEntries = rawList.filter((entry) => entry && entry.image);
  const items: FootprintItem[] = new Array(validEntries.length);

  for (let start = 0; start < validEntries.length; start += CONCURRENCY) {
    const batch = validEntries.slice(start, start + CONCURRENCY);
    await Promise.all(
      batch.map(async (entry, offset) => {
        const idx = start + offset;
        const image = String(entry.image);
        const rawSrc = image.includes("://")
          ? image
          : image.includes("/")
            ? `/${image.replace(/^\/+/, "")}`
            : `/assets/img/footprints/${image}`;
        const place = String(entry.place || "").trim();
        const date = String(entry.date || "").trim();
        const caption = String(entry.caption || "").trim();
        const alt = String(entry.alt || caption || place || "Travel photo").trim();

        const opt = await optimizeSiteImage(rawSrc, "footprint");

        items[idx] = {
          image,
          src: opt?.fullSrc || rawSrc,
          thumbSrc: opt?.thumbSrc || rawSrc,
          fullSrc: opt?.fullSrc || rawSrc,
          width: opt?.width,
          height: opt?.height,
          placeholder: opt?.placeholder,
          place,
          date,
          caption,
          alt,
        };
      })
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
