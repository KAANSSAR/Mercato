import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PlayerTable } from "@/components/lists";
import { Loader } from "@/components/logo";
import { Crest } from "@/components/media";
import { asView, getFifaRanking, getGfrClubs, getGfrLeagues, getRanking, type RankingKind, type View } from "@/lib/data";
import { LINES, shortDate, type Line } from "@/lib/format";

export const metadata: Metadata = { title: "Rankings" };

type Board = "players" | "clubs" | "leagues" | "countries";
const BOARDS: { key: Board; label: string }[] = [
  { key: "players", label: "Players" },
  { key: "clubs", label: "Clubs" },
  { key: "leagues", label: "Leagues" },
  { key: "countries", label: "Countries" },
];

const KINDS: { key: RankingKind; label: string; blurb: string }[] = [
  { key: "top", label: "Most valuable", blurb: "Highest Mercato values." },
  { key: "under", label: "Undervalued", blurb: "Performance value most above Transfermarkt (regulars worth €5m and up). Performance value leaves out the league, club and market terms: in the backtest, its gap is what told you where a price was heading." },
  { key: "over", label: "Overvalued", blurb: "Performance value most below Transfermarkt (regulars worth €5m and up)." },
];

// GFR's country slugs for the club filter
const CLUB_COUNTRIES = [
  { key: "all", label: "World" }, { key: "england", label: "England" }, { key: "spain", label: "Spain" },
  { key: "italy", label: "Italy" }, { key: "germany", label: "Germany" }, { key: "france", label: "France" },
];

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const titleCase = (s: string) => s.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export default function RankingsPage(props: PageProps<"/rankings">) {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-10 pt-10">
      <p className="label">Rankings</p>
      <h1 className="display mt-1 text-5xl">Who&apos;s on top</h1>
      <Suspense fallback={<Loader label="Loading rankings" />}>
        <Rankings searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Rankings({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const board = (BOARDS.find((b) => b.key === one(sp.board))?.key ?? "players") as Board;
  return (
    <div className="rise">
      <nav className="mt-6 flex flex-wrap gap-1 border-b border-line">
        {BOARDS.map((b) => (
          <Link prefetch={false} key={b.key} href={b.key === "players" ? "/rankings" : `/rankings?board=${b.key}`}
            className={`tab -mb-px border-b-2 px-4 py-2.5 text-sm font-medium ${b.key === board ? "border-accent text-text" : "border-transparent text-muted hover:text-text"}`}>
            {b.label}
          </Link>
        ))}
      </nav>
      {board === "players" && <Players sp={sp} />}
      {board === "clubs" && <Clubs sp={sp} />}
      {board === "leagues" && <Leagues />}
      {board === "countries" && <Countries />}
    </div>
  );
}

async function Players({ sp }: { sp: Awaited<SP> }) {
  const kind = (KINDS.find((k) => k.key === one(sp.kind))?.key ?? "top") as RankingKind;
  const line = (LINES.find((l) => l.key === one(sp.line))?.key ?? "ATT") as Line;
  const groups = LINES.find((l) => l.key === line)!.groups;
  const view: View = asView(one(sp.value));
  const players = await getRanking(kind, groups, 50, view);
  const link = (k: string, l: string, v: View = view) =>
    `/rankings?kind=${k}&line=${l}${k === "top" && v === "performance" ? "&value=performance" : ""}`;
  return (
    <>
      <div className="mt-6 flex flex-wrap gap-2">
        {KINDS.map((k) => (
          <Link prefetch={false} key={k.key} href={link(k.key, line)}
            className={`chip ${k.key === kind ? "border-accent bg-accent text-accent-ink" : "hover:text-text"}`}>
            {k.label}
          </Link>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {LINES.map((l) => (
          <Link prefetch={false} key={l.key} href={link(kind, l.key)}
            className={`chip ${l.key === line ? "border-text text-text" : "hover:text-text"}`}>
            {l.label}
          </Link>
        ))}
      </div>
      {kind === "top" && (
        <div className="mt-3 flex flex-wrap gap-2">
          {(["transfer", "performance"] as View[]).map((v) => (
            <Link prefetch={false} key={v} href={link(kind, line, v)} scroll={false}
              className={`chip ${v === view ? "border-text text-text" : "hover:text-text"}`}>
              {v === "transfer" ? "Transfer value" : "Performance value"}
            </Link>
          ))}
        </div>
      )}
      <p className="mt-4 text-sm text-muted">{KINDS.find((k) => k.key === kind)!.blurb}</p>
      <section className="card mt-4 p-4 sm:p-6">
        <PlayerTable players={players} rank view={view} />
      </section>
    </>
  );
}

function Source({ what, asOf }: { what: string; asOf: string | null }) {
  return (
    <p className="mt-4 text-sm text-muted">
      {what}{asOf && <> As of {shortDate(asOf)}.</>}
    </p>
  );
}

function RatingBar({ value, max }: { value: number; max: number }) {
  return (
    <div className="hidden h-1.5 w-32 overflow-hidden rounded-full bg-panel-2 sm:block">
      <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(2, (value / max) * 100)}%` }} />
    </div>
  );
}

async function Clubs({ sp }: { sp: Awaited<SP> }) {
  const country = CLUB_COUNTRIES.find((c) => c.key === one(sp.country))?.key ?? "all";
  // 100 at a time; "Show more" adds the next 100 (capped so one page never gets silly)
  const shown = Math.min(1000, Math.max(100, Math.round(Number(one(sp.show)) / 100) * 100 || 100));
  const { rows: all, asOf } = await getGfrClubs(country === "all" ? null : country, shown + 1);
  const more = all.length > shown && shown < 1000;
  const rows = all.slice(0, shown);
  const max = rows[0]?.rating ?? 100;
  const base = country === "all" ? "/rankings?board=clubs" : `/rankings?board=clubs&country=${country}`;
  return (
    <>
      <div className="mt-6 flex flex-wrap gap-2">
        {CLUB_COUNTRIES.map((c) => (
          <Link prefetch={false} key={c.key} href={c.key === "all" ? "/rankings?board=clubs" : `/rankings?board=clubs&country=${c.key}`}
            className={`chip ${c.key === country ? "border-text text-text" : "hover:text-text"}`}>
            {c.label}
          </Link>
        ))}
      </div>
      <Source what="Club strength from Global Football Rankings: 50 is the world average club. Clubs in Europe's top five link to their Mercato page." asOf={asOf} />
      <section className="card mt-4 overflow-x-auto p-4 sm:p-6">
        <table className="w-full min-w-[520px] text-sm">
          <thead><tr className="label text-left">
            <th className="py-2 pr-2 font-medium">#</th><th className="py-2 pr-2 font-medium">Club</th>
            <th className="py-2 pr-2 font-medium">Country</th><th className="py-2 pr-2 text-right font-medium">Rating</th><th className="py-2" />
          </tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={`${c.country}-${c.name}`} className="border-t border-line transition-colors hover:bg-panel-2/60">
                <td className="num py-2.5 pr-2 text-dim">{c.rank}</td>
                <td className="py-2.5 pr-2">
                  {c.clubId ? (
                    <Link prefetch={false} href={`/clubs/${c.clubId}`} className="flex items-center gap-3 font-medium hover:text-accent">
                      <Crest src={c.logo} name={c.name} size={24} />{c.name}
                    </Link>
                  ) : <span className="flex items-center gap-3 text-muted"><span className="inline-block w-6" />{c.name}</span>}
                </td>
                <td className="py-2.5 pr-2 text-muted">{titleCase(c.country)}</td>
                <td className="num py-2.5 pr-2 text-right font-semibold">{c.rating.toFixed(1)}</td>
                <td className="py-2.5"><RatingBar value={c.rating} max={max} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="py-6 text-sm text-muted">No club ratings yet.</p>}
        {more && (
          <div className="mt-4 flex justify-center">
            <Link prefetch={false} href={`${base}&show=${shown + 100}`} scroll={false} className="chip press px-4 py-2 hover:text-text">
              Show 100 more
            </Link>
          </div>
        )}
      </section>
    </>
  );
}

async function Leagues() {
  const { rows, asOf } = await getGfrLeagues(60);
  const max = rows[0]?.rating ?? 100;
  return (
    <>
      <Source what="League strength from Global Football Rankings: the average strength of each league's clubs. Mercato covers the five highlighted." asOf={asOf} />
      <section className="card mt-4 overflow-x-auto p-4 sm:p-6">
        <table className="w-full min-w-[520px] text-sm">
          <thead><tr className="label text-left">
            <th className="py-2 pr-2 font-medium">#</th><th className="py-2 pr-2 font-medium">League</th>
            <th className="py-2 pr-2 font-medium">Country</th><th className="py-2 pr-2 text-right font-medium">Rating</th><th className="py-2" />
          </tr></thead>
          <tbody>
            {rows.map((l, i) => {
              const ours = ["GB1", "ES1", "IT1", "L1", "FR1"].includes(l.ours ?? "");
              return (
                <tr key={`${l.country}-${l.name}`} className="border-t border-line transition-colors hover:bg-panel-2/60">
                  <td className="num py-2.5 pr-2 text-dim">{i + 1}</td>
                  <td className={`py-2.5 pr-2 font-medium ${ours ? "text-accent" : ""}`}>{l.name}</td>
                  <td className="py-2.5 pr-2 text-muted">{titleCase(l.country)}</td>
                  <td className="num py-2.5 pr-2 text-right font-semibold">{l.rating.toFixed(1)}</td>
                  <td className="py-2.5"><RatingBar value={l.rating} max={max} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p className="py-6 text-sm text-muted">No league ratings yet.</p>}
      </section>
    </>
  );
}

async function Countries() {
  const { rows, asOf } = await getFifaRanking();
  const max = rows[0]?.points ?? 1;
  return (
    <>
      <Source what="The FIFA men's world ranking. Countries with players in Europe's top five link to their Mercato page." asOf={asOf} />
      <section className="card mt-4 overflow-x-auto p-4 sm:p-6">
        <table className="w-full min-w-[520px] text-sm">
          <thead><tr className="label text-left">
            <th className="py-2 pr-2 font-medium">#</th><th className="py-2 pr-2 font-medium">Country</th>
            <th className="py-2 pr-2 font-medium">Confederation</th><th className="py-2 pr-2 text-right font-medium">Points</th><th className="py-2" />
          </tr></thead>
          <tbody>
            {rows.map((f) => (
              <tr key={f.team} className="border-t border-line transition-colors hover:bg-panel-2/60">
                <td className="num py-2.5 pr-2 text-dim">{f.rank}</td>
                <td className="py-2.5 pr-2">
                  <span className="flex items-center gap-3">
                    {f.flag ? <span className={`fi fi-${f.flag} fis flag-round`} style={{ width: 22, height: 22 }} aria-hidden />
                            : <span className="inline-block w-[22px]" />}
                    {f.nationId ? <Link prefetch={false} href={`/nations/${f.nationId}`} className="font-medium hover:text-accent">{f.team}</Link>
                                : <span className="text-muted">{f.team}</span>}
                  </span>
                </td>
                <td className="py-2.5 pr-2 text-muted">{f.confederation ?? "–"}</td>
                <td className="num py-2.5 pr-2 text-right font-semibold">{f.points.toFixed(0)}</td>
                <td className="py-2.5"><RatingBar value={f.points} max={max} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="py-6 text-sm text-muted">No FIFA ranking yet.</p>}
      </section>
    </>
  );
}
