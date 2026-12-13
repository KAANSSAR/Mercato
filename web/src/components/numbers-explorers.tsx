"use client";
/* eslint-disable @next/next/no-img-element */
// The interactive parts of the home page's Mercato numbers: pick a bar to see who's in it,
// pick a season and every track record chart follows, toggle series on and off.
import Link from "next/link";
import { Count } from "./count";
import { useState } from "react";
import type { Example, FeeCheck, RunPoint, TrackYear } from "@/lib/data";
import { eur, initials, LEAGUE, shortDate } from "@/lib/format";
import { BarChart, Legend, LineChart, Pills } from "./home-charts";

const MERCATO = "var(--accent)";
const TM = "var(--muted)";
const pct = (v: number) => `${Math.round(v * 100)}%`;
const signed = (v: number) => `${v >= 0 ? "+" : "−"}${Math.round(Math.abs(v) * 100)}%`;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);

function Panel({ label, title, aside, children, foot }:
    { label: string; title: string; aside?: React.ReactNode; children: React.ReactNode;
      foot?: React.ReactNode }) {
  return (
    <div className="card flex flex-col p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="label">{label}</p>
          <h3 className="mt-1 text-lg font-semibold">{title}</h3>
        </div>
        {aside}
      </div>
      <div className="mt-4 flex-1">{children}</div>
      {foot && <p className="mt-3 text-xs text-dim">{foot}</p>}
    </div>
  );
}

