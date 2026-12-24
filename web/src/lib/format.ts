export function eur(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "–";
  if (n >= 1e9) return `€${(n / 1e9).toFixed(2)}bn`;
  if (n >= 1e8) return `€${Math.round(n / 1e6)}m`;
  if (n >= 1e6) return `€${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, "")}m`;
  if (n >= 1e3) return `€${Math.round(n / 1e3)}k`;
  return `€${Math.round(n)}`;
}

export function gap(mercato: number | null, tm: number | null): string {
  if (!mercato || !tm) return "–";
  const g = mercato / tm - 1;
  return `${g >= 0 ? "+" : "−"}${Math.round(Math.abs(g) * 100)}%`;
}

export function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export const POSITION: Record<string, string> = {
  GK: "Goalkeeper", CB: "Centre-back", FB: "Full-back", DM: "Defensive midfield",
  CM: "Central midfield", AM: "Attacking midfield", W: "Winger", ST: "Striker",
};

export const LINE_OF: Record<string, Line> = {
  GK: "GK", CB: "DEF", FB: "DEF", DM: "MID", CM: "MID", AM: "MID", W: "ATT", ST: "ATT",
};
export type Line = "ATT" | "MID" | "DEF" | "GK";
export const LINES: { key: Line; label: string; groups: string[] }[] = [
  { key: "ATT", label: "Attack", groups: ["ST", "W"] },
  { key: "MID", label: "Midfield", groups: ["AM", "CM", "DM"] },
  { key: "DEF", label: "Defence", groups: ["CB", "FB"] },
  { key: "GK", label: "Goalkeepers", groups: ["GK"] },
];

export const LEAGUE: Record<string, string> = {
  GB1: "Premier League", ES1: "LaLiga", IT1: "Serie A", L1: "Bundesliga", FR1: "Ligue 1",
};

export function shortDate(d: Date | string | null): string {
  if (!d) return "–";
  const x = typeof d === "string" ? new Date(d) : d;
  return x.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

// Seasons are labelled by start year: 2026 = 2026/27 (matches the backend's CURRENT_SEASON)
export const CURRENT_SEASON = 2026;

/** Keep the transfer/performance choice on a link: performance rides along as ?value=performance. */
export function withView(href: string, view: string | undefined): string {
  if (view !== "performance") return href;
  const [path, hash] = href.split("#");
  return `${path}${path.includes("?") ? "&" : "?"}value=performance${hash ? `#${hash}` : ""}`;
}

/** A name as a file-name-safe slug. */
export function slug(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
