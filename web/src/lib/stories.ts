import type { TopPlayer } from "./data";

// The data stories: short reads built from Mercato's history, each with a post-ready image.

export type Story = { slug: string; title: string; dek: string; kicker: string };

export const STORIES: Story[] = [
  {
    slug: "most-valuable",
    kicker: "Every summer since 2017",
    title: "The most valuable footballers, summer by summer",
    dek: "Mercato re-run as of 1 July each year, with only what was known then. Who sat at the top, who stayed there, and how far the ceiling rose.",
  },
  {
    slug: "who-overpays",
    kicker: "Fees against value",
    title: "Which clubs overpay?",
    dek: "Every fee paid for a top-five-league regular, next to what he was worth going in, and what he was worth a year later. Some clubs pay over the odds year after year. Some almost never do.",
  },
];

export const story = (slug: string) => STORIES.find((s) => s.slug === slug)!;

export const pct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.round(Math.abs(x) * 100)}%`;

/** Each player's seasons in the top ten, his best rank and his peak value. */
export function stayers(top: TopPlayer[]) {
  const by = new Map<number, { p: TopPlayer; years: number[]; best: number; peak: number }>();
  for (const p of top) {
    const e = by.get(p.tmId) ?? { p, years: [], best: 99, peak: 0 };
    e.years.push(p.year);
    e.best = Math.min(e.best, p.rank);
    if (p.value > e.peak) { e.peak = p.value; e.p = p; }
    by.set(p.tmId, e);
  }
  return [...by.values()].sort((a, b) => b.years.length - a.years.length || a.best - b.best || b.peak - a.peak);
}

