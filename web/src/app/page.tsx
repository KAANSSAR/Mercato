import Link from "next/link";
import { Suspense } from "react";
import { PlayerTile } from "@/components/lists";
import { getRanking } from "@/lib/data";

const ALL = ["ST", "W", "AM", "CM", "DM", "CB", "FB", "GK"];

export default function Home() {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-10">
      <section className="pb-12 pt-16 sm:pt-24">
        <p className="label text-accent">Mercato · Europe&apos;s top five leagues</p>
        <h1 className="display mt-4 max-w-4xl text-6xl sm:text-8xl">
          What is a footballer actually worth?
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-muted">
          A fair value for every player, worked out from how he plays, with a range, the reasons
          behind it, and Transfermarkt alongside for comparison.
        </p>
        <form action="/search" className="mt-8 flex max-w-xl gap-2">
          <input name="q" type="search" placeholder="Try Yamal, Saka or Bayern" aria-label="Search players or clubs"
            className="flex-1 rounded-full border border-line bg-panel px-5 py-3 text-text placeholder:text-dim focus:border-accent focus:outline-none" />
          <button className="rounded-full bg-accent px-6 py-3 font-semibold text-accent-ink">Search</button>
        </form>
      </section>

      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Lists />
      </Suspense>

      <section id="method" className="mt-20 scroll-mt-24">
        <p className="label">How it works</p>
        <h2 className="display mt-2 text-4xl">From the pitch to a price</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {[
            ["1 · Rating", "How well he plays for his position, 0 to 100: goals and assists per 90 weighted for match difficulty and league, his team's results with him on the pitch, his minutes, and the level he plays at."],
            ["2 · Projection", "How that rating is likely to move over every season he has left, learned from ten years of players at every age. Good seasons partly fade, young players improve, older ones decline."],
            ["3 · Price", "Players are ranked within their line and priced on the market's own price list. Transfermarkt sets only the euro scale, never one player's value."],
          ].map(([t, d]) => (
            <div key={t} className="card p-6">
              <h3 className="font-semibold">{t}</h3>
              <p className="mt-2 text-sm text-muted">{d}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm text-dim">
          Tested honestly: a year back, the players Mercato rated furthest above Transfermarkt
          went on to rise about 25% more in Transfermarkt&apos;s eyes than the ones it rated furthest below.
        </p>
      </section>
    </div>
  );
}

async function Lists() {
  const [top, underAtt, underMid] = await Promise.all([
    getRanking("top", ALL, 12),
    getRanking("under", ["ST", "W"], 4),
    getRanking("under", ["AM", "CM", "DM"], 4),
  ]);
  return (
    <>
      <section>
        <div className="flex items-baseline justify-between">
          <h2 className="display text-3xl">Most valuable</h2>
          <Link href="/rankings" className="text-sm text-muted hover:text-text">Full rankings →</Link>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {top.map((p) => <PlayerTile key={p.id} p={p} />)}
        </div>
        {!top.length && <p className="text-muted">Values are on their way.</p>}
      </section>

      <section className="mt-14">
        <div className="flex items-baseline justify-between">
          <h2 className="display text-3xl">Undervalued by the market</h2>
          <Link href="/rankings?kind=under" className="text-sm text-muted hover:text-text">See all →</Link>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[...underAtt, ...underMid].map((p) => <PlayerTile key={p.id} p={p} />)}
        </div>
      </section>
    </>
  );
}
