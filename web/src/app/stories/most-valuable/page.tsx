import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Loader } from "@/components/logo";
import { PlayerPhoto } from "@/components/media";
import { Bar, Empty, Section, StoryHead } from "@/components/stories";
import { getTopByYear, topCards, type TopPlayer } from "@/lib/data";
import { eur, POSITION } from "@/lib/format";
import { stayers as staying, story } from "@/lib/stories";

const S = story("most-valuable");

export const metadata: Metadata = {
  title: S.title,
  description: S.dek,
  openGraph: { images: [`/stories/${S.slug}/card`] },
};

export default function MostValuablePage(props: PageProps<"/stories/most-valuable">) {
  return (
    <article className="mx-auto max-w-5xl px-5 pb-10 pt-10">
      <StoryHead s={S} />
      <Suspense fallback={<Loader label="Loading the story" />}>
        <Body searchParams={props.searchParams} />
      </Suspense>
    </article>
  );
}

function Name({ p }: { p: TopPlayer }) {
  return p.playerId
    ? <Link href={`/players/${p.playerId}`} className="font-medium hover:text-accent">{p.name}</Link>
    : <span className="font-medium">{p.name}</span>;
}

async function Body({ searchParams }: { searchParams: PageProps<"/stories/most-valuable">["searchParams"] }) {
  const [top, [now]] = await Promise.all([getTopByYear(10), topCards(1)]);
  if (!top.length) return <Empty />;
  const years = [...new Set(top.map((p) => p.year))];
  const sp = await searchParams;
  const want = Number(Array.isArray(sp.year) ? sp.year[0] : sp.year);
  const year = years.includes(want) ? want : years[years.length - 1];
  const firsts = top.filter((p) => p.rank === 1);
  const tenth = new Map(top.filter((p) => p.rank === 10).map((p) => [p.year, p.value]));
  const max = Math.max(...firsts.map((p) => p.value));
  const stayers = staying(top).slice(0, 10);
  const rise = firsts.length > 1 ? firsts[firsts.length - 1].value / firsts[0].value - 1 : null;

  return (
    <div className="rise">
      <Section title="Number one, every summer"
        note={rise != null && <>The most valuable player in Europe&apos;s top five leagues on 1 July each year.
          The top value moved {rise >= 0 ? "up" : "down"} {Math.round(Math.abs(rise) * 100)}% from {firsts[0].year} to {firsts[firsts.length - 1].year}.</>}>
        <div className="card divide-y divide-line">
          {firsts.map((p) => (
            <div key={p.year} className="grid grid-cols-[3.5rem_1fr_auto] items-center gap-3 px-4 py-3 sm:grid-cols-[4rem_2.5rem_1fr_12rem_6rem]">
              <span className="num text-muted">{p.year}</span>
              <span className="hidden sm:block"><PlayerPhoto src={p.photo} name={p.name} size={36} /></span>
              <span className="min-w-0">
                <Name p={p} />
                <span className="block truncate text-xs text-muted">{p.club ?? "–"}{p.age ? `, ${p.age}` : ""}</span>
              </span>
              <span className="hidden sm:block"><Bar value={p.value} max={max} colour="var(--accent)" /></span>
              <span className="num text-right">{eur(p.value)}</span>
            </div>
          ))}
        </div>
        {now?.p50 != null && (
          <p className="mt-3 max-w-3xl text-xs text-dim">
            These are 1 July snapshots, before the contract and seller terms Mercato&apos;s live values
            now include (we only know players&apos; current contracts, not past ones). Today&apos;s live
            number one is{" "}
            <Link href={`/players/${now.id}`} className="text-text hover:text-accent">{now.name}</Link>
            {now.club ? ` (${now.club})` : ""} at {eur(now.p50)}.
          </p>
        )}
      </Section>

      <Section title="The top ten, year by year"
        note="Pick a summer. Values are what Mercato would have said then, in that year's euros.">
        <div className="flex flex-wrap gap-2">
          {years.map((y) => (
            <Link key={y} prefetch={false} scroll={false} href={`/stories/most-valuable?year=${y}`}
              className={`chip ${y === year ? "border-text text-text" : ""}`}>{y}</Link>
          ))}
        </div>
        <div className="card mt-4 divide-y divide-line">
          {top.filter((p) => p.year === year).map((p) => (
            <div key={p.tmId} className="grid grid-cols-[2rem_1fr_auto] items-center gap-3 px-4 py-2.5 sm:grid-cols-[2rem_2.25rem_1fr_6rem_6rem]">
              <span className="num text-dim">{p.rank}</span>
              <span className="hidden sm:block"><PlayerPhoto src={p.photo} name={p.name} size={32} /></span>
              <span className="min-w-0">
                <Name p={p} />
                <span className="block truncate text-xs text-muted">{p.club ?? "–"}</span>
              </span>
              <span className="hidden text-right text-xs text-muted sm:block">{p.line ? POSITION[p.line] ?? p.line : ""}</span>
              <span className="num text-right">{eur(p.value)}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-dim">Tenth place that summer: {eur(tenth.get(year))}.</p>
      </Section>

      <Section title="Who stayed up there"
        note={`The most summers in the top ten, ${years[0]} to ${years[years.length - 1]}.`}>
        <div className="card divide-y divide-line">
          {stayers.map(({ p, years: ys, best, peak }) => (
            <div key={p.tmId} className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-2.5 sm:grid-cols-[2.25rem_1fr_9rem_6rem]">
              <span className="hidden sm:block"><PlayerPhoto src={p.photo} name={p.name} size={32} /></span>
              <span className="min-w-0">
                <Name p={p} />
                <span className="block truncate text-xs text-muted">
                  best rank {best}, peak {eur(peak)}
                </span>
              </span>
              <span className="hidden gap-0.5 sm:flex" aria-label={ys.join(", ")}>
                {years.map((y) => (
                  <span key={y} title={String(y)} className="h-3 flex-1 rounded-sm"
                    style={{ background: ys.includes(y) ? "var(--accent)" : "var(--panel-2)" }} />
                ))}
              </span>
              <span className="num text-right">{ys.length} {ys.length === 1 ? "summer" : "summers"}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="How this was made">
        <p className="max-w-3xl text-sm text-muted">
          For each 1 July we re-ran Mercato&apos;s transfer value using only what was known on that
          day: the stats, the fees paid before it and Transfermarkt&apos;s price scale then. Only
          regulars count (enough minutes and a market value), so a bench prodigy priced on promise
          doesn&apos;t top the list. Values aren&apos;t adjusted for inflation, so the rising ceiling
          is partly the market itself getting richer.
        </p>
      </Section>
    </div>
  );
}
