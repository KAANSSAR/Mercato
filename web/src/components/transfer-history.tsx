import { Club, FeeSplit } from "@/components/transfers";
import type { HistoryMove } from "@/lib/data";
import { eur, shortDate } from "@/lib/format";

const KIND: Record<string, string> = { loan: "Loan", end_of_loan: "End of loan", free: "Free transfer" };

/** "26/27": the season a move counts towards (a January move belongs to the season it's in). */
function season(d: string) {
  const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7));
  const start = m >= 7 ? y : y - 1;
  return `${String(start).slice(2)}/${String(start + 1).slice(2)}`;
}

// a club's youth or reserve side: "Sheff Utd U18", "Bordeaux Yth.", "G. Bordeaux B", "Barça Atlètic"
const YOUTH = /\b(U-?\d{2}|Sub-?\d{2}|Yth\.?|Youth|Jgd\.?|Jugend|B|II|Reserves?|Academy|Juniors?|Juvenil\w*|Primavera|Atl[eè]tic)$/i;

type Row = HistoryMove & { first?: string };

/** Runs of moves up through a club's youth sides (no fee, not loans) shown as one academy line. */
function foldYouth(moves: HistoryMove[]): Row[] {
  const out: Row[] = [];
  let run: HistoryMove[] = [];
  const flush = () => {
    if (run.length > 1) {
      const newest = run[0], oldest = run[run.length - 1];
      out.push({ ...newest, from: oldest.from, kind: "academy", first: oldest.date, tmValue: null, mercatoThen: null });
    } else out.push(...run);
    run = [];
  };
  for (const m of moves) {
    const youth = !m.fee && m.kind !== "loan" && m.kind !== "end_of_loan" && YOUTH.test((m.from.name ?? "").trim());
    if (youth) run.push(m);
    else { flush(); out.push(m); }
  }
  flush();
  return out;
}

const seasons = (m: Row) => (m.first ? `${season(m.first)}–${season(m.date)}` : season(m.date));
const when = (m: Row) => (m.first ? `${m.first.slice(0, 4)}–${m.date.slice(0, 4)}` : shortDate(m.date));

function Fee({ m }: { m: HistoryMove }) {
  if (m.kind === "academy") return <span className="block text-muted">Academy</span>;
  return (
    <>
      <span className="block text-text">
        {m.fee ? eur(m.fee) : m.kind && KIND[m.kind] ? KIND[m.kind] : m.kind === "transfer" ? "Undisclosed" : "–"}
      </span>
      {m.terms && <FeeSplit t={m.terms} />}
    </>
  );
}

/** Every move, newest first, like a transfer history on Transfermarkt, plus Mercato's value at
 *  the fair price at the time (our yearly refit blended with Transfermarkt's value) and how the fee was made up where a source gave it. */
export function TransferHistory({ moves: all }: { moves: HistoryMove[] }) {
  if (!all.length) return <p className="text-sm text-muted">No moves on record.</p>;
  const moves = foldYouth(all);
  const total = moves.reduce((s, m) => s + (m.fee ?? 0), 0);
  const anyMercato = moves.some((m) => m.mercatoThen != null);
  return (
    <>
      <ul className="divide-y divide-line sm:hidden">
        {moves.map((m, i) => (
          <li key={i} className="py-3 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-xs text-dim">{seasons(m)} · {when(m)}</span>
              <span className="num text-right"><Fee m={m} /></span>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <Club side={m.from} fallback="Unknown" /><span className="text-dim">→</span><Club side={m.to} fallback="Unknown" />
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="label text-left">
              <th className="py-2 pr-3 font-medium">Season</th>
              <th className="py-2 pr-3 font-medium">Date</th>
              <th className="py-2 pr-3 font-medium">Left</th>
              <th className="py-2 pr-3 font-medium">Joined</th>
              <th className="py-2 pr-3 text-right font-medium">Transfermarkt</th>
              {anyMercato && <th className="py-2 pr-3 text-right font-medium">Fair price then</th>}
              <th className="py-2 text-right font-medium">Fee</th>
            </tr>
          </thead>
          <tbody>
            {moves.map((m, i) => (
              <tr key={i} className="border-t border-line align-middle">
                <td className="num whitespace-nowrap py-2.5 pr-3 text-muted">{seasons(m)}</td>
                <td className="whitespace-nowrap py-2.5 pr-3 text-muted">{when(m)}</td>
                <td className="py-2.5 pr-3"><Club side={m.from} fallback="Unknown" /></td>
                <td className="py-2.5 pr-3"><Club side={m.to} fallback="Unknown" /></td>
                <td className="num py-2.5 pr-3 text-right text-muted">{m.tmValue ? eur(m.tmValue) : "–"}</td>
                {anyMercato && <td className="num py-2.5 pr-3 text-right text-muted">{m.mercatoThen ? eur(m.mercatoThen) : "–"}</td>}
                <td className="num py-2.5 text-right"><Fee m={m} /></td>
              </tr>
            ))}
          </tbody>
          {total > 0 && (
            <tfoot>
              <tr className="border-t border-line">
                <td colSpan={anyMercato ? 6 : 5} className="label py-2.5 pr-3 text-right">Total transfer fees</td>
                <td className="num py-2.5 text-right">{eur(total)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </>
  );
}
