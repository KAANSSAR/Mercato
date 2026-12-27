import type { Metadata } from "next";
import { Loader } from "@/components/logo";
import { Count } from "@/components/count";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Projection, RangeBar, Radar, ValueHistory, ValueSplit } from "@/components/charts";
import { AsOf } from "@/components/as-of";
import { ColourLayer, KitStripe } from "@/components/colour-layer";
import { Gap } from "@/components/lists";
import { Crest, Flag, PlayerPhoto } from "@/components/media";
import { chartColour } from "@/lib/colour";
import { asView, getMatchLog, getMatchSeasons, getPlayer, getPlayerRumours, getShots, getTmHistory, getTransferHistory, type View } from "@/lib/data";
import { TransferTalk } from "@/components/transfers";
import { TransferHistory } from "@/components/transfer-history";
import { RatingParts, ValueBreakdown } from "@/components/value-explainer";
import { MatchCentre } from "@/components/match-centre";
import { CURRENT_SEASON, eur, LEAGUE, POSITION, shortDate, slug, withView } from "@/lib/format";

// the most valuable players are built ahead; everyone else on first visit, then cached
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
    <Suspense fallback={<Loader label="Loading player" />}>
      <PlayerView params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function PlayerView({ params, searchParams }:
    { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const pid = Number(id);
  if (!Number.isInteger(pid)) notFound();
  const sp = await searchParams;
  const view = asView(sp.value);
  const [p, history] = await Promise.all([getPlayer(pid, view), getTmHistory(pid)]);
  if (!p) notFound();
  const viewLabel = VIEW_LABEL[view];
  const ctx = { age: p.age, league: p.league, club: p.club, group: p.group, contractUntil: p.contractUntil };

  const colour = chartColour(...p.clubColours);
  const proj = Array.isArray(p.components.projected_rating)
    ? (p.components.projected_rating as (number | null)[]) : [];
  const now = p.drivers.current_level ?? null;
  const ahead = p.drivers.projected_years ?? null;

  return (
    <div className="rise relative isolate">
      {/* the colour layer: club over country, a soft seam between */}
      <ColourLayer top={p.clubColours} bottom={p.nationColours} />

      <div className="mx-auto max-w-6xl px-5 pb-10 pt-10">
        {/* who */}
        <section className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <div className="card relative flex flex-col gap-6 overflow-hidden p-6 pt-7 sm:flex-row sm:items-center">
            <KitStripe colours={p.clubColours} className="absolute inset-x-0 top-0" />
            <PlayerPhoto src={p.photo} name={p.name} size={112} />
            <div className="min-w-0">
              <p className="label">{p.subPosition ?? (p.group ? POSITION[p.group] : "Player")}</p>
              <h1 className="display mt-1 text-5xl sm:text-6xl">{p.name}</h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
                {p.club && p.clubId && (
                  <Link prefetch={false} href={`/clubs/${p.clubId}`} className="text-link flex items-center gap-2">
                    <Crest src={p.clubLogo} name={p.club} size={20} />
                    {p.inTop5 ? p.club : <span>Left {p.club}</span>}
                  </Link>
                )}
                {p.nation && p.nationId && (
                  <Link prefetch={false} href={`/nations/${p.nationId}`} className="text-link flex items-center gap-2">
                    <Flag code={p.flag} name={p.nation} />
                    {p.nation}
                  </Link>
                )}
              </div>
              {p.inTop5 && p.availability && p.availability !== "available" && (
                <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-down/40 bg-down/10 px-3 py-1 text-xs text-down">
                  <span className="h-1.5 w-1.5 rounded-full bg-down" />
                  {p.availability[0].toUpperCase() + p.availability.slice(1)}
                  {p.injuryType && <span className="text-muted">{p.injuryType}</span>}
                  {p.injuryReturn && <span className="text-muted">· back around {shortDate(p.injuryReturn)}</span>}
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <Link prefetch={false} href={`/twins?player=${p.id}`} className="chip">Find his twin</Link>
                <Link prefetch={false} href={withView(`/compare?a=${p.id}`, view)} className="chip">Compare</Link>
                <a href={`/players/${p.id}/card${view === "performance" ? "?view=performance" : ""}`}
                  download={`mercato-${slug(p.name)}.png`} className="chip">
                  Download image
                </a>
              </div>
            </div>
          </div>

          {/* what he's worth */}
          <div className="card p-6" style={{ borderColor: colour }}>
            <div className="flex items-center justify-between gap-3">
              <p className="label">{viewLabel}</p>
              <ViewToggle id={p.id} view={view} season={typeof sp.season === "string" ? sp.season : null} />
            </div>
            <p className="display mt-2 text-6xl normal-case"><Count duration={1400}>{eur(p.p50)}</Count></p>
            <RangeBar p10={p.p10} p50={p.p50} p90={p.p90} tm={p.tm} colour={colour} />
            <div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-sm">
              <span className="text-muted">
                Transfermarkt <Count className="num text-text">{eur(p.tm)}</Count>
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

        <AsOf className="mt-4 px-1" items={[
          { label: p.inTop5 ? "Club" : "Left the top five", date: p.clubAsOf },
          { label: "Value and rating", date: p.valuedAt },
          { label: "Transfermarkt", date: p.tmAsOf },
        ]} />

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
              <p className="num mt-1 text-lg">{k === "Contract end" ? v : <Count>{v}</Count>}</p>
            </div>
          ))}
        </section>

        <Suspense fallback={null}>
          <Talk id={pid} />
        </Suspense>

        <Suspense fallback={<div className="card mt-6 h-64 animate-pulse" />}>
          <Matches id={pid} searchParams={searchParams} />
        </Suspense>

        {/* how he plays, and where he's heading */}
        <section className="mt-6 grid gap-6 lg:grid-cols-2">
          <div className="card p-6">
            <p className="label">How he plays</p>
            <h2 className="mt-1 text-xl font-semibold">
              Rating {p.rating != null ? Math.round(p.rating) : "–"}
              <span className="text-sm font-normal text-muted"> of 100, against {p.group ? POSITION[p.group].toLowerCase() + "s" : "his position"}</span>
            </h2>
            <div className="mt-4 flex justify-center">
              <Radar values={p.components} colour={colour} group={p.group} />
            </div>
            <p className="mt-2 text-xs text-dim">
              Each spoke is a percentile against regulars in his position; the dashed ring is the
              typical regular. Hover a spoke for what it measures.
            </p>
          </div>

          <div className="card flex flex-col p-6">
            <p className="label">Next six seasons</p>
            <h2 className="mt-1 text-xl font-semibold">Projected rating</h2>
            <div className="mt-4">
              <Projection now={p.rating} next={proj} colour={colour} startYear={CURRENT_SEASON}
                age={p.age} />
            </div>
            {now != null && ahead != null && p.p50 != null && (
              <div className="mt-auto pt-6">
                <p className="label">Why that value</p>
                <div className="mt-2">
                  <ValueSplit now={now} ahead={ahead} colour={colour} />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* how we got here */}
        {(p.breakdown || Object.keys(p.inputs).length > 0) && (
          <section id="explain" className="mt-6 grid scroll-mt-24 gap-6 lg:grid-cols-2">
            {p.breakdown && (
              <div className="card p-6">
                <p className="label">How we got here</p>
                <h2 className="mt-1 text-xl font-semibold">From a typical regular to {eur(p.breakdown.end)}</h2>
                <div className="mt-4">
                  <ValueBreakdown b={p.breakdown} ctx={ctx} name={p.name} components={p.components}
                    colour={colour} viewLabel={viewLabel} />
                </div>
                <p className="mt-4 text-xs text-dim">
                  Every step is the model&apos;s own arithmetic, taken on his position&apos;s price
                  list, so the steps add up to his value.
                  {view === "transfer"
                    ? " Switch to performance value to see him without the league, club, market and contract terms."
                    : " Transfer value adds what the market pays for his league, club and age, and what his contract and his club's position do to the deal."}
                </p>
              </div>
            )}
            {Object.keys(p.inputs).length > 0 && (
              <div className="card p-6">
                <p className="label">What drives his rating</p>
                <h2 className="mt-1 text-xl font-semibold">
                  Each part, and the numbers behind it
                </h2>
                <div className="mt-4">
                  <RatingParts components={p.components} inputs={p.inputs} group={p.group} colour={colour} />
                </div>
                <p className="mt-4 text-xs text-dim">
                  Percentiles are against regulars in his position. Per 90 numbers are weighted
                  towards recent seasons and pulled towards the position&apos;s average until he
                  has played enough.
                </p>
              </div>
            )}
          </section>
        )}

        {/* transfer history */}
        <Suspense fallback={<div className="card mt-6 h-40 animate-pulse" />}>
          <History id={pid} />
        </Suspense>

        {/* value over time */}
        <section className="card mt-6 p-6">
          <p className="label">Value over time</p>
          <h2 className="mt-1 text-xl font-semibold">Transfermarkt history, and Mercato today</h2>
          <div className="mt-4">
            <ValueHistory history={history} mercato={p.p50} colour={colour} />
          </div>
        </section>

        <p className="mt-6 text-xs text-dim">
          Model {p.modelVersion ?? "–"}. Performance value comes from how he plays alone;
          transfer value adds what the market pays for his league, club, Champions League
          football and age, fitted as a handful of numbers for every player, then adjusts for his
          contract and for a seller in the relegation places. Transfermarkt sets
          the euro scale and those terms, never an individual player&apos;s value. <Link prefetch={false} href="/#method" className="underline">How it works</Link>.
        </p>
      </div>
    </div>
  );
}

const VIEW_LABEL: Record<View, string> = { transfer: "Transfer value", performance: "Performance value" };

/** Transfer value (what a club would likely pay) or performance value (how he plays
 *  alone). Links, so each is its own cached page. */
async function History({ id }: { id: number }) {
  return (
    <section className="card mt-6 p-6">
      <p className="label">Transfer history</p>
      <h2 className="mt-1 text-xl font-semibold">Every move, and how the fee was made up</h2>
      <div className="mt-4"><TransferHistory moves={await getTransferHistory(id)} /></div>
      <p className="mt-3 text-xs text-dim">
        Moves from Transfermarkt&apos;s open dataset and our daily squad lists; fee splits from club
        filings and transfer reports where they were given. Fair price then blends our value
        and Transfermarkt&apos;s on the 1 July before the move (left blank where our model had too
        little to go on), the same yardstick as the overpay story.
      </p>
    </section>
  );
}

async function Talk({ id }: { id: number }) {
  return <TransferTalk rumours={await getPlayerRumours(id)} />;
}

function ViewToggle({ id, view, season }: { id: number; view: View; season: string | null }) {
  const base = season ? `/players/${id}?season=${season}` : `/players/${id}`;
  return (
    <div className="flex rounded-full border border-line p-0.5 text-xs">
      {(["transfer", "performance"] as View[]).map((v) => (
        <Link prefetch={false} key={v} scroll={false}
          href={withView(base, v)}
          title={v === "transfer" ? "What a club would likely pay: how he plays, plus the market's league, club and age terms"
                                  : "How he plays alone: what tells you where his price is heading"}
          className={`rounded-full px-2.5 py-1 ${v === view ? "bg-text text-bg" : "text-muted hover:text-text"}`}>
          {v === "transfer" ? "Transfer" : "Performance"}
        </Link>
      ))}
    </div>
  );
}

/** The match centre: shown once we hold match data for him. */
async function Matches({ id, searchParams }: {
  id: number; searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const seasons = await getMatchSeasons(id);
  if (!seasons.length) return null;
  const sp = await searchParams;
  const want = Number(sp.season);
  const view = asView(sp.value);
  const season = seasons.includes(want) ? want : seasons[0];
  const [log, shots] = await Promise.all([getMatchLog(id, season), getShots(id, season)]);
  if (!log.length) return null;
  return (
    <div id="matches" className="scroll-mt-24">
      <MatchCentre log={log} shots={shots} season={season} seasons={seasons} playerId={id} view={view} />
    </div>
  );
}
