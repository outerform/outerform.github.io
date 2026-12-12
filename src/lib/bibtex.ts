import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";

export interface Author {
  raw: string;
  first: string;
  last: string;
  display: string;
  sup?: string;
  isSelf: boolean;
}

export type PaperTopic = "xai" | "multimodal" | "control";

export interface Paper {
  key: string;
  entryType: string;
  title: string;
  authors: Author[];
  isFirstAuthor: boolean;
  year: number;
  abbr: string;
  venueFull: string;
  venueUrl?: string;
  isPreprint: boolean;
  selected: boolean;
  award?: string;
  awardName?: string;
  annotation?: string;
  doi?: string;
  arxiv?: string;
  pdf?: string;
  video?: string;
  website?: string;
  code?: string;
  preview?: string;
  abstract?: string;
  bibtex: string;
  topic: PaperTopic;
  topicLabel: string;
  highlightMetric?: string;
  spotlightStats?: { value: string; label: string }[];
}

interface PaperEnrichment {
  topic: PaperTopic;
  topicLabel: string;
  highlightMetric?: string;
  spotlightStats?: { value: string; label: string }[];
}

const PAPER_ENRICHMENTS: Record<string, PaperEnrichment> = {
  liu2026budget: {
    topic: "xai",
    topicLabel: "XAI & Interpretability",
    highlightMetric: ">90% fidelity at 9.5% oracle cost",
    spotlightStats: [
      { value: "Oral (4.12%)", label: "ACL 2026 Main" },
      { value: ">90%", label: "Explanation Fidelity" },
      { value: "9.5%", label: "Oracle Query Cost" },
    ],
  },
  liu2026atlas: {
    topic: "multimodal",
    topicLabel: "Multimodal & Video",
    highlightMetric: "+65.31% over layout MLLMs · 7B & 80B",
    spotlightStats: [
      { value: "NeurIPS '26", label: "Unified MLLM" },
      { value: "+65.31%", label: "vs. Layout MLLMs" },
      { value: "7B / 80B", label: "Instantiated Scales" },
    ],
  },
  liu2026focuslime: {
    topic: "xai",
    topicLabel: "XAI & Interpretability",
    highlightMetric: "Surgical long-context LLM attribution",
  },
  liu2025rex: {
    topic: "xai",
    topicLabel: "XAI & Interpretability",
    highlightMetric: "Temporal XAI · Anchors / LIME / SHAP",
  },
  li2026loris: {
    topic: "control",
    topicLabel: "Verification & Control",
    highlightMetric: "93.1% success on 460 C programs",
  },
  yu2026accelerating: {
    topic: "xai",
    topicLabel: "XAI & Interpretability",
    highlightMetric: "8.74× speedup · 87% fewer samples",
  },
  huang2026msbench: {
    topic: "multimodal",
    topicLabel: "Multimodal & Video",
    highlightMetric: "300 scripts · 11 metrics · 0.87 Spearman",
  },
  yu2026str: {
    topic: "control",
    topicLabel: "Verification & Control",
    highlightMetric: "Safer activation steering via transcoders",
  },
  yu2026wasd: {
    topic: "control",
    topicLabel: "Verification & Control",
    highlightMetric: "Sufficient neuron predicates for LLM control",
  },
  liu2024conlux: {
    topic: "xai",
    topicLabel: "XAI & Interpretability",
    highlightMetric: "Unified concept attributions & counterfactuals",
  },
};

const FILTERED_BIB_FIELDS = new Set([
  "abbr",
  "abstract",
  "additional_info",
  "altmetric",
  "annotation",
  "award",
  "award_name",
  "bibtex_show",
  "blog",
  "code",
  "google_scholar_id",
  "html",
  "inspirehep_id",
  "pdf",
  "poster",
  "preview",
  "selected",
  "slides",
  "supp",
  "video",
  "website",
]);

