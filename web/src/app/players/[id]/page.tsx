import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Projection, RangeBar, Radar, ValueHistory } from "@/components/charts";
import { Gap } from "@/components/lists";
import { Crest, Flag, PlayerPhoto } from "@/components/media";
import { accent, layer, tint } from "@/lib/colour";
import { getPlayer, getTmHistory, topPlayerIds } from "@/lib/data";
import { CURRENT_SEASON, eur, LEAGUE, POSITION, shortDate } from "@/lib/format";

// the most valuable players are built ahead; everyone else on first visit, then cached
export async function generateStaticParams() {
  const ids = await topPlayerIds(60);
  return (ids.length ? ids : [0]).map((id) => ({ id: String(id) }));
}

export async function generateMetadata(props: PageProps<"/players/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  const p = await getPlayer(Number(id));
  if (!p) return { title: "Player not found" };
  return {
    title: `${p.name}: Mercato value ${eur(p.p50)}`,
    description: `${p.name}${p.club ? `, ${p.club}` : ""}. Mercato value ${eur(p.p50)}, likely range ${eur(p.p10)} to ${eur(p.p90)}. Transfermarkt ${eur(p.tm)}.`,
  };
}

export default function PlayerPage(props: PageProps<"/players/[id]">) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-6xl px-5 py-16 text-muted">Loading player…</div>}>
      <PlayerView params={props.params} />
    </Suspense>
  );
}

async function PlayerView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pid = Number(id);
  if (!Number.isInteger(pid)) notFound();
  const [p, history] = await Promise.all([getPlayer(pid), getTmHistory(pid)]);
  if (!p) notFound();

  const clubTint = tint(...p.clubColours);
  const nationTint = tint(...p.nationColours);
  const colour = accent(...p.clubColours);
  const proj = Array.isArray(p.components.projected_rating)
    ? (p.components.projected_rating as (number | null)[]) : [];
  const now = p.drivers.current_level ?? null;
  const ahead = p.drivers.projected_years ?? null;

  return (
    <div className="relative isolate">
      {/* the colour layer: club over country, a soft seam between */}
      <div aria-hidden className="absolute inset-0 -z-10"
        style={{ background: layer(clubTint, nationTint) }} />
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-b from-transparent to-bg" />

      <div className="mx-auto max-w-6xl px-5 pb-10 pt-10">
        {/* who */}
        <section className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <div className="card flex flex-col gap-6 p-6 sm:flex-row sm:items-center">
            <PlayerPhoto src={p.photo} name={p.name} size={112} />
            <div className="min-w-0">
              <p className="label">{p.subPosition ?? (p.group ? POSITION[p.group] : "Player")}</p>
              <h1 className="display mt-1 text-5xl sm:text-6xl">{p.name}</h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
                {p.club && p.clubId && (
                  <Link href={`/clubs/${p.clubId}`} className="flex items-center gap-2 hover:text-text">
                    <Crest src={p.clubLogo} name={p.club} size={20} />
                    {p.club}
                  </Link>
                )}
                {p.nation && (
                  <span className="flex items-center gap-2">
                    <Flag code={p.flag} name={p.nation} />
                    {p.nation}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* what he's worth */}
          <div className="card p-6" style={{ borderColor: colour }}>
            <p className="label">Mercato value</p>
            <p className="display mt-2 text-6xl normal-case">{eur(p.p50)}</p>
            <RangeBar p10={p.p10} p50={p.p50} p90={p.p90} tm={p.tm} colour={colour} />
            <div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-sm">
              <span className="text-muted">
                Transfermarkt <span className="num text-text">{eur(p.tm)}</span>
                {p.tmAsOf && <span className="text-dim"> ({shortDate(p.tmAsOf)})</span>}
              </span>
              <span className="chip"><Gap mercato={p.p50} tm={p.tm} /> vs TM</span>
            </div>
            {p.lowConfidence && (
              <p className="mt-3 text-xs text-dim">
                Low confidence: too few recent minutes to value him reliably.
              </p>
            )}
          </div>
        </section>

        {/* facts */}
        <section className="card mt-6 grid grid-cols-2 gap-px overflow-hidden p-0 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ["Age", p.age != null ? `${p.age}` : "–"],
            ["Height", p.height ? `${p.height} cm` : "–"],
            ["Foot", p.foot ? p.foot[0].toUpperCase() + p.foot.slice(1) : "–"],
            ["Contract end", shortDate(p.contractUntil)],
            ["League", p.league ? LEAGUE[p.league] ?? p.league : "–"],
            ["Rating", p.rating != null ? `${Math.round(p.rating)} / 100` : "–"],
          ].map(([k, v]) => (
            <div key={k} className="bg-panel/60 p-4">
              <p className="label">{k}</p>
              <p className="num mt-1 text-lg">{v}</p>
            </div>
          ))}
        </section>

        {/* how he plays, and where he's heading */}
        <section className="mt-6 grid gap-6 lg:grid-cols-2">
          <div className="card p-6">
            <p className="label">How he plays</p>
            <h2 className="mt-1 text-xl font-semibold">
              Rating {p.rating != null ? Math.round(p.rating) : "–"}
              <span className="text-sm font-normal text-muted"> of 100, against {p.group ? POSITION[p.group].toLowerCase() + "s" : "his position"}</span>
            </h2>
            <div className="mt-4 flex justify-center">
              <Radar values={p.components} colour={colour} />
            </div>
            <p className="mt-2 text-xs text-dim">
              Each spoke is a percentile against regulars in his position. Output is goals and
              assists per 90, weighted for match difficulty and league; impact and defence are his
              team&apos;s results with him on the pitch, against what Elo expected.
            </p>
          </div>

          <div className="card flex flex-col p-6">
            <p className="label">Next six seasons</p>
            <h2 className="mt-1 text-xl font-semibold">Projected rating</h2>
            <div className="mt-4">
              <Projection now={p.rating} next={proj} colour={colour} startYear={CURRENT_SEASON} />
            </div>
            {now != null && ahead != null && p.p50 != null && (
              <div className="mt-auto pt-6">
                <p className="label">Why that value</p>
                <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-panel-2">
                  <div style={{ width: `${(now / (now + ahead)) * 100}%`, background: colour }} />
                  <div style={{ width: `${(ahead / (now + ahead)) * 100}%`, background: colour, opacity: 0.45 }} />
                </div>
                <div className="num mt-2 flex justify-between text-xs text-muted">
                  <span>This season&apos;s level {eur(now)}</span>
                  <span>Seasons ahead {eur(ahead)}</span>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* value over time */}
        <section className="card mt-6 p-6">
          <p className="label">Value over time</p>
          <h2 className="mt-1 text-xl font-semibold">Transfermarkt history, and Mercato today</h2>
          <div className="mt-4">
            <ValueHistory history={history} mercato={p.p50} colour={colour} />
          </div>
        </section>

        <p className="mt-6 text-xs text-dim">
          Model {p.modelVersion ?? "–"}. Mercato values players from how they play, not what they
          were sold for; Transfermarkt sets only the euro scale for the whole market, never an
          individual player&apos;s value. <Link href="/#method" className="underline">How it works</Link>.
        </p>
      </div>
    </div>
  );
}
