import fs from "node:fs";
import path from "node:path";

export interface NewsItem {
  id: string;
  date: string;
  dateFormatted: string;
  html: string;
  plainText: string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return dateStr;
  return `${MONTHS[m - 1]} ${String(d).padStart(2, "0")}, ${y}`;
}

function inlineMarkdownToHtml(md: string): string {
  return md
    .trim()
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
}

function stripMarkdown(md: string): string {
  return md
    .trim()
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1");
}

export function getNews(): NewsItem[] {
  const newsDir = path.join(process.cwd(), "_news");
  if (!fs.existsSync(newsDir)) return [];

  const files = fs.readdirSync(newsDir).filter((f) => f.endsWith(".md"));
  const items: NewsItem[] = [];

  for (const file of files) {
    const raw = fs.readFileSync(path.join(newsDir, file), "utf-8");
    const fmMatch = raw.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);
    if (!fmMatch) continue;
    const fm = fmMatch[1];
    const body = fmMatch[2].trim();
    const dateMatch = fm.match(/^date:\s*([0-9-]+)/m);
    const date = dateMatch ? dateMatch[1].trim() : "1970-01-01";
    const numMatch = file.match(/(\d+)/);
    const seq = numMatch ? Number.parseInt(numMatch[1], 10) : 0;

    items.push({
      id: `${date}-${String(seq).padStart(4, "0")}`,
      date,
      dateFormatted: formatDate(date),
      html: inlineMarkdownToHtml(body),
      plainText: stripMarkdown(body),
    });
  }

  return items.sort((a, b) => b.id.localeCompare(a.id));
}
