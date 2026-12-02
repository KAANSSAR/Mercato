// The Twin Finder's metrics, in the order mercato/scouting/twins.py stores them.
export const TWIN_METRICS: { key: string; label: string; about: string }[] = [
  { key: "g90", label: "Goals per 90", about: "Goals per 90 minutes, weighted by how hard each game was" },
  { key: "a90", label: "Assists per 90", about: "Assists per 90 minutes, weighted by how hard each game was" },
  { key: "share", label: "Share of minutes", about: "Share of his club's minutes he played" },
  { key: "impact", label: "Results above expected", about: "His team's results above what Elo expected, in the games he played" },
  { key: "defence", label: "Goals kept out", about: "His team's goals conceded below what Elo expected, in the games he played" },
  { key: "opposition", label: "Opposition strength", about: "Average Elo of the teams he played against" },
  { key: "team_level", label: "Team strength", about: "Average Elo of the teams he played for" },
];

export const LINE_NAME: Record<string, string> = {
  ATT: "attackers", MID: "midfielders", DEF: "defenders", GK: "goalkeepers",
};

export function seasonLabel(end: number): string {
  return `${end - 1}-${String(end).slice(2)}`;
}

/** Distance in words: lower is closer. */
export function closeness(d: number): string {
  if (d < 1.25) return "Near-identical";
  if (d < 2) return "Very close";
  if (d < 3) return "Close";
  return "Loosely alike";
}

/** A metric's raw value as a reader would say it. */
export function fmtMetric(key: string, v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "–";
  switch (key) {
    case "g90": case "a90": return v.toFixed(2);
    case "share": return `${Math.round(v * 100)}%`;
    case "impact": case "defence": return `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`;
    default: return `${Math.round(v)}`;
  }
}

export function ordinal(n: number | null | undefined): string {
  if (n == null) return "–";
  const t = n % 100, s = t >= 11 && t <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${n}${s}`;
}
