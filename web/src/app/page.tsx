import Link from "next/link";
import { Suspense } from "react";
import { PlayerTile } from "@/components/lists";
import { HeroBackdrop } from "@/components/hero-backdrop";
import { MercatoNumbers } from "@/components/mercato-numbers";
import { SearchBox } from "@/components/search-box";
import { Ticker } from "@/components/ticker";
import { getRanking } from "@/lib/data";

const ALL = ["ST", "W", "AM", "CM", "DM", "CB", "FB", "GK"];

export default function Home() {
  return (
    <>
    <div className="relative isolate">
      <HeroBackdrop />
      <section className="stagger mx-auto flex min-h-[78vh] max-w-6xl flex-col justify-center px-5 pb-20 pt-16 sm:pt-24">
        <p className="label text-accent">Mercato · Europe&apos;s top five leagues</p>
        <h1 className="display mt-4 max-w-4xl text-6xl sm:text-8xl">
          What is a footballer actually worth?
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-muted">
          A fair value for every player, worked out from how he plays, with a range, the reasons
          behind it, and Transfermarkt alongside for comparison.
        </p>
        <div className="mt-8 max-w-xl">
          <SearchBox big placeholder="Try Yamal, Real Madrid or Spain" />
        </div>
      </section>
    </div>
    <Suspense fallback={<div className="h-11 border-y border-line" />}>
      <Ticker />
    </Suspense>
    <div className="mx-auto mt-12 max-w-6xl px-5 pb-10">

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
      </section>

      <Suspense fallback={null}>
        <MercatoNumbers />
      </Suspense>
    </div>
    </>
  );
}

async function Lists() {
  const [top, underAtt, underMid] = await Promise.all([
    getRanking("top", ALL, 12),
    getRanking("under", ["ST", "W"], 4),
    getRanking("under", ["AM", "CM", "DM"], 4),
  ]);
  return (
    <div className="rise">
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
    </div>
  );
}
