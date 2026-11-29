import Link from "next/link";
import type { PlayerCard } from "@/lib/data";
import { eur, gap, POSITION } from "@/lib/format";
import { Crest, Flag, PlayerPhoto } from "./media";

export function Gap({ mercato, tm }: { mercato: number | null; tm: number | null }) {
  if (!mercato || !tm) return <span className="num text-dim">–</span>;
  const up = mercato >= tm;
  return <span className={`num ${up ? "text-up" : "text-down"}`}>{gap(mercato, tm)}</span>;
}

/** One player per row: who, where, rating, Mercato value, Transfermarkt, gap. */
export function PlayerTable({ players, showClub = true, rank = false }:
    { players: PlayerCard[]; showClub?: boolean; rank?: boolean }) {
  if (!players.length) return <p className="py-6 text-sm text-muted">No players yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="label text-left">
            {rank && <th className="py-2 pr-2 font-medium">#</th>}
            <th className="py-2 pr-2 font-medium">Player</th>
            <th className="py-2 pr-2 font-medium">Age</th>
            <th className="py-2 pr-2 text-right font-medium">Rating</th>
            <th className="py-2 pr-2 text-right font-medium">Mercato</th>
            <th className="py-2 pr-2 text-right font-medium">Transfermarkt</th>
            <th className="py-2 text-right font-medium">Gap</th>
          </tr>
        </thead>
        <tbody>
          {players.map((p, i) => (
            <tr key={p.id} className="border-t border-line hover:bg-panel-2/60">
              {rank && <td className="num py-2.5 pr-2 text-dim">{i + 1}</td>}
              <td className="py-2.5 pr-2">
                <Link href={`/players/${p.id}`} className="flex items-center gap-3">
                  <PlayerPhoto src={p.photo} name={p.name} size={36} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-text">{p.name}</span>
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
              <td className="num py-2.5 pr-2 text-right text-muted">{p.rating != null ? Math.round(p.rating) : "–"}</td>
              <td className="num py-2.5 pr-2 text-right font-semibold text-text">
                {p.lowConfidence ? <span className="text-dim" title="Too few minutes to value reliably">{eur(p.p50)}*</span> : eur(p.p50)}
              </td>
              <td className="num py-2.5 pr-2 text-right text-muted">{eur(p.tm)}</td>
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
    <Link href={`/players/${p.id}`} className="card flex items-center gap-3 p-3 transition hover:border-dim">
      <PlayerPhoto src={p.photo} name={p.name} size={44} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{p.name}</span>
        <span className="flex items-center gap-1.5 text-xs text-muted">
          <Crest src={p.clubLogo} name={p.club ?? ""} size={14} />
          <span className="truncate">{p.club}</span>
        </span>
      </span>
      <span className="text-right">
        <span className="num block text-base font-semibold">{eur(p.p50)}</span>
        <span className="text-xs"><Gap mercato={p.p50} tm={p.tm} /></span>
      </span>
    </Link>
  );
}
