import Link from "next/link";
import { Crest, PlayerPhoto } from "@/components/media";
import type { DealTerms, Move, Probability, Rumour } from "@/lib/data";
import { eur, POSITION, shortDate } from "@/lib/format";

const CHANCE: Record<Probability, string> = {
  Done: "bg-accent text-accent-ink",
  Imminent: "bg-up/20 text-up",
  High: "bg-up/10 text-up",
  Medium: "bg-warn/15 text-warn",
  Low: "bg-panel-2 text-muted",
};

export function Chance({ p }: { p: Probability }) {
  return <span className={`num inline-block rounded-full px-2.5 py-0.5 text-xs ${CHANCE[p]}`}>{p}</span>;
}

/** The reported fee against Mercato's value: above it, a club would be paying over the odds. */
function FeeVsValue({ fee, value }: { fee: number | null; value: number | null }) {
  if (!fee || !value) return null;
  const g = fee / value - 1;
  if (Math.abs(g) < 0.05) return <span className="text-xs text-muted">about Mercato value</span>;
  return (
    <span className={`num text-xs ${g > 0 ? "text-down" : "text-up"}`}>
      {g > 0 ? "+" : "−"}{Math.round(Math.abs(g) * 100)}% vs Mercato
    </span>
  );
}

export function Club({ side, fallback }: { side: { id: number | null; name: string | null; logo: string | null }; fallback: string }) {
  if (!side.name) return <span className="text-dim">{fallback}</span>;
  const inner = (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <Crest src={side.logo} name={side.name} size={16} />
      <span className="max-w-[150px] truncate">{side.name}</span>
    </span>
  );
  return side.id ? <Link prefetch={false} href={`/clubs/${side.id}`} className="text-link min-w-0">{inner}</Link> : inner;
}

function Who({ id, name, photo, group, age }:
    { id: number | null; name: string; photo: string | null; group: string | null; age: number | null }) {
  const body = (
    <span className="flex items-center gap-3">
      <PlayerPhoto src={photo} name={name} size={36} />
      <span className="min-w-0">
        <span className={`block truncate font-medium text-text ${id ? "text-link" : ""}`}>{name}</span>
        <span className="text-xs text-muted">
          {[group ? POSITION[group] : null, age != null ? `${age}` : null].filter(Boolean).join(" · ") || "Not in our top five data"}
        </span>
      </span>
    </span>
  );
  return id ? <Link prefetch={false} href={`/players/${id}`} className="group">{body}</Link> : body;
}

