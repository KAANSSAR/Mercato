"use client";
// A player's season from match data: totals, a shot map and the match log. Hover (or tap)
// a match in the log and its shots light up on the map; hover a shot for its details.
import Link from "next/link";
import { useMemo, useState } from "react";
import type { MatchRow, Shot } from "@/lib/data";
import { LEAGUE, shortDate, withView } from "@/lib/format";
import { Tip, TipRow, useSvgPointer } from "./charts";
import { Count } from "./count";
import { EASE, useInView } from "./in-view";
import { Crest } from "./media";

const PITCH_W = 68;      // metres
const HALF = 52.5;
const LONG = 105;

type Filter = "all" | "open" | "set" | "pen";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All shots" },
  { key: "open", label: "Open play" },
  { key: "set", label: "Set pieces" },
  { key: "pen", label: "Penalties" },
];

const GOAL = "#ef4444";
const isGoal = (s: Shot) => s.result === "goal";
const onTarget = (s: Shot) => isGoal(s) || s.result === "save";
const isPen = (s: Shot) => s.situation === "penalty";
const isSet = (s: Shot) => !isPen(s) && /set|corner|free|throw/.test(s.situation ?? "");
const pass = (f: Filter, s: Shot) =>
  f === "all" || (f === "pen" ? isPen(s) : f === "set" ? isSet(s) : !isPen(s) && !isSet(s));

const words = (s: string | null) => (s ? s.replace(/[-_]/g, " ").replace(/^./, (c) => c.toUpperCase()) : "–");
const RESULT: Record<string, string> = { goal: "Goal", save: "Saved", miss: "Missed", block: "Blocked", post: "Hit the woodwork" };
const dayMonth = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const f2 = (n: number | null | undefined) => (n == null ? "–" : n.toFixed(2));

function ratingTone(r: number | null) {
  if (r == null) return "bg-panel-2 text-dim";
  if (r >= 8) return "bg-accent text-accent-ink";
  if (r >= 7) return "bg-[color-mix(in_srgb,var(--up)_75%,transparent)] text-accent-ink";
  if (r >= 6) return "bg-[color-mix(in_srgb,var(--warn)_70%,transparent)] text-accent-ink";
  return "bg-[color-mix(in_srgb,var(--down)_70%,transparent)] text-accent-ink";
}

