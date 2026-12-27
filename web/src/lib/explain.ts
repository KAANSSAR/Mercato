// Words for explaining a value: the breakdown's steps, the numbers behind each rating part,
// and a short summary written from the same numbers (templates, not a language model, so it
// can only say what the model actually did).

import type { Breakdown } from "@/lib/data";
import { AXIS } from "@/lib/components";
import { LEAGUE } from "@/lib/format";

export const LINE_OF: Record<string, string> = {
  ST: "ATT", W: "ATT", AM: "MID", CM: "MID", DM: "MID", CB: "DEF", FB: "DEF", GK: "GK",
};
const LINE_NOUN: Record<string, string> = {
  ATT: "attacker", MID: "midfielder", DEF: "defender", GK: "goalkeeper",
};

export function startLabel(group: string | null, ageRef: number): string {
  return `A typical regular ${LINE_NOUN[LINE_OF[group ?? ""] ?? ""] ?? "player"}, aged ${ageRef}`;
}

export type Ctx = { age: number | null; league: string | null; club: string | null; group: string | null;
             contractUntil?: string | null };

/** Each step: its label, and a line on what it is for this player. */
export function stepText(key: string, c: Ctx): { label: string; about: string } {
  switch (key) {
    case "play":
      return { label: "How he plays", about: "His rating and how it's projected to move, valued as if he were 27" };
    case "age":
      return { label: "Age and seasons left",
               about: c.age != null ? `At ${c.age}: the seasons he has left, and how his level is likely to move over them`
                                    : "The seasons he has left, and how his level is likely to move over them" };
    case "league":
      return { label: "League", about: `What the market pays extra or less for players in ${c.league ? LEAGUE[c.league] ?? c.league : "his league"}` };
    case "club":
      return { label: "Club strength", about: `How strong ${c.club ?? "his club"} is: the market pays more for players at bigger clubs` };
    case "ucl":
      return { label: "Champions League", about: "How much Champions League football he has played over the last two seasons" };
    case "age_market":
      return { label: "The market and his age", about: "What buyers pay for his age beyond what's left of his career (resale, contract length)" };
    case "position":
      return { label: "The market and his position", about: "How the market prices his position within his line" };
    case "market_cap":
      return { label: "Limit on the market extras",
               about: "League, club, Champions League, age and position together can only move a value so far, so a few players at the very biggest clubs hit the limit" };
    case "middle":
      return { label: "Pull towards the middle", about: "No ranking is perfect, so a best guess at a price sits closer to the typical one at both ends" };
    case "contract": {
      const months = c.contractUntil
        ? Math.max(0, Math.round((new Date(c.contractUntil).getTime() - Date.now()) / (30.44 * 86400000)))
        : null;
      return { label: "His contract",
               about: `${months != null ? `${months} month${months === 1 ? "" : "s"} left. ` : ""}The less time a club can keep him, the less leverage it has: fees fall as a contract runs down (CIES Football Observatory's fee model), against a typical regular's contract` };
    }
    case "seller":
      return { label: "A seller under pressure",
               about: `${c.club ?? "His club"} is in the relegation places, and a club that has to sell rarely gets full value. A 10% discount: Mercato's own assumption, not an estimate` };
    case "cap":
      return { label: "Cap", about: "Values are capped at the highest fee the market has paid" };
    default:
      return { label: key, about: "" };
  }
}

/** The stats behind each rating part. */
export const PART_STATS: Record<string, string[]> = {
  output: ["g90", "a90", "xg90", "xa90"],
  creation: ["key_passes90", "big_chances90", "prog_carries90"],
  duels: ["tackle_pct", "aerial_pct", "duel_pct"],
  defending: ["padj_interceptions90", "padj_recoveries90", "padj_tackles90"],
  prevention: ["prevention90"],
  errors: ["errors90"],
  on_ball: ["pass_pct", "long_pct", "cross_pct", "prog_carries90"],
  goalkeeping: ["goals_prevented90"],
  minutes: ["share_1y", "share_best"],
};