export function RumourTable({ rumours }: { rumours: Rumour[] }) {
  if (!rumours.length) return <p className="py-6 text-sm text-muted">No rumours here yet. The feeds are read every four hours.</p>;
  return (
    <>
    <ul className="divide-y divide-line sm:hidden">
      {rumours.map((r, i) => (
        <li key={i} className="py-3">
          <div className="flex items-start justify-between gap-3">
            <Who id={r.playerId} name={r.player} photo={r.photo} group={r.group} age={r.age} />
            <Chance p={r.probability} />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 pl-12 text-sm">
            <Club side={r.from} fallback="?" /><span className="text-dim">→</span><Club side={r.to} fallback="Unnamed club" />
            {r.kind === "loan" && <span className="chip flex-none px-2 py-0 text-[11px]">Loan</span>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 pl-12 text-xs text-muted">
            {r.fee && <span className="num text-text">{eur(r.fee)}</span>}
            <FeeVsValue fee={r.fee} value={r.value} />
            <a href={r.url} target="_blank" rel="noopener noreferrer nofollow" className="text-link">
              {r.outlets.length} outlet{r.outlets.length === 1 ? "" : "s"} · {shortDate(r.lastSeen)} ↗
            </a>
          </div>
        </li>
      ))}
    </ul>
    <div className="hidden overflow-x-auto sm:block">
      <table className="w-full min-w-[860px] text-sm">
        <thead>
          <tr className="label text-left">
            <th className="py-2 pr-3 font-medium">Player</th>
            <th className="py-2 pr-3 font-medium">From → To</th>
            <th className="py-2 pr-3 text-right font-medium">Reported fee</th>
            <th className="py-2 pr-3 text-right font-medium">Mercato</th>
            <th className="py-2 pr-3 font-medium">Chance</th>
            <th className="py-2 pr-3 font-medium">Reported by</th>
            <th className="py-2 text-right font-medium">Latest</th>
          </tr>
        </thead>
        <tbody>
          {rumours.map((r, i) => (
            <tr key={i} className="border-t border-line align-middle transition-colors hover:bg-panel-2/60">
              <td className="py-2.5 pr-3"><Who id={r.playerId} name={r.player} photo={r.photo} group={r.group} age={r.age} /></td>
              <td className="py-2.5 pr-3">
                <div className="flex items-center gap-2">
                  <Club side={r.from} fallback="?" />
                  <span className="text-dim">→</span>
                  <Club side={r.to} fallback="Unnamed club" />
                  {r.kind === "loan" && <span className="chip flex-none px-2 py-0 text-[11px]">Loan</span>}
                  {r.kind === "free" && <span className="chip flex-none px-2 py-0 text-[11px]">Free</span>}
                </div>
              </td>
              <td className="num py-2.5 pr-3 text-right">
                <span className="block text-text">{r.fee ? eur(r.fee) : "–"}</span>
                <FeeVsValue fee={r.fee} value={r.value} />
              </td>
              <td className="num py-2.5 pr-3 text-right text-muted">{eur(r.value)}</td>
              <td className="py-2.5 pr-3"><Chance p={r.probability} /></td>
              <td className="py-2.5 pr-3 text-xs text-muted">
                <span className="block max-w-[200px] truncate" title={r.outlets.join(", ")}>{r.outlets.join(", ")}</span>
                <span className="text-dim">{r.reports} report{r.reports === 1 ? "" : "s"}</span>
              </td>
              <td className="py-2.5 text-right text-xs">
                <a href={r.url} target="_blank" rel="noopener noreferrer nofollow" className="text-link text-muted">
                  {shortDate(r.lastSeen)} ↗
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

const SOURCE: Record<string, string> = {
  filing: "stock market filing", club: "club statement", reporter: "reported", news: "reported",
  transfermarkt: "Transfermarkt",
};

/** The fee's make-up: fixed part, add-ons, payment years and sell-on, and where it's from. */
export function FeeSplit({ t }: { t: DealTerms }) {
  const bits = [
    `${eur(t.fixed)} fixed` + (t.addons ? ` + ${eur(t.addons)}${t.addonsKind === "difficult" ? " hard" : ""} add-ons` : ""),
    t.years && t.years > 1 ? `over ${Math.round(t.years)} yrs` : null,
    t.sellOn ? `${Math.round(t.sellOn)}% sell-on` : null,
  ].filter(Boolean);
  const from = t.sourceKind === "reporter" && t.sourceName ? t.sourceName : SOURCE[t.sourceKind] ?? "reported";
  return (
    <span className="block text-xs text-muted">
      {bits.join(", ")}
      <span className="block text-dim">
        {t.url ? <a href={t.url} target="_blank" rel="noreferrer" className="hover:text-text">{from} ↗</a> : from}
      </span>
    </span>
  );
}

export function MoveTable({ moves }: { moves: Move[] }) {
  if (!moves.length) {
    return <p className="py-6 text-sm text-muted">No moves yet. They show up as soon as a club&apos;s squad list changes, so the January window will fill this.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead>
          <tr className="label text-left">
            <th className="py-2 pr-3 font-medium">Player</th>
            <th className="py-2 pr-3 font-medium">From → To</th>
            <th className="py-2 pr-3 text-right font-medium">Fee</th>
            <th className="py-2 pr-3 text-right font-medium">Mercato</th>
            <th className="py-2 pr-3 text-right font-medium">Transfermarkt</th>
            <th className="py-2 text-right font-medium">Date</th>
          </tr>
        </thead>
        <tbody>
          {moves.map((m, i) => (
            <tr key={i} className="border-t border-line align-middle transition-colors hover:bg-panel-2/60">
              <td className="py-2.5 pr-3"><Who id={m.playerId} name={m.player} photo={m.photo} group={m.group} age={m.age} /></td>
              <td className="py-2.5 pr-3">
                <div className="flex items-center gap-2">
                  <Club side={m.from} fallback="Outside the top five" />
                  <span className="text-dim">→</span>
                  <Club side={m.to} fallback="Outside the top five" />
                </div>
              </td>
              <td className="num py-2.5 pr-3 text-right">
                <span className="block text-text">{m.fee ? eur(m.fee) : "Undisclosed"}</span>
                {m.terms ? <FeeSplit t={m.terms} /> : <FeeVsValue fee={m.fee} value={m.value} />}
              </td>
              <td className="num py-2.5 pr-3 text-right text-muted">{eur(m.value)}</td>
              <td className="num py-2.5 pr-3 text-right text-muted">{eur(m.tm)}</td>
              <td className="py-2.5 text-right text-xs text-muted">
                {shortDate(m.date)}
                <span className="block text-dim">{m.source === "squads" ? "squad lists" : "reported done"}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A player's page: the moves he's being linked with. */
export function TransferTalk({ rumours }: { rumours: Rumour[] }) {
  if (!rumours.length) return null;
  return (
    <section className="card mt-6 p-6">
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <p className="label">Transfer talk</p>
          <h2 className="mt-1 text-xl font-semibold">Where he&apos;s being linked</h2>
        </div>
        <Link prefetch={false} href="/transfers" className="text-link text-sm text-muted">All rumours</Link>
      </div>
      <ul className="mt-4 divide-y divide-line">
        {rumours.map((r, i) => (
          <li key={i} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              <span className="text-dim">→</span>
              <Club side={r.to} fallback={r.kind === "extension" ? "New contract" : "Unnamed club"} />
              {r.kind === "loan" && <span className="chip px-2 py-0 text-[11px]">Loan</span>}
            </span>
            <span className="flex items-center gap-4">
              {r.fee && <span className="num">{eur(r.fee)} <FeeVsValue fee={r.fee} value={r.value} /></span>}
              <Chance p={r.probability} />
              <a href={r.url} target="_blank" rel="noopener noreferrer nofollow" className="text-link text-xs text-muted">
                {r.outlets.length} outlet{r.outlets.length === 1 ? "" : "s"} · {shortDate(r.lastSeen)} ↗
              </a>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-dim">Read from football news by AI. A rumour isn&apos;t a fact: the chance shows how far reports say it has got.</p>
    </section>
  );
}
