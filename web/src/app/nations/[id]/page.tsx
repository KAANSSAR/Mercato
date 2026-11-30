import type { Metadata } from "next";
import { Loader } from "@/components/logo";
import { Count } from "@/components/count";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ColourLayer, KitStripe } from "@/components/colour-layer";
import { AsOf } from "@/components/as-of";
import { PlayerTable } from "@/components/lists";
import { currentNationIds, getNation, getNationPlayers } from "@/lib/data";
import { eur, gap, LINE_OF, LINES } from "@/lib/format";

// A country as a team: every player of that nationality in the top five leagues, valued.
// National team fixtures aren't in the data yet, so this is the pool a coach picks from.

// Only the best-known pages are built ahead; the rest render on their first visit and are
// cached from then on. Building every page made the build crawl, since Vercel builds in
// the US and the database is in Singapore.
const BUILD_PAGES = 20;

export async function generateStaticParams() {
  const ids = await currentNationIds(BUILD_PAGES);
  return (ids.length ? ids : [0]).map((id) => ({ id: String(id) }));
}

export async function generateMetadata(props: PageProps<"/nations/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  const n = await getNation(Number(id));
  return n ? { title: `${n.name}: player values` } : { title: "Country not found" };
}

export default function NationPage(props: PageProps<"/nations/[id]">) {
  return (
    <Suspense fallback={<Loader label="Loading country" />}>
      <NationView params={props.params} />
    </Suspense>
  );
}

async function NationView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const nid = Number(id);
  if (!Number.isInteger(nid)) notFound();
  const [nation, players] = await Promise.all([getNation(nid), getNationPlayers(nid)]);
  if (!nation) notFound();

  const total = players.reduce((s, p) => s + (p.p50 ?? 0), 0);
  const totalTm = players.reduce((s, p) => s + (p.tm ?? 0), 0);
  const byLine = LINES.map((l) => ({
    ...l,
    players: players.filter((p) => p.group && LINE_OF[p.group] === l.key),
  }));

  return (
    <div className="rise relative isolate">
      <ColourLayer top={nation.colours} />
      <div className="mx-auto max-w-6xl px-5 pb-10 pt-10">
        <section className="card relative flex flex-col gap-6 overflow-hidden p-6 pt-7 sm:flex-row sm:items-center">
          <KitStripe colours={nation.colours} className="absolute inset-x-0 top-0" />
          {nation.flag
            ? <span className={`fi fi-${nation.flag} fis flag-round`} style={{ width: 88, height: 88 }}
                role="img" aria-label={`${nation.name} flag`} />
            : <span className="h-[88px] w-[88px] rounded-full bg-panel-2" />}
          <div className="min-w-0 flex-1">
            <p className="label">National team{nation.confederation ? ` · ${nation.confederation}` : ""}</p>
            <h1 className="display mt-1 text-5xl sm:text-6xl">{nation.name}</h1>
          </div>
          <div className="grid grid-cols-3 gap-6 text-right sm:text-left">
            <div>
              <p className="label">Player pool</p>
              <p className="num mt-1 text-2xl font-semibold"><Count>{eur(total)}</Count></p>
              <p className="num text-xs text-muted">{players.length} in the top 5</p>
            </div>
            <div>
              <p className="label">Transfermarkt</p>
              <p className="num mt-1 text-2xl text-muted"><Count>{eur(totalTm)}</Count></p>
              <p className="num text-xs text-muted"><Count>{gap(total, totalTm)}</Count></p>
            </div>
            <div>
              <p className="label">FIFA ranking</p>
              <p className="num mt-1 text-2xl"><Count>{nation.fifaRank ? `#${nation.fifaRank}` : "–"}</Count></p>
              {nation.fifaPoints != null && (
                <p className="num text-xs text-muted">{nation.fifaPoints.toFixed(0)} pts</p>
              )}
            </div>
          </div>
        </section>

        <p className="mt-4 text-sm text-muted">
          Every {nation.name} player in Europe&apos;s top five leagues, by Mercato value. National
          team fixtures and results aren&apos;t in Mercato yet.
        </p>
        <AsOf className="mt-3 px-1" items={[
          { label: "Clubs", date: oldest(players.map((p) => p.clubAsOf)) },
          { label: "Values", date: nation.valuedAt },
          { label: "FIFA ranking", date: nation.fifaRelease },
        ]} />

        {byLine.filter((l) => l.players.length).map((l) => (
          <section key={l.key} className="card mt-6 p-6">
            <div className="flex items-baseline justify-between">
              <h2 className="display text-2xl">{l.label}</h2>
              <span className="num text-sm text-muted">
                {eur(l.players.reduce((s, p) => s + (p.p50 ?? 0), 0))}
              </span>
            </div>
            <div className="mt-3">
              <PlayerTable players={l.players} />
            </div>
          </section>
        ))}
        {!players.length && <p className="mt-8 text-muted">No players from {nation.name} in the top five leagues yet.</p>}
        <p className="mt-6 text-xs text-dim">* Low confidence: too few recent minutes to value reliably.</p>
      </div>
    </div>
  );
}

// the least recently confirmed club among the players listed
function oldest(dates: (string | null)[]): string | null {
  const d = dates.filter((x): x is string => !!x).sort();
  return d[0] ?? null;
}