export function MatchCentre({ log, shots, season, seasons, playerId, view }: {
  log: MatchRow[]; shots: Shot[]; season: number; seasons: number[]; playerId: number; view?: string;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [match, setMatch] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);

  const t = useMemo(() => {
    const sum = (k: keyof MatchRow) => log.reduce((a, m) => a + ((m[k] as number | null) ?? 0), 0);
    const rated = log.filter((m) => m.rating != null);
    const hasXg = log.some((m) => m.xg != null);
    const goals = sum("goals"), xg = sum("xg");
    return {
      apps: log.length, minutes: sum("minutes"), goals, assists: sum("assists"),
      xg: hasXg ? xg : null, xa: hasXg ? sum("xa") : null, shots: sum("shots"),
      rating: rated.length ? rated.reduce((a, m) => a + (m.rating ?? 0), 0) / rated.length : null,
      diff: hasXg ? goals - xg : null,
    };
  }, [log]);

  const label = `${season}/${String((season + 1) % 100).padStart(2, "0")}`;
  const rows = showAll ? log : log.slice(0, 8);

  return (
    <section className="card mt-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="label">Match by match</p>
          <h2 className="mt-1 text-xl font-semibold">{label} league season</h2>
        </div>
        {seasons.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {seasons.map((s) => (
              <Link prefetch={false} key={s} href={withView(`/players/${playerId}?season=${s}#matches`, view)} scroll={false}
                className={`chip ${s === season ? "border-text text-text" : "hover:text-text"}`}>
                {s}/{String((s + 1) % 100).padStart(2, "0")}
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* season totals */}
      <div className="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-5 lg:grid-cols-9">
        {([
          ["Apps", t.apps], ["Minutes", t.minutes], ["Goals", t.goals], ["Assists", t.assists],
          ["xG", t.xg != null ? t.xg.toFixed(1) : "–"], ["xA", t.xa != null ? t.xa.toFixed(1) : "–"],
          ["Goals − xG", t.diff != null ? `${t.diff >= 0 ? "+" : ""}${t.diff.toFixed(1)}` : "–"],
          ["Shots", t.shots], ["Avg rating", t.rating != null ? t.rating.toFixed(2) : "–"],
        ] as [string, string | number][]).map(([k, v]) => (
          <div key={k} className="bg-panel p-3">
            <p className="label">{k}</p>
            <p className={`num mt-1 text-lg ${k === "Goals − xG" && t.diff != null ? (t.diff >= 0 ? "text-up" : "text-down") : ""}`}>
              <Count>{String(v)}</Count>
            </p>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        {/* shot map */}
        <div>
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <button key={f.key} type="button" onClick={() => setFilter(f.key)}
                className={`chip press ${filter === f.key ? "border-text text-text" : "hover:text-text"}`}>
                {f.label}
              </button>
            ))}
          </div>
          <ShotMap shots={shots.filter((s) => pass(filter, s))} match={match} />
          <ShotLegend />
        </div>

        {/* match log */}
        <div className="min-w-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm" onPointerLeave={() => setMatch(null)}>
              <thead>
                <tr className="label text-left">
                  <th className="py-2 pr-1.5 sm:pr-2 font-medium">Date</th>
                  <th className="py-2 pr-1.5 sm:pr-2 font-medium">Opponent</th>
                  <th className="py-2 pr-1.5 sm:pr-2 font-medium">Result</th>
                  <th className="hidden py-2 pr-1.5 sm:pr-2 text-right font-medium sm:table-cell">Min</th>
                  <th className="py-2 pr-1.5 sm:pr-2 text-right font-medium">G</th>
                  <th className="py-2 pr-1.5 sm:pr-2 text-right font-medium">A</th>
                  <th className="hidden py-2 pr-1.5 sm:pr-2 text-right font-medium sm:table-cell">xG</th>
                  <th className="py-2 text-right font-medium"><span className="sm:hidden">Rtg</span><span className="hidden sm:inline">Rating</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => {
                  const res = m.scored == null || m.conceded == null ? null
                    : m.scored > m.conceded ? "W" : m.scored < m.conceded ? "L" : "D";
                  return (
                    <tr key={m.eventId} tabIndex={0}
                      onPointerEnter={() => setMatch(m.eventId)} onFocus={() => setMatch(m.eventId)}
                      onClick={() => setMatch((x) => (x === m.eventId ? null : m.eventId))}
                      className={`border-t border-line transition-colors ${match === m.eventId ? "bg-panel-2" : "hover:bg-panel-2/60"}`}>
                      <td className="num whitespace-nowrap py-2 pr-1.5 sm:pr-2 text-dim">{dayMonth(m.date)}</td>
                      <td className="py-2 pr-1.5 sm:pr-2">
                        <span className="flex items-center gap-2">
                          <span className="hidden w-4 text-xs text-dim sm:inline">{m.home ? "H" : "A"}</span>
                          <span className="hidden sm:inline-flex"><Crest src={m.opponentLogo} name={m.opponent ?? "?"} size={18} /></span>
                          {m.opponentId ? (
                            <Link prefetch={false} href={`/clubs/${m.opponentId}`} className="text-link max-w-[5rem] truncate sm:max-w-none">{m.opponent}</Link>
                          ) : <span className="truncate text-muted">{m.opponent ?? "–"}</span>}
                        </span>
                      </td>
                      <td className="num whitespace-nowrap py-2 pr-1.5 sm:pr-2">
                        {res && (
                          <span className={`mr-1.5 inline-block w-4 text-center text-xs font-semibold ${res === "W" ? "text-up" : res === "L" ? "text-down" : "text-muted"}`}>{res}</span>
                        )}
                        {m.scored ?? "–"}–{m.conceded ?? "–"}
                      </td>
                      <td className="num hidden py-2 pr-1.5 sm:pr-2 text-right text-muted sm:table-cell">{m.minutes}&apos;</td>
                      <td className={`num py-2 pr-1.5 sm:pr-2 text-right ${m.goals ? "font-semibold text-text" : "text-dim"}`}>{m.goals}</td>
                      <td className={`num py-2 pr-1.5 sm:pr-2 text-right ${m.assists ? "font-semibold text-text" : "text-dim"}`}>{m.assists}</td>
                      <td className="num hidden py-2 pr-1.5 sm:pr-2 text-right text-muted sm:table-cell">{f2(m.xg)}</td>
                      <td className="py-2 text-right">
                        <span className={`num inline-block min-w-[2.6rem] rounded-md px-1.5 py-0.5 text-center text-xs font-semibold ${ratingTone(m.rating)}`}>
                          {m.rating != null ? m.rating.toFixed(1) : "–"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {log.length > 8 && (
            <div className="mt-3 flex justify-center">
              <button type="button" onClick={() => setShowAll((v) => !v)} className="chip press px-4 py-2 hover:text-text">
                {showAll ? "Show fewer" : `Show all ${log.length} matches`}
              </button>
            </div>
          )}
          <p className="mt-3 text-xs text-dim">
            Hover or tap a match to light up its shots. League matches in {LEAGUE[log[0]?.league] ?? "the top five"} only;
            ratings out of 10.
          </p>
        </div>
      </div>
    </section>
  );
}

/** Half a pitch, goal at the top, each shot a dot sized by its xG. */
function ShotMap({ shots, match }: { shots: Shot[]; match: number | null }) {
  const [hover, setHover] = useState<number | null>(null);
  const { ref, inView } = useInView<HTMLDivElement>(0.2);
  const W = PITCH_W + 4, H = HALF + 4;
  const { ref: svgRef } = useSvgPointer(W, H);
  const pts = shots.map((s, i) => ({
    s, i,
    cx: 2 + (s.y / 100) * PITCH_W,
    cy: 2 + Math.min((s.x / 100) * LONG, HALF - 0.5),
    r: 0.55 + Math.sqrt(Math.max(s.xg ?? 0.03, 0.01)) * 1.9,
  }));
  // big chances last, so small dots stay on top and can be hovered
  const order = [...pts].sort((a, b) => b.r - a.r);
  const h = hover != null ? pts.find((p) => p.i === hover) : null;
  const goals = shots.filter(isGoal).length;
  const xg = shots.reduce((a, s) => a + (s.xg ?? 0), 0);

  return (
    <div ref={ref} className="relative mt-3">
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl bg-panel-2/60"
        onPointerLeave={() => setHover(null)} role="img"
        aria-label={`Shot map: ${shots.length} shots, ${goals} goals, ${xg.toFixed(1)} xG`}>
        <g fill="none" stroke="var(--line)" strokeWidth={0.3}>
          <rect x={2} y={2} width={PITCH_W} height={HALF} />
          <rect x={2 + (PITCH_W - 40.32) / 2} y={2} width={40.32} height={16.5} />
          <rect x={2 + (PITCH_W - 18.32) / 2} y={2} width={18.32} height={5.5} />
          <path d={`M ${2 + PITCH_W / 2 - 7.3} ${2 + 16.5} A 9.15 9.15 0 0 0 ${2 + PITCH_W / 2 + 7.3} ${2 + 16.5}`} />
          <path d={`M ${2 + PITCH_W / 2 - 9.15} ${2 + HALF} A 9.15 9.15 0 0 1 ${2 + PITCH_W / 2 + 9.15} ${2 + HALF}`} />
        </g>
        <circle cx={2 + PITCH_W / 2} cy={2 + 11} r={0.35} fill="var(--line)" />
        <rect x={2 + (PITCH_W - 7.32) / 2} y={0.6} width={7.32} height={1.4} fill="none" stroke="var(--muted)" strokeWidth={0.35} />
        {order.map((p, k) => {
          const g = isGoal(p.s), lit = match == null || p.s.eventId === match;
          return (
            <circle key={p.i} cx={p.cx} cy={p.cy} r={p.r}
              fill={g ? GOAL : "var(--text)"}
              stroke={hover === p.i ? "var(--bg)" : "none"} strokeWidth={0.35}
              opacity={lit ? (g ? 1 : onTarget(p.s) ? 0.9 : 0.55) : 0.1}
              onPointerEnter={() => setHover(p.i)} onClick={() => setHover(p.i)}
              style={{
                transformBox: "fill-box", transformOrigin: "center",
                transform: inView ? (hover === p.i ? "scale(1.35)" : "scale(1)") : "scale(0)",
                transition: `transform 0.5s ${EASE} ${hover === p.i ? 0 : Math.min(k * 12, 600)}ms, opacity 0.2s`,
              }} />
          );
        })}
      </svg>
      {h && (
        <Tip x={h.cx / W} y={h.cy / H}>
          <p className="mb-1 font-medium text-text">{RESULT[h.s.result ?? ""] ?? words(h.s.result)}</p>
          <TipRow k="xG" v={f2(h.s.xg)} />
          {h.s.xgot != null && <TipRow k="xG on target" v={f2(h.s.xgot)} />}
          <TipRow k="Situation" v={words(h.s.situation)} />
          <TipRow k="With" v={words(h.s.body)} />
          <p className="mt-1 text-dim">{h.s.minute != null ? `${h.s.minute}' ` : ""}v {h.s.opponent ?? "?"}, {shortDate(h.s.date)}</p>
        </Tip>
      )}
      <div className="num mt-2 flex flex-wrap justify-between gap-x-3 text-xs text-dim">
        <span>{shots.length} shots</span>
        <span>{goals} goals</span>
        <span>{xg.toFixed(1)} xG</span>
        <span>{shots.length ? (xg / shots.length).toFixed(2) : "–"} xG / shot</span>
      </div>
    </div>
  );
}

function ShotLegend() {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: GOAL }} />Goal</span>
      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-text/90" />On target</span>
      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-text/50" />Off target or blocked</span>
      <span className="text-dim">Bigger dot, bigger chance (xG)</span>
    </div>
  );
}
