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

function Fee({ m }: { m: HistoryMove }) {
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
 *  the time (from the yearly refits) and how the fee was made up where a source gave it. */
export function TransferHistory({ moves }: { moves: HistoryMove[] }) {
  if (!moves.length) return <p className="text-sm text-muted">No moves on record.</p>;
  const total = moves.reduce((s, m) => s + (m.fee ?? 0), 0);
  const anyMercato = moves.some((m) => m.mercatoThen != null);
  return (
    <>
      <ul className="divide-y divide-line sm:hidden">
        {moves.map((m, i) => (
          <li key={i} className="py-3 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-xs text-dim">{season(m.date)} · {shortDate(m.date)}</span>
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
              {anyMercato && <th className="py-2 pr-3 text-right font-medium">Mercato then</th>}
              <th className="py-2 text-right font-medium">Fee</th>
            </tr>
          </thead>
          <tbody>
            {moves.map((m, i) => (
              <tr key={i} className="border-t border-line align-middle">
                <td className="num py-2.5 pr-3 text-muted">{season(m.date)}</td>
                <td className="py-2.5 pr-3 text-muted">{shortDate(m.date)}</td>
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
