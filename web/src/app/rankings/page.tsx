import type { Metadata } from "next";
import { Loader } from "@/components/logo";
import Link from "next/link";
import { Suspense } from "react";
import { PlayerTable } from "@/components/lists";
import { getRanking, type RankingKind } from "@/lib/data";
import { LINES, type Line } from "@/lib/format";

export const metadata: Metadata = { title: "Rankings" };

const KINDS: { key: RankingKind; label: string; blurb: string }[] = [
  { key: "top", label: "Most valuable", blurb: "Highest Mercato values." },
  { key: "under", label: "Undervalued", blurb: "Mercato values most above Transfermarkt (regulars worth €5m and up)." },
  { key: "over", label: "Overvalued", blurb: "Mercato values most below Transfermarkt (regulars worth €5m and up)." },
];

export default function RankingsPage(props: PageProps<"/rankings">) {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-10 pt-10">
      <p className="label">Rankings</p>
      <h1 className="display mt-1 text-5xl">Who&apos;s worth what</h1>
      <Suspense fallback={<Loader label="Loading rankings" />}>
        <Ranking searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Ranking({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const kind = (KINDS.find((k) => k.key === sp.kind)?.key ?? "top") as RankingKind;
  const line = (LINES.find((l) => l.key === sp.line)?.key ?? "ATT") as Line;
  const groups = LINES.find((l) => l.key === line)!.groups;
  const players = await getRanking(kind, groups);
  const link = (k: string, l: string) => `/rankings?kind=${k}&line=${l}`;

  return (
    <div className="rise">
      <div className="mt-6 flex flex-wrap gap-2">
        {KINDS.map((k) => (
          <Link key={k.key} href={link(k.key, line)}
            className={`chip ${k.key === kind ? "border-accent bg-accent text-accent-ink" : "hover:text-text"}`}>
            {k.label}
          </Link>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {LINES.map((l) => (
          <Link key={l.key} href={link(kind, l.key)}
            className={`chip ${l.key === line ? "border-text text-text" : "hover:text-text"}`}>
            {l.label}
          </Link>
        ))}
      </div>
      <p className="mt-4 text-sm text-muted">{KINDS.find((k) => k.key === kind)!.blurb}</p>
      <section className="card mt-4 p-4 sm:p-6">
        <PlayerTable players={players} rank />
      </section>
    </div>
  );
}