function parseAuthors(rawAuthor: string): Author[] {
  return rawAuthor
    .split(/\s+and\s+/i)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((raw) => {
      let first = "";
      let last = "";
      if (raw.includes(",")) {
        const [l, f] = raw.split(",").map((s) => s.trim());
        last = l;
        first = f || "";
      } else {
        const tokens = raw.split(/\s+/);
        last = tokens.pop() || "";
        first = tokens.join(" ");
      }
      const supMatch = last.match(/([*∗†‡§¶‖&^]+)$/);
      const sup = supMatch ? supMatch[1] : undefined;
      const cleanLast = last.replace(/[*∗†‡§¶‖&^]+$/g, "");
      const isSelf = cleanLast === "Liu" && (first === "Junhao" || first === "J.");
      const display = first ? `${first} ${cleanLast}` : cleanLast;
      return { raw, first, last: cleanLast, display, sup, isSelf };
    });
}

function buildCleanBibtex(entryType: string, key: string, fields: Record<string, string>): string {
  const lines: string[] = [`@${entryType}{${key},`];
  for (const [k, v] of Object.entries(fields)) {
    if (FILTERED_BIB_FIELDS.has(k) || !v) continue;
    const cleanVal = k === "author" ? v.replace(/[*∗†‡§¶‖&^]+/g, "") : v;
    lines.push(`  ${k}={${cleanVal}},`);
  }
  lines.push("}");
  return lines.join("\n");
}