function ExampleList({ title, players }: { title: string; players: Example[] }) {
  return (
    <div className="mt-4 rounded-xl border border-line bg-bg/40 p-3">
      <p className="label mb-2">{title}</p>
      {!players.length && <p className="text-sm text-muted">Nobody here.</p>}
      <ul className="space-y-1">
        {players.map((p) => (
          <li key={p.id}>
            <Link prefetch={false} href={`/players/${p.id}`} className="flex items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-panel-2 hover:text-text active:scale-[0.99]">
              {p.photo
                ? <img src={p.photo} alt="" width={28} height={28} className="h-7 w-7 rounded-full bg-panel-2 object-cover" />
                : <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-panel-2 font-mono text-[9px] text-muted">{initials(p.name)}</span>}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{p.name}</span>
                <span className="block truncate text-xs text-muted">{p.club}</span>
              </span>
              <Count className="num text-sm font-semibold">{eur(p.p50)}</Count>
              <span className="num w-16 text-right text-xs text-muted">{p.tm ? signed(p.p50 / p.tm - 1) : "–"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- today

const BIN_SHORT = ["≤ −50%", "−50/−20", "−20/0", "0/+20", "+20/+50", "≥ +50%"];

export function GapExplorer({ bins }: { bins: { label: string; n: number; top: Example[] }[] }) {
  const [sel, setSel] = useState<number | null>(5);
  const total = Math.max(1, bins.reduce((a, b) => a + b.n, 0));
  return (
    <Panel label="Today" title="Where Mercato disagrees with the market"
      foot="Confident values only. Click a bar to see who's in it; the far right is where Mercato rates players well above the market.">
      <BarChart categories={BIN_SHORT} format="count" selected={sel} onSelect={setSel}
        series={[{ name: "Players", values: bins.map((b) => b.n), colour: MERCATO }]}
        details={bins.map((b) => [["Mercato vs TM", b.label], ["Share", pct(b.n / total)]])} />
      {sel != null && <ExampleList title={`Mercato ${bins[sel].label} vs Transfermarkt`} players={bins[sel].top} />}
    </Panel>
  );
}

export function LeagueExplorer({ leagues }:
    { leagues: { league: string; mercato: number; tm: number; players: number; top: Example[] }[] }) {
  // the Premier League is picked to start with, so the panel never opens empty
  const [sel, setSel] = useState<number | null>(() => {
    const i = leagues.findIndex((l) => l.league === "GB1");
    return leagues.length ? Math.max(0, i) : null;
  });
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const toggle = (n: string) => setHidden((h) => {
    const x = new Set(h);
    if (x.has(n)) x.delete(n); else if (x.size < 1) x.add(n);
    return x;
  });
  const series = [
    { name: "Mercato", values: leagues.map((l) => l.mercato), colour: MERCATO },
    { name: "Transfermarkt", values: leagues.map((l) => l.tm), colour: TM },
  ].filter((s) => !hidden.has(s.name));
  return (
    <Panel label="Today" title="Squad value by league"
      aside={<Legend items={[{ name: "Mercato", colour: MERCATO }, { name: "Transfermarkt", colour: TM }]}
        hidden={hidden} onToggle={toggle} />}
      foot="Click a league for its most valuable players (click it again to close); click the legend to hide a series.">
      <BarChart categories={leagues.map((l) => (LEAGUE[l.league] ?? l.league).replace("Premier League", "Premier Lg"))}
        series={series} format="eur" selected={sel} onSelect={setSel}
        details={leagues.map((l) => [["Players", l.players.toLocaleString("en-GB")],
          ["Mercato vs TM", signed(l.mercato / l.tm - 1)]])} />
      {sel != null && <ExampleList title={`Most valuable in ${LEAGUE[leagues[sel].league] ?? leagues[sel].league}`}
        players={leagues[sel].top} />}
    </Panel>
  );
}

// ---------------------------------------------------------------- track record

export function TrackExplorer({ track }: { track: TrackYear[] }) {
  const years = track.map((t) => String(t.year));
  const [sel, setSel] = useState<number | null>(null);
  const [scope, setScope] = useState<"fees" | "feesAll">("fees");
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const toggle = (n: string) => setHidden((h) => {
    const x = new Set(h);
    if (x.has(n)) x.delete(n); else x.add(n);
    return x;
  });

  const picked = sel != null ? track[sel] : null;
  const quint = picked ? picked.quintiles : [0, 1, 2, 3, 4].map((i) => mean(track.map((t) => t.quintiles[i] ?? 0)));
  const fees = track.map((t) => t[scope]).filter((f): f is FeeCheck => !!f);
  const feeYears = track.filter((t) => t[scope]).map((t) => String(t.year));
  const feeSel = sel != null ? feeYears.indexOf(years[sel]) : -1;
  const feeSeries = [
    { name: "Mercato", values: fees.map((f) => f.mercatoMiss), colour: MERCATO },
    { name: "Transfermarkt", values: fees.map((f) => f.tmMiss), colour: TM },
  ].filter((s) => !hidden.has(s.name));

  return (
    <div className="mt-4">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span className="label">Season</span>
        <Pills value={sel ?? -1} onChange={(v) => setSel(v === -1 ? null : v)}
          options={[{ value: -1, label: "All" }, ...years.map((y, i) => ({ value: i, label: `${y}/${String(Number(y) + 1).slice(2)}` }))]} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel label="Each season" title="Did the market move Mercato's way?"
          foot="How much more Transfermarkt raised the players Mercato rated furthest above it than the ones it rated furthest below, over the next year, against players of the same age and position. Above zero, the market came round to Mercato. Click a season to follow it through every chart.">
          <BarChart categories={years} signed format="signed" selected={sel} onSelect={setSel}
            series={[{ name: "Extra rise", values: track.map((t) => t.spread), colour: MERCATO }]}
            details={track.map((t) => [["Players followed", t.followed.toLocaleString("en-GB")],
              ["Undervalued calls that rose", pct(t.topBeatPeers)]])} />
        </Panel>
        <Panel label={picked ? `Season ${picked.year}/${String(picked.year + 1).slice(2)}` : "All seasons"}
          title="Next year's move, by Mercato's call"
          foot="Players split into five equal groups by how far Mercato sat from Transfermarkt, then Transfermarkt's move over the next year against peers. Left: Mercato rated them below the market. Right: above it.">
          <BarChart categories={["Far below", "Below", "In line", "Above", "Far above"]} signed format="signed"
            series={[{ name: "Next-year move vs peers", values: quint, colour: MERCATO }]}
            details={[["Mercato vs TM", "Furthest below"], ["Mercato vs TM", "Below"], ["Mercato vs TM", "About level"],
              ["Mercato vs TM", "Above"], ["Mercato vs TM", "Furthest above"]].map((d) => [d as [string, string]])} />
        </Panel>
        <Panel label="Each season" title="Mercato prices football, not fees"
          aside={<Pills value={scope} onChange={setScope}
            options={[{ value: "fees", label: "Regulars" }, { value: "feesAll", label: "Everyone" }]} />}
          foot="Median miss against fees actually paid (€1m or more) in the year after, lower is better. Transfermarkt wins here: fees also price contract length, the buyer's budget and rumours, which Mercato leaves out on purpose, and clubs negotiate with Transfermarkt's numbers in hand.">
          <div className="mb-3"><Legend items={[{ name: "Mercato", colour: MERCATO }, { name: "Transfermarkt", colour: TM }]}
            hidden={hidden} onToggle={toggle} /></div>
          <LineChart categories={feeYears} format="pct" series={feeSeries}
            selected={feeSel >= 0 ? feeSel : null}
            onSelect={(i) => setSel(i == null ? null : years.indexOf(feeYears[i]))}
            details={fees.map((f) => [["Sales", String(f.sales)], ["Mercato closer", pct(f.mercatoCloser)],
              ["Mercato vs fee, typically", signed(f.mercatoBias)], ["TM vs fee, typically", signed(f.tmBias)]])} />
        </Panel>
        <Panel label="Each season" title="Agreement with the market"
          foot="Rank agreement between Mercato and Transfermarkt on the day, regulars only. High but not 1: Mercato should mostly agree, and disagree where the football says so.">
          <LineChart categories={years} format="corr" domain={[0.5, 1]} selected={sel} onSelect={setSel}
            series={[{ name: "Rank agreement", values: track.map((t) => t.rankAgreement), colour: MERCATO }]}
            details={track.map((t) => [["Players valued", t.players.toLocaleString("en-GB")]])} />
        </Panel>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- model runs

export function RunHistory({ runs }: { runs: RunPoint[] }) {
  const [metric, setMetric] = useState<"agree" | "total" | "players">("agree");
  const values = runs.map((r) => metric === "agree" ? r.rankAgreement ?? 0 : metric === "total" ? r.total : r.players);
  return (
    <Panel label="Since launch" title="Every model run"
      aside={<Pills value={metric} onChange={setMetric} options={[
        { value: "agree", label: "Agreement" }, { value: "total", label: "Total value" }, { value: "players", label: "Players" }]} />}
      foot={runs.length < 2
        ? "One point so far. A new one is added every time the model reruns, so this fills in as the site runs."
        : "One point per model run, added automatically as the model reruns with new matches and squads."}>
      <LineChart categories={runs.map((r) => shortDate(r.runAt))} series={[{
          name: metric === "agree" ? "Rank agreement" : metric === "total" ? "Total value" : "Players valued",
          values, colour: MERCATO }]}
        format={metric === "agree" ? "corr" : metric === "total" ? "eur" : "count"}
        domain={metric === "agree" ? [0.5, 1] : undefined}
        details={runs.map((r) => [["Model", r.version], ["Players", r.players.toLocaleString("en-GB")]])} />
    </Panel>
  );
}
