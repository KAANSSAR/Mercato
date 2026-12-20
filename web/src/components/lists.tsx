"use client";
import Link from "next/link";
import { Count } from "./count";
import { useMemo, useState } from "react";
import type { PlayerCard } from "@/lib/data";
import { eur, gap, POSITION, withView } from "@/lib/format";
import { Crest, Flag, PlayerPhoto } from "./media";

export function Gap({ mercato, tm }: { mercato: number | null; tm: number | null }) {
  if (!mercato || !tm) return <span className="num text-dim">–</span>;
  const up = mercato >= tm;
  return <Count className={`num ${up ? "text-up" : "text-down"}`}>{gap(mercato, tm)}</Count>;
}

type SortKey = "age" | "rating" | "p50" | "tm" | "gap";
const SORT_VALUE: Record<SortKey, (p: PlayerCard) => number | null> = {
  age: (p) => p.age,
  rating: (p) => p.rating,
  p50: (p) => p.p50,
  tm: (p) => p.tm,
  gap: (p) => (p.p50 && p.tm ? p.p50 / p.tm : null),
};

/** One player per row: who, where, rating, Mercato value, Transfermarkt, gap. Click a
 * column heading to sort by it (again to flip); the # column keeps the original rank. */
export function PlayerTable({ players, showClub = true, rank = false, view }:
    { players: PlayerCard[]; showClub?: boolean; rank?: boolean; view?: string }) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean } | null>(null);
  const rows = useMemo(() => {
    const withRank = players.map((p, i) => ({ p, i }));
    if (!sort) return withRank;
    const val = SORT_VALUE[sort.key];
    return [...withRank].sort((a, b) => {
      const x = val(a.p), y = val(b.p);
      if (x == null) return y == null ? a.i - b.i : 1;
      if (y == null) return -1;
      return (sort.desc ? y - x : x - y) || a.i - b.i;
    });
  }, [players, sort]);
  if (!players.length) return <p className="py-6 text-sm text-muted">No players yet.</p>;

  const head = (key: SortKey, label: string, right = true) => {
    const on = sort?.key === key;
    return (
      <th className={`py-2 pr-2 font-medium ${right ? "text-right" : ""}`}
        aria-sort={on ? (sort!.desc ? "descending" : "ascending") : "none"}>
        <button type="button" onClick={() => setSort(on ? { key, desc: !sort!.desc } : { key, desc: key !== "age" })}
          className={`press label inline-flex items-center gap-1 hover:text-text ${on ? "text-text" : ""}`}>
          {label}
          <span aria-hidden className={`text-[9px] ${on ? "opacity-100" : "opacity-30"}`}>
            {on && !sort!.desc ? "▲" : "▼"}
          </span>
        </button>
      </th>
    );
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="label text-left">
            {rank && <th className="py-2 pr-2 font-medium">#</th>}
            <th className="py-2 pr-2 font-medium">Player</th>
            {head("age", "Age", false)}
            {head("rating", "Rating")}
            {head("p50", "Mercato")}
            {head("tm", "Transfermarkt")}
            {head("gap", "Gap")}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ p, i }) => (
            <tr key={p.id} className="border-t border-line transition-colors hover:bg-panel-2/60">
              {rank && <td className="num py-2.5 pr-2 text-dim">{i + 1}</td>}
              <td className="py-2.5 pr-2">
                <Link prefetch={false} href={withView(`/players/${p.id}`, view)} className="group flex items-center gap-3">
                  <PlayerPhoto src={p.photo} name={p.name} size={36} />
                  <span className="min-w-0">
                    <span className="text-link block truncate font-medium text-text">{p.name}</span>
                    <span className="flex items-center gap-1.5 text-xs text-muted">
                      <Flag code={p.flag} name={p.nation} />
                      {showClub && p.club ? (
                        <>
                          <Crest src={p.clubLogo} name={p.club} size={14} />
                          <span className="truncate">{p.club}</span>
                        </>
                      ) : (
                        <span>{p.group ? POSITION[p.group] : ""}</span>
                      )}
                    </span>
                  </span>
                </Link>
              </td>
              <td className="num py-2.5 pr-2 text-muted">{p.age ?? "–"}</td>
              <td className="num py-2.5 pr-2 text-right text-muted"><Count>{p.rating != null ? String(Math.round(p.rating)) : "–"}</Count></td>
              <td className="num py-2.5 pr-2 text-right font-semibold text-text">
                {p.lowConfidence ? <span className="text-dim" title="Too few minutes to value reliably"><Count>{eur(p.p50)}</Count>*</span> : <Count>{eur(p.p50)}</Count>}
              </td>
              <td className="num py-2.5 pr-2 text-right text-muted"><Count>{eur(p.tm)}</Count></td>
              <td className="py-2.5 text-right"><Gap mercato={p.p50} tm={p.tm} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A compact tile for grids on the home page. */
export function PlayerTile({ p }: { p: PlayerCard }) {
  return (
    <Link prefetch={false} href={`/players/${p.id}`} className="card link-card flex items-center gap-3 p-3">
      <PlayerPhoto src={p.photo} name={p.name} size={44} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{p.name}</span>
        <span className="flex items-center gap-1.5 text-xs text-muted">
          <Crest src={p.clubLogo} name={p.club ?? ""} size={14} />
          <span className="truncate">{p.club}</span>
        </span>
      </span>
      <span className="text-right">
        <Count className="num block text-base font-semibold">{eur(p.p50)}</Count>
        <span className="text-xs"><Gap mercato={p.p50} tm={p.tm} /></span>
      </span>
    </Link>
  );
}
