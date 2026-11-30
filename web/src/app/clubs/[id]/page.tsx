import type { Metadata } from "next";
import { Loader } from "@/components/logo";
import { Count } from "@/components/count";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PlayerTable } from "@/components/lists";
import { ColourLayer, KitStripe } from "@/components/colour-layer";
import { AsOf } from "@/components/as-of";
import { Crest } from "@/components/media";
import { currentClubIds, getClub, getSquad } from "@/lib/data";
import { eur, gap, LEAGUE, LINE_OF, LINES } from "@/lib/format";

// Only the best-known pages are built ahead; the rest render on their first visit and are
// cached from then on. Building every page made the build crawl, since Vercel builds in
// the US and the database is in Singapore.
const BUILD_PAGES = 20;

export async function generateStaticParams() {
  const ids = await currentClubIds(BUILD_PAGES);
  return (ids.length ? ids : [0]).map((id) => ({ id: String(id) }));
}

export async function generateMetadata(props: PageProps<"/clubs/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  const c = await getClub(Number(id));
  return c ? { title: `${c.name}: squad values` } : { title: "Club not found" };
}

export default function ClubPage(props: PageProps<"/clubs/[id]">) {
  return (
    <Suspense fallback={<Loader label="Loading club" />}>
      <ClubView params={props.params} />
    </Suspense>
  );
}

async function ClubView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cid = Number(id);
  if (!Number.isInteger(cid)) notFound();
  const [club, squad] = await Promise.all([getClub(cid), getSquad(cid)]);
  if (!club) notFound();

  const total = squad.reduce((s, p) => s + (p.p50 ?? 0), 0);
  const totalTm = squad.reduce((s, p) => s + (p.tm ?? 0), 0);
  const byLine = LINES.map((l) => ({
    ...l,
    players: squad.filter((p) => p.group && LINE_OF[p.group] === l.key),
  }));

  return (
    <div className="rise relative isolate">
      {/* the club's two colours, primary into secondary */}
      <ColourLayer top={club.colours} />
      <div className="mx-auto max-w-6xl px-5 pb-10 pt-10">
        <section className="card relative flex flex-col gap-6 overflow-hidden p-6 pt-7 sm:flex-row sm:items-center">
          <KitStripe colours={club.colours} className="absolute inset-x-0 top-0" />
          <Crest src={club.logo} name={club.name} size={88} />
          <div className="min-w-0 flex-1">
            <p className="label">{club.league ? LEAGUE[club.league] ?? club.league : "Club"}</p>
            <h1 className="display mt-1 text-5xl sm:text-6xl">{club.name}</h1>
          </div>
          <div className="grid grid-cols-3 gap-6 text-right sm:text-left">
            <div>
              <p className="label">Squad value</p>
              <p className="num mt-1 text-2xl font-semibold"><Count>{eur(total)}</Count></p>
            </div>
            <div>
              <p className="label">Transfermarkt</p>
              <p className="num mt-1 text-2xl text-muted"><Count>{eur(totalTm)}</Count></p>
              <p className="num text-xs text-muted"><Count>{gap(total, totalTm)}</Count></p>
            </div>
            <div>
              <p className="label">GFR rating</p>
              <p className="num mt-1 text-2xl"><Count>{club.gfrRating?.toFixed(1) ?? "–"}</Count></p>
              {club.gfrRank && <p className="num text-xs text-muted">#{club.gfrRank} in the world</p>}
            </div>
          </div>
        </section>

        <AsOf className="mt-4 px-1" items={[
          { label: "Squad", date: club.squadAsOf },
          { label: "Values", date: club.valuedAt },
          { label: "GFR rating", date: club.gfrAsOf },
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
              <PlayerTable players={l.players} showClub={false} />
            </div>
          </section>
        ))}
        {!squad.length && <p className="mt-8 text-muted">No squad data yet.</p>}
        <p className="mt-6 text-xs text-dim">* Low confidence: too few recent minutes to value reliably.</p>
      </div>
    </div>
  );
}