export const STAT: Record<string, { label: string; kind: "per90" | "pct" | "share"; lowerIsBetter?: boolean }> = {
  g90: { label: "Goals per 90", kind: "per90" },
  a90: { label: "Assists per 90", kind: "per90" },
  xg90: { label: "xG per 90", kind: "per90" },
  xa90: { label: "xA per 90", kind: "per90" },
  key_passes90: { label: "Key passes per 90", kind: "per90" },
  big_chances90: { label: "Big chances created per 90", kind: "per90" },
  prog_carries90: { label: "Progressive carries per 90", kind: "per90" },
  tackle_pct: { label: "Tackles won against dribbled past", kind: "pct" },
  aerial_pct: { label: "Aerial duels won", kind: "pct" },
  duel_pct: { label: "Defensive duels won", kind: "pct" },
  pass_pct: { label: "Pass accuracy", kind: "pct" },
  long_pct: { label: "Long-ball accuracy", kind: "pct" },
  cross_pct: { label: "Cross accuracy", kind: "pct" },
  padj_interceptions90: { label: "Interceptions per 90, possession-adjusted", kind: "per90" },
  padj_recoveries90: { label: "Recoveries per 90, possession-adjusted", kind: "per90" },
  padj_tackles90: { label: "Tackles won per 90, possession-adjusted", kind: "per90" },
  prevention90: { label: "xG kept out per 90 with him on", kind: "per90" },
  errors90: { label: "Errors leading to a shot per 90 (a goal counts 3)", kind: "per90", lowerIsBetter: true },
  goals_prevented90: { label: "Goals prevented per 90", kind: "per90" },
  share_1y: { label: "Share of his team's minutes, this season", kind: "share" },
  share_best: { label: "Share of his team's minutes, best recent season", kind: "share" },
};

export function statValue(key: string, v: number): string {
  const k = STAT[key]?.kind;
  if (k === "pct" || k === "share") return `${Math.round(v * 100)}%`;
  return v.toFixed(2);
}

/** His percentile as "better than", so higher is always better. */
export function better(key: string, pct: number): number {
  return Math.round(STAT[key]?.lowerIsBetter ? 100 - pct : pct);
}

const CONTEXT = ["minutes", "team_level", "opposition", "expert"];

function share(x: number, total: number) {
  return total ? Math.round((Math.abs(x) / total) * 100) : 0;
}

/** Two or three sentences from the same numbers as the breakdown and the radar. */
export function summary(name: string, group: string | null, b: Breakdown | null,
                        components: Record<string, unknown>, c: Ctx): string {
  // only parts about how he plays count as strengths: minutes, team level and opposition
  // are context, not skill
  const parts = Object.entries(components)
    .filter(([k, v]) => typeof v === "number" && AXIS[k] && !CONTEXT.includes(k))
    .map(([k, v]) => [k, v as number] as const)
    .sort((x, y) => y[1] - x[1]);
  const strong = parts.filter(([, v]) => v >= 80).slice(0, 2).map(([k]) => AXIS[k].label.toLowerCase());
  const weak = parts.filter(([, v]) => v <= 25).slice(-1).map(([k]) => AXIS[k].label.toLowerCase());
  const out: string[] = [];
  if (strong.length) {
    out.push(`${name} rates highly on ${strong.join(" and ")}${weak.length ? `, less so on ${weak[0]}` : ""}.`);
  } else if (weak.length) {
    out.push(`${name}'s rating is held back most by ${weak[0]}.`);
  }
  if (b && b.steps.length) {
    const total = b.steps.reduce((s, [, x]) => s + Math.abs(x), 0);
    const up = [...b.steps].filter(([, x]) => x > 0).sort((x, y) => y[1] - x[1])[0];
    const down = [...b.steps].filter(([, x]) => x < 0).sort((x, y) => x[1] - y[1])[0];
    const bits: string[] = [];
    if (up) bits.push(`${stepText(up[0], c).label.toLowerCase()} adds the most (${share(up[1], total)}% of the movement)`);
    if (down) bits.push(`${stepText(down[0], c).label.toLowerCase()} takes the most off`);
    if (bits.length) out.push(`From a typical ${LINE_NOUN[LINE_OF[group ?? ""] ?? ""] ?? "player"}'s price, ${bits.join(", and ")}.`);
  }
  return out.join(" ");
}