function parseBibFile(content: string): Array<{ entryType: string; key: string; fields: Record<string, string> }> {
  const entries: Array<{ entryType: string; key: string; fields: Record<string, string> }> = [];
  const headerRe = /@(\w+)\s*\{\s*([^,\s]+)\s*,/g;
  let match: RegExpExecArray | null;

  while ((match = headerRe.exec(content)) !== null) {
    const entryType = match[1].toLowerCase();
    const key = match[2].trim();
    let idx = headerRe.lastIndex;
    let depth = 1;
    const bodyStart = idx;
    while (idx < content.length && depth > 0) {
      const ch = content[idx];
      if (ch === "{") depth++;
      else if (ch === "}") depth--;
      idx++;
    }
    const body = content.slice(bodyStart, idx - 1);
    headerRe.lastIndex = idx;

    const fields: Record<string, string> = {};
    let pos = 0;
    while (pos < body.length) {
      while (pos < body.length && /[\s,]/.test(body[pos])) pos++;
      if (pos >= body.length) break;

      const nameStart = pos;
      while (pos < body.length && /[A-Za-z0-9_-]/.test(body[pos])) pos++;
      const fieldName = body.slice(nameStart, pos).toLowerCase();
      if (!fieldName) break;

      while (pos < body.length && /\s/.test(body[pos])) pos++;
      if (body[pos] !== "=") break;
      pos++;
      while (pos < body.length && /\s/.test(body[pos])) pos++;

      let val = "";
      if (body[pos] === "{") {
        pos++;
        let d = 1;
        const vStart = pos;
        while (pos < body.length && d > 0) {
          if (body[pos] === "{") d++;
          else if (body[pos] === "}") d--;
          pos++;
        }
        val = body.slice(vStart, pos - 1).trim();
      } else if (body[pos] === '"') {
        pos++;
        const vStart = pos;
        while (pos < body.length && body[pos] !== '"') pos++;
        val = body.slice(vStart, pos).trim();
        pos++;
      } else {
        const vStart = pos;
        while (pos < body.length && body[pos] !== "," && body[pos] !== "\n") pos++;
        val = body.slice(vStart, pos).trim();
      }
      fields[fieldName] = val.replace(/\s+/g, " ");
    }

    entries.push({ entryType, key, fields });
  }

  return entries;
}

let cachedPapers: Paper[] | null = null;

export function getPapers(): Paper[] {
  if (cachedPapers) return cachedPapers;

  const repoRoot = process.cwd();
  const bibPath = path.join(repoRoot, "_bibliography", "papers.bib");
  const venuesPath = path.join(repoRoot, "_data", "venues.yml");

  const bibRaw = fs.readFileSync(bibPath, "utf-8");
  const venuesRaw = fs.existsSync(venuesPath)
    ? (yaml.load(fs.readFileSync(venuesPath, "utf-8")) as Record<string, { url?: string; color?: string }>) || {}
    : {};

  const parsed = parseBibFile(bibRaw);

  const papers: Paper[] = parsed.map(({ entryType, key, fields }) => {
    const authors = parseAuthors(fields.author || "");
    const firstAuthor = authors[0];
    const isFirstAuthor = Boolean(firstAuthor?.isSelf);
    const abbr = fields.abbr || "";
    const isPreprint = abbr.toLowerCase() === "preprint";
    const year = Number.parseInt(fields.year || "0", 10) || 0;

    let venueFull = "";
    if (entryType === "article" && fields.journal) {
      venueFull = `${fields.journal}, ${year}`;
    } else if (fields.booktitle) {
      const volNum =
        fields.volume && fields.number ? `, Vol. ${fields.volume}, No. ${fields.number}` : "";
      venueFull = `In ${fields.booktitle}${volNum}, ${year}`;
    } else if (fields.arxiv) {
      venueFull = `arXiv:${fields.arxiv}, ${year}`;
    } else {
      venueFull = String(year);
    }

    const pdf = fields.pdf
      ? fields.pdf.includes("://")
        ? fields.pdf
        : `/assets/pdf/${fields.pdf.replace(/^\/+/, "")}`
      : undefined;

    const preview = fields.preview
      ? fields.preview.includes("://")
        ? fields.preview
        : `/assets/img/publication_preview/${fields.preview.replace(/^\/+/, "")}`
      : undefined;

    const enrich = PAPER_ENRICHMENTS[key] || {
      topic: "xai" as PaperTopic,
      topicLabel: "Research",
    };

    return {
      key,
      entryType,
      title: fields.title || key,
      authors,
      isFirstAuthor,
      year,
      abbr,
      venueFull,
      venueUrl: venuesRaw[abbr]?.url,
      isPreprint,
      selected: fields.selected === "true",
      award: fields.award,
      awardName: fields.award_name,
      annotation: fields.annotation,
      doi: fields.doi,
      arxiv: fields.arxiv,
      pdf,
      video: fields.video,
      website: fields.website,
      code: fields.code,
      preview,
      abstract: fields.abstract,
      bibtex: buildCleanBibtex(entryType, key, fields),
      topic: enrich.topic,
      topicLabel: enrich.topicLabel,
      highlightMetric: enrich.highlightMetric,
      spotlightStats: enrich.spotlightStats,
    };
  });

  // Sort: newest year first, first-author before non-first-author within each year
  const sortGroup = (list: Paper[]) =>
    list.sort((a, b) => {
      if (b.year !== a.year) return b.year - a.year;
      if (a.isFirstAuthor !== b.isFirstAuthor) return a.isFirstAuthor ? -1 : 1;
      return 0;
    });

  const published = sortGroup(papers.filter((p) => !p.isPreprint));
  const preprints = sortGroup(papers.filter((p) => p.isPreprint));

  cachedPapers = [...published, ...preprints];
  return cachedPapers;
}

export function getPublishedPapers(): Paper[] {
  return getPapers().filter((p) => !p.isPreprint);
}

export function getPreprintPapers(): Paper[] {
  return getPapers().filter((p) => p.isPreprint);
}

export function getSelectedPapers(): Paper[] {
  const order = ["liu2026budget", "liu2026atlas", "liu2025rex", "yu2026accelerating"];
  const selected = getPapers().filter((p) => p.selected);
  return selected.sort((a, b) => {
    const ia = order.indexOf(a.key);
    const ib = order.indexOf(b.key);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
}
