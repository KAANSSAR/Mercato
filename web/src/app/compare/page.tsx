import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { A_COLOUR, B_COLOUR, Butterfly, DualProjection } from "@/components/compare";
import { Count } from "@/components/count";
import { Loader } from "@/components/logo";
import { Crest, PlayerPhoto } from "@/components/media";
import { sharedAxes } from "@/lib/components";
import { SearchBox } from "@/components/search-box";
import { asView, getPlayer, getProfiles, topCards, type Player, type PlayerCard, type Profile, type View } from "@/lib/data";
import { CURRENT_SEASON, eur, gap, LEAGUE, POSITION, shortDate, withView } from "@/lib/format";
import { closeness, TWIN_METRICS } from "@/lib/twins";

export const metadata: Metadata = {
  title: "Compare players",
  description: "Two players side by side: Mercato values, how they play, and where they're heading.",
};

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const idOf = (v: string | undefined) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

export default function ComparePage(props: PageProps<"/compare">) {
  return (
    <div className="rise mx-auto max-w-6xl px-5 pb-10 pt-10">
      <p className="label">Compare</p>
      <h1 className="display mt-1 text-5xl">Head to head</h1>
      <Suspense fallback={<Loader label="Lining them up" />}>
        <Compare searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Compare({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const ia = idOf(one(sp.a)), ib = idOf(one(sp.b));
  const view: View = asView(one(sp.value));
  const [a, b, pa, pb, top] = await Promise.all([
    ia ? getPlayer(ia, view) : null, ib ? getPlayer(ib, view) : null,
    ia ? getProfiles(ia) : [], ib ? getProfiles(ib) : [], topCards(24),
  ]);

  const q = (v: View) => [ia && `a=${ia}`, ib && `b=${ib}`, v === "performance" && "value=performance"]
    .filter(Boolean).join("&");
  return (
    <>
      <div className="mt-4 flex flex-wrap gap-2">
        {(["transfer", "performance"] as View[]).map((v) => (
          <Link prefetch={false} key={v} href={`/compare?${q(v)}`} scroll={false}
            className={`chip ${v === view ? "border-text text-text" : "hover:text-text"}`}>
            {v === "transfer" ? "Transfer value" : "Performance value"}
          </Link>
        ))}
      </div>
      <section className="relative z-20 mt-6 grid items-stretch gap-4 md:grid-cols-[1fr_auto_1fr]">
        <Side p={a} colour={A_COLOUR} pick={withView(`/compare?a={id}${ib ? `&b=${ib}` : ""}`, view)} view={view} />
        <div className="relative z-[1] -my-6 flex items-center justify-center md:my-0">
          <span className="display grid h-11 w-11 place-items-center rounded-full border border-line bg-panel text-base text-muted md:h-14 md:w-14 md:text-xl">vs</span>
        </div>
        <Side p={b} colour={B_COLOUR} pick={withView(`/compare?${ia ? `a=${ia}&` : ""}b={id}`, view)} view={view} />
      </section>
      {a && b ? <Board a={a} b={b} pa={pa} pb={pb} /> : <Empty a={a} b={b} top={top} view={view} />}
    </>
  );
}

function Side({ p, colour, pick, view }: { p: Player | null; colour: string; pick: string; view: View }) {
  return (
    <div className="card relative p-5 focus-within:z-30" style={p ? { borderColor: colour } : undefined}>
      {p ? (
        <div className="flex items-center gap-4">
          <span className="rounded-full p-0.5" style={{ boxShadow: `0 0 0 2px ${colour}` }}>
            <PlayerPhoto src={p.photo} name={p.name} size={64} />
          </span>
          <div className="min-w-0">
            <p className="label">{p.group ? POSITION[p.group] : "Player"}{p.age != null ? ` · ${p.age}` : ""}</p>
            <Link prefetch={false} href={withView(`/players/${p.id}`, view)} className="text-link display mt-1 block truncate text-2xl sm:text-3xl">{p.name}</Link>
            {p.club && (
              <span className="mt-1 flex items-center gap-2 text-sm text-muted">
                <Crest src={p.clubLogo} name={p.club} size={18} />{p.club}
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-4">
          <span className="grid h-16 w-16 flex-none place-items-center rounded-full border border-dashed text-2xl text-dim"
            style={{ borderColor: colour }}>?</span>
          <div>
            <p className="label">Pick a player</p>
            <p className="mt-1 text-sm text-muted">Search below, or tap a quick pick.</p>
          </div>
        </div>
      )}
      <div className="mt-4">
        <SearchBox placeholder={p ? "Swap player" : "Search a player"} pickPlayer={pick} />
      </div>
    </div>
  );
}

function Board({ a, b, pa, pb }: { a: Player; b: Player; pa: Profile[]; pb: Profile[] }) {
  const ca = pa.find((x) => x.season === 0) ?? null;
  const cb = pb.find((x) => x.season === 0) ?? null;
  const dist = ca && cb && ca.line === cb.line
    ? Math.sqrt(TWIN_METRICS.reduce((s, m) => s + ((ca.metrics[m.key]?.z ?? 0) - (cb.metrics[m.key]?.z ?? 0)) ** 2, 0))
    : null;
  const comp = (p: Player, k: string) => { const v = Number(p.components[k]); return Number.isFinite(v) ? v : null; };
  const path = (p: Player) => [p.rating, ...(Array.isArray(p.components.projected_rating)
    ? (p.components.projected_rating as (number | null)[]) : [])];
  const maxV = Math.max(a.p50 ?? 0, b.p50 ?? 0, a.tm ?? 0, b.tm ?? 0, 1);

  const facts: [string, string, string][] = [
    ["Age", a.age != null ? `${a.age}` : "–", b.age != null ? `${b.age}` : "–"],
    ["Position", a.group ? POSITION[a.group] : "–", b.group ? POSITION[b.group] : "–"],
    ["League", a.league ? LEAGUE[a.league] ?? a.league : "–", b.league ? LEAGUE[b.league] ?? b.league : "–"],
    ["Height", a.height ? `${a.height} cm` : "–", b.height ? `${b.height} cm` : "–"],
    ["Foot", a.foot ?? "–", b.foot ?? "–"],
    ["Contract end", shortDate(a.contractUntil), shortDate(b.contractUntil)],
  ];

  return (
    <>
      {/* what they're worth */}
      <section className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="card p-6">
          <p className="label">Value</p>
          <h2 className="mt-1 text-xl font-semibold">Mercato against the market</h2>
          <div className="mt-5 space-y-5">
            {[{ p: a, c: A_COLOUR }, { p: b, c: B_COLOUR }].map(({ p, c }) => (
              <div key={p.id} style={{ color: c }}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-sm text-muted">{p.name}</span>
                  <Count className="display text-4xl normal-case" duration={1400}>{eur(p.p50)}</Count>
                </div>
                <div className="relative mt-2 h-3 rounded-full bg-line/60">
                  {p.p10 != null && p.p90 != null && (
                    // the range can run past the scale; clip it at the end of the track and fade it
                    // out there so it reads as "and beyond" instead of leaking off the card
                    <span className="absolute inset-y-0 rounded-full opacity-30"
                      style={{
                        left: `${(Math.min(p.p10, maxV) / maxV) * 100}%`,
                        width: `${((Math.min(p.p90, maxV) - Math.min(p.p10, maxV)) / maxV) * 100}%`,
                        background: p.p90 > maxV ? `linear-gradient(90deg, ${c} 70%, transparent)` : c,
                      }} />
                  )}
                  {p.p50 != null && <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(p.p50 / maxV) * 100}%`, background: c }} />}
                  {p.tm != null && <span title="Transfermarkt" className="absolute -inset-y-1 w-0.5 bg-text" style={{ left: `${(p.tm / maxV) * 100}%` }} />}
                </div>
                <p className="mt-1.5 flex justify-between text-xs text-dim">
                  <span>likely {eur(p.p10)} – {eur(p.p90)}</span>
                  <span>Transfermarkt <span className="num text-muted">{eur(p.tm)}</span> · {gap(p.p50, p.tm)}</span>
                </p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-dim">Filled bar: Mercato value. Faint band: likely range. White tick: Transfermarkt.</p>
        </div>

        <div className="card p-6">
          <p className="label">The basics</p>
          <h2 className="mt-1 text-xl font-semibold">Side by side</h2>
          <table className="mt-4 w-full text-sm">
            <tbody>
              {[["Rating", a.rating != null ? `${Math.round(a.rating)}` : "–", b.rating != null ? `${Math.round(b.rating)}` : "–"] as [string, string, string], ...facts].map(([k, va, vb]) => (
                <tr key={k} className="border-b border-line/60 transition-colors last:border-0 hover:bg-panel-2/60">
                  <td className="num py-2.5 pr-2 text-left" style={{ color: A_COLOUR }}>{va}</td>
                  <td className="label py-2.5 text-center">{k}</td>
                  <td className="num py-2.5 pl-2 text-right" style={{ color: B_COLOUR }}>{vb}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* how they play */}
      <section className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="card p-6">
          <p className="label">How they play</p>
          <h2 className="mt-1 text-xl font-semibold">Rating components</h2>
          <p className="mb-4 text-xs text-dim">Percentiles against regulars in each one&apos;s own position.</p>
          <Butterfly a={a.name} b={b.name}
            rows={sharedAxes(a.components, a.group, b.components, b.group)
              .map((c) => ({ label: c.label, about: c.about, a: comp(a, c.key), b: comp(b, c.key) }))} />
        </div>
        <div className="card p-6">
          <p className="label">Where they&apos;re heading</p>
          <h2 className="mt-1 text-xl font-semibold">Projected rating</h2>
          <div className="mt-4">
            <DualProjection startYear={CURRENT_SEASON} a={{ name: a.name, path: path(a) }} b={{ name: b.name, path: path(b) }} />
          </div>
        </div>
      </section>

      {/* career profiles, the Twin Finder's metrics */}
      {ca && cb && (
        <section className="card mt-6 p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="label">Career profiles</p>
              <h2 className="mt-1 text-xl font-semibold">The Twin Finder&apos;s view</h2>
            </div>
            {dist != null ? (
              <span className="chip">statistical distance <Count className="num text-text">{dist.toFixed(2)}</Count> · {closeness(dist)}</span>
            ) : <span className="chip">different lines: no distance</span>}
          </div>
          <p className="mb-4 mt-1 text-xs text-dim">Percentiles of each one&apos;s whole top-five career, against careers in the same position.</p>
          <Butterfly a={a.name} b={b.name}
            rows={TWIN_METRICS.map((m) => ({ label: m.label, about: m.about, a: ca.metrics[m.key]?.p ?? null, b: cb.metrics[m.key]?.p ?? null }))} />
          <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
            <Link prefetch={false} href={`/twins?player=${a.id}&season=overall`} className="chip">{a.name}&apos;s twins</Link>
            <Link prefetch={false} href={`/twins?player=${b.id}&season=overall`} className="chip">{b.name}&apos;s twins</Link>
          </div>
        </section>
      )}
    </>
  );
}

// matchups worth a look: the two most valuable players at each position
function matchups(top: PlayerCard[]): [PlayerCard, PlayerCard][] {
  const by = new Map<string, PlayerCard[]>();
  for (const p of top) {
    if (!p.group) continue;
    by.set(p.group, [...(by.get(p.group) ?? []), p]);
  }
  const out: [PlayerCard, PlayerCard][] = [];
  for (const g of ["ST", "W", "AM", "CM", "DM", "CB", "FB", "GK"]) {
    const ps = by.get(g) ?? [];
    if (ps.length >= 2) out.push([ps[0], ps[1]]);
  }
  return out.slice(0, 6);
}

function Empty({ a, b, top, view }: { a: Player | null; b: Player | null; top: PlayerCard[]; view: View }) {
  const pickHref = (id: number) => withView(a ? `/compare?a=${a.id}&b=${id}` : b ? `/compare?a=${id}&b=${b.id}` : `/compare?a=${id}`, view);
  const picks = top.filter((p) => p.id !== a?.id && p.id !== b?.id).slice(0, 12);
  const pairs = matchups(top);
  return (
    <>
      <section className="mt-8">
        <p className="label mb-3">Quick picks{a || b ? `: who should face ${(a ?? b)!.name}?` : ""}</p>
        <div className="flex flex-wrap gap-2">
          {picks.map((p) => (
            <Link prefetch={false} key={p.id} href={pickHref(p.id)} className="chip gap-2 py-1.5 pl-1.5 pr-3">
              <PlayerPhoto src={p.photo} name={p.name} size={24} />
              <span className="text-text">{p.name}</span>
            </Link>
          ))}
        </div>
      </section>

      {!a && !b && pairs.length > 0 && (
        <section className="mt-8">
          <p className="label mb-3">Matchups worth a look</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pairs.map(([x, y]) => (
              <Link prefetch={false} key={`${x.id}-${y.id}`} href={withView(`/compare?a=${x.id}&b=${y.id}`, view)}
                className="card link-card group flex items-center gap-3 p-4">
                <span className="flex flex-none -space-x-3">
                  <span className="rounded-full ring-2 ring-bg"><PlayerPhoto src={x.photo} name={x.name} size={44} /></span>
                  <span className="rounded-full ring-2 ring-bg"><PlayerPhoto src={y.photo} name={y.name} size={44} /></span>
                </span>
                <span className="min-w-0">
                  <span className="text-link block truncate text-sm font-medium">
                    <span style={{ color: A_COLOUR }}>{x.name}</span> <span className="text-dim">vs</span> <span style={{ color: B_COLOUR }}>{y.name}</span>
                  </span>
                  <span className="block truncate text-xs text-muted">{x.group ? POSITION[x.group] : ""} · {eur(x.p50)} vs {eur(y.p50)}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="mt-8 grid gap-6 md:grid-cols-3">
        {[
          ["Value", "Mercato's value and likely range against Transfermarkt, for both."],
          ["How they play", "The rating components for each one's position, bar against bar, and where each is heading over the next six seasons."],
          ["Twin Finder view", "Their whole careers on the Twin Finder's metrics, and how statistically close the two are."],
        ].map(([t, d]) => (
          <div key={t} className="card p-6">
            <p className="label">You&apos;ll see</p>
            <p className="display mt-2 text-3xl">{t}</p>
            <p className="mt-2 text-sm text-muted">{d}</p>
          </div>
        ))}
      </section>
    </>
  );
}
