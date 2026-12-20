import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Loader } from "@/components/logo";
import { MoveTable, RumourTable } from "@/components/transfers";
import { getMoves, getRumours, PROBABILITIES, type Probability } from "@/lib/data";
import { LEAGUE } from "@/lib/format";

export const metadata: Metadata = {
  title: "Transfers",
  description: "Transfer rumours from across Europe's top five leagues, with each reported fee next to the player's Mercato value.",
};

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const LEAGUES = Object.entries(LEAGUE);

export default function TransfersPage(props: PageProps<"/transfers">) {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-10 pt-10">
      <p className="label">Transfers</p>
      <h1 className="display mt-1 text-5xl">Who&apos;s going where</h1>
      <Suspense fallback={<Loader label="Loading transfers" />}>
        <Transfers searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

function href(base: Record<string, string | null>, change: Record<string, string | null>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...change })) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `/transfers?${s}` : "/transfers";
}

async function Transfers({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const tab = one(sp.tab) === "done" ? "done" : "rumours";
  const league = LEAGUE[one(sp.league) ?? ""] ? one(sp.league)! : null;
  const prob = PROBABILITIES.includes(one(sp.chance) as Probability) ? (one(sp.chance) as Probability) : null;
  const sort = one(sp.sort) === "fee" ? "fee" : "recent";
  const base = { tab: tab === "done" ? "done" : null, league, chance: prob, sort: sort === "fee" ? "fee" : null };
  const chip = (on: boolean) => `chip ${on ? "border-text text-text" : "hover:text-text"}`;

  return (
    <div className="rise">
      <nav className="mt-6 flex flex-wrap gap-1 border-b border-line">
        {([["rumours", "Rumours"], ["done", "Done deals"]] as const).map(([k, label]) => (
          <Link prefetch={false} key={k} href={href({ league }, { tab: k === "done" ? "done" : null })}
            className={`tab -mb-px border-b-2 px-4 py-2.5 text-sm font-medium ${k === tab ? "border-accent text-text" : "border-transparent text-muted hover:text-text"}`}>
            {label}
          </Link>
        ))}
      </nav>

      <div className="mt-6 flex flex-wrap gap-2">
        <Link prefetch={false} href={href(base, { league: null })} className={chip(!league)}>All leagues</Link>
        {LEAGUES.map(([k, name]) => (
          <Link prefetch={false} key={k} href={href(base, { league: k })} className={chip(league === k)}>{name}</Link>
        ))}
      </div>

      {tab === "rumours" ? (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link prefetch={false} href={href(base, { chance: null })} className={chip(!prob)}>Any chance</Link>
            {PROBABILITIES.map((p) => (
              <Link prefetch={false} key={p} href={href(base, { chance: p })} className={chip(prob === p)}>{p}</Link>
            ))}
            <span className="mx-1 hidden w-px bg-line sm:block" />
            <Link prefetch={false} href={href(base, { sort: null })} className={chip(sort === "recent")}>Newest</Link>
            <Link prefetch={false} href={href(base, { sort: "fee" })} className={chip(sort === "fee")}>Biggest fee</Link>
          </div>
          <p className="mt-4 max-w-3xl text-sm text-muted">
            Moves reported in the last 90 days, read from football news by AI and matched to our players.
            The chance comes from how far the reports say a move has got and how many outlets agree.
            Each fee sits next to the player&apos;s Mercato value, so you can see who&apos;d be paying over the odds.
          </p>
          <section className="card mt-4 p-4 sm:p-6">
            <RumourTable rumours={await getRumours({ probability: prob, league, sort })} />
          </section>
        </>
      ) : (
        <>
          <p className="mt-4 max-w-3xl text-sm text-muted">
            Moves the daily squad lists show, with the fee when the news reported one, and signings
            reported as done that the squad lists haven&apos;t caught up with yet.
          </p>
          <section className="card mt-4 p-4 sm:p-6">
            <MoveTable moves={await getMoves(league)} />
          </section>
        </>
      )}
    </div>
  );
}
