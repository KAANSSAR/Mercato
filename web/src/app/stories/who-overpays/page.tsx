import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Loader } from "@/components/logo";
import { Crest } from "@/components/media";
import { Bar, Empty, Section, StoryHead } from "@/components/stories";
import { type ClubHindsight, type ClubSpend, type Deal, getOverpay, OVERPAY_MIN_DEALS, OVERPAY_MIN_FEE, type Split, SPLIT_MIN_DEALS } from "@/lib/data";
import { eur } from "@/lib/format";
import { pct, story } from "@/lib/stories";

const S = story("who-overpays");

export const metadata: Metadata = {
  title: S.title,
  description: S.dek,
  openGraph: { images: [`/stories/${S.slug}/card`] },
};

export default function WhoOverpaysPage() {
  return (
    <article className="mx-auto max-w-5xl px-5 pb-10 pt-10">
      <StoryHead s={S} />
      <Suspense fallback={<Loader label="Loading the story" />}>
        <Body />
      </Suspense>
    </article>
  );
}

const colour = (x: number) => (x >= 0 ? "var(--down)" : "var(--up)");

function ClubRows({ clubs, max }: { clubs: ClubSpend[]; max: number }) {
  return (
    <div className="card divide-y divide-line">
      {clubs.map((c) => (
        <div key={c.club} className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-3 px-4 py-2.5 sm:grid-cols-[1.5rem_1fr_10rem_4rem]">
          <Crest src={c.logo} name={c.club} size={22} />
          <span className="min-w-0">
            {c.clubId ? <Link href={`/clubs/${c.clubId}`} className="font-medium hover:text-accent">{c.club}</Link>
              : <span className="font-medium">{c.club}</span>}
            <span className="block text-xs text-muted">{c.deals} signings, {eur(c.paid)} paid for {eur(c.valued)} of value</span>
          </span>
          <span className="hidden sm:block"><Bar value={c.premium} max={max} colour={colour(c.premium)} both /></span>
          <span className="num text-right" style={{ color: colour(c.premium) }}>{pct(c.premium)}</span>
        </div>
      ))}
    </div>
  );
}

function Deals({ deals }: { deals: Deal[] }) {
  return (
    <div className="card divide-y divide-line">
      <div className="label hidden grid-cols-[1fr_5rem_5rem_5rem_6.5rem_4.5rem] gap-3 px-4 py-2 text-right sm:grid">
        <span className="text-left">Deal</span><span>Fee</span><span>Mercato</span><span>TM</span>
        <span>A year on</span><span />
      </div>
      {deals.map((d) => (
        <div key={`${d.name}${d.date}`} className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-2.5 sm:grid-cols-[1fr_5rem_5rem_5rem_6.5rem_4.5rem]">
          <span className="min-w-0">
            {d.playerId ? <Link href={`/players/${d.playerId}`} className="font-medium hover:text-accent">{d.name}</Link>
              : <span className="font-medium">{d.name}</span>}
            <span className="block truncate text-xs text-muted">{d.from ?? "?"} → {d.to ?? "?"}, {d.date.slice(0, 7)}</span>
          </span>
          <span className="num hidden text-right sm:block">{eur(d.fee)}</span>
          <span className="num hidden text-right text-muted sm:block">{eur(d.value)}</span>
          <span className="num hidden text-right text-muted sm:block">{eur(d.tm)}</span>
          <span className="num hidden text-right text-muted sm:block"
            title={d.stayed === false ? "had moved on by then" : undefined}>
            {d.later == null ? "–" : eur(d.later)}{d.stayed === false && <span className="text-dim"> *</span>}
          </span>
          <span className="num text-right" style={{ color: colour(d.premium) }}>{pct(d.premium)}</span>
        </div>
      ))}
    </div>
  );
}

function KeptRows({ clubs }: { clubs: ClubHindsight[] }) {
  return (
    <div className="card divide-y divide-line">
      {clubs.map((c) => {
        const col = c.kept >= 1 ? "var(--up)" : "var(--down)";
        return (
          <div key={c.club} className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-3 px-4 py-2.5 sm:grid-cols-[1.5rem_1fr_10rem_5rem]">
            <Crest src={c.logo} name={c.club} size={22} />
            <span className="min-w-0">
              {c.clubId ? <Link href={`/clubs/${c.clubId}`} className="font-medium hover:text-accent">{c.club}</Link>
                : <span className="font-medium">{c.club}</span>}
              <span className="block text-xs text-muted">{c.deals} signings followed up</span>
            </span>
            <span className="hidden sm:block"><Bar value={Math.min(c.kept, 2)} max={2} colour={col} /></span>
            <span className="num text-right" style={{ color: col }}>{Math.round(c.kept * 100)}%</span>
          </div>
        );
      })}
    </div>
  );
}

/** Headline fees against the guaranteed part, on deals whose make-up a filing or report gave. */
function Guaranteed({ split }: { split: Split }) {
  if (split.deals < 20) {
    return split.deals > 0 ? (
      <p className="text-sm text-muted">
        Collecting: {split.deals} fees so far have a known split between the fixed part and add-ons.
        This section fills in as more are found each day.
      </p>
    ) : null;
  }
  const share = split.fixed + split.addons > 0 ? split.addons / (split.fixed + split.addons) : 0;
  const max = Math.max(...split.clubs.flatMap((c) => [Math.abs(c.headlinePremium), Math.abs(c.effectivePremium)]), 0.01);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-5">
          <p className="label">Fees with a known split</p>
          <p className="num mt-2 text-3xl">{split.deals.toLocaleString("en")}</p>
          <p className="mt-1 text-xs text-muted">{split.official} from club filings or statements</p>
        </div>
        <div className="card p-5">
          <p className="label">Add-ons</p>
          <p className="num mt-2 text-3xl">{Math.round(share * 100)}%</p>
          <p className="mt-1 text-xs text-muted">of the most these deals could cost</p>
        </div>
        <div className="card p-5">
          <p className="label">Typical premium</p>
          <p className="num mt-2 text-3xl">
            <span style={{ color: colour(split.headlinePremium ?? 0) }}>{pct(split.headlinePremium ?? 0)}</span>
            <span className="text-dim"> → </span>
            <span style={{ color: colour(split.effectivePremium ?? 0) }}>{pct(split.effectivePremium ?? 0)}</span>
          </p>
          <p className="mt-1 text-xs text-muted">headline fee, then the guaranteed part</p>
        </div>
      </div>
      {split.clubs.length > 0 && (
        <div className="card mt-4 divide-y divide-line">
          <div className="label hidden grid-cols-[1.5rem_1fr_9rem_4.5rem_4.5rem] gap-3 px-4 py-2 text-right sm:grid">
            <span /><span className="text-left">Club</span><span /><span>Headline</span><span>Guaranteed</span>
          </div>
          {split.clubs.map((c) => (
            <div key={c.club} className="grid grid-cols-[1.5rem_1fr_auto_auto] items-center gap-3 px-4 py-2.5 sm:grid-cols-[1.5rem_1fr_9rem_4.5rem_4.5rem]">
              <Crest src={c.logo} name={c.club} size={22} />
              <span className="min-w-0">
                {c.clubId ? <Link href={`/clubs/${c.clubId}`} className="font-medium hover:text-accent">{c.club}</Link>
                  : <span className="font-medium">{c.club}</span>}
                <span className="block text-xs text-muted">{c.deals} fees with a known split</span>
              </span>
              <span className="hidden flex-col gap-1 sm:flex">
                <Bar value={c.headlinePremium} max={max} colour={colour(c.headlinePremium)} both />
                <Bar value={c.effectivePremium} max={max} colour={colour(c.effectivePremium)} both />
              </span>
              <span className="num text-right text-muted">{pct(c.headlinePremium)}</span>
              <span className="num text-right" style={{ color: colour(c.effectivePremium) }}>{pct(c.effectivePremium)}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

async function Body() {
  const o = await getOverpay();
  if (!o.deals) return <Empty />;
  const median = o.byYear.length
    ? [...o.byYear].sort((a, b) => a.premium - b.premium)[Math.floor(o.byYear.length / 2)].premium : 0;
  const over = o.clubs.slice(0, 10);
  const under = o.clubs.slice(-10).reverse().filter((c) => !over.includes(c) && c.premium < 0);
  const max = Math.max(...o.clubs.map((c) => Math.abs(c.premium)), 0.01);
  const yMax = Math.max(...o.byYear.map((y) => Math.abs(y.premium)), 0.01);
  const first = o.byYear[0]?.year, last = o.byYear[o.byYear.length - 1]?.year;

  return (
    <div className="rise">
      <div className="mt-10 grid gap-4 sm:grid-cols-3">
        <div className="card p-5">
          <p className="label">Fees checked</p>
          <p className="num mt-2 text-3xl">{o.deals.toLocaleString("en")}</p>
          <p className="mt-1 text-xs text-muted">regulars sold, {first} to {last + 1}</p>
        </div>
        <div className="card p-5">
          <p className="label">Typical year</p>
          <p className="num mt-2 text-3xl" style={{ color: colour(median) }}>{pct(median)}</p>
          <p className="mt-1 text-xs text-muted">the fee against a fair price going in</p>
        </div>
        <div className="card p-5">
          <p className="label">Biggest overpayer</p>
          <p className="mt-2 truncate text-2xl font-medium">{over[0]?.club ?? "–"}</p>
          <p className="mt-1 text-xs text-muted">{over[0] ? `${pct(over[0].premium)} on a typical signing` : ""}</p>
        </div>
      </div>

      <Section title="The clubs that pay over the odds"
        note={<>Each club&apos;s typical signing: the median fee over a fair price going in, halfway
          between Mercato&apos;s value and Transfermarkt&apos;s, so one bad value can&apos;t swing it.
          Clubs with at least {OVERPAY_MIN_DEALS} signings. Orange is paying more, green less.</>}>
        <ClubRows clubs={over} max={max} />
      </Section>

      {under.length > 0 && <Section title="And the ones that don't"
        note="The best at buying below value. A low number can mean good scouting, a strong hand in talks, or buying from clubs that had to sell.">
        <ClubRows clubs={under} max={max} />
      </Section>}

      {o.split.deals > 0 && (
        <Section title="Headline or guaranteed?"
          note={<>A headline fee is usually the most a deal could cost. Where a club&apos;s stock-market
            filing, a club statement or a named reporter gave the split, this compares the headline
            with the guaranteed part: the fixed fee plus half the add-ons, in today&apos;s money when
            it&apos;s paid over several years. Clubs with at least {SPLIT_MIN_DEALS} such fees.</>}>
          <Guaranteed split={o.split} />
        </Section>
      )}

      <Section title="Did it work out?"
        note="A year after the move, what was the typical signing worth, as a share of his fee? Over 100% means the club got more than it paid for. The value is the middle of Mercato's and Transfermarkt's the next summer, so it rewards signings that played well and kept their price.">
        <KeptRows clubs={o.hindsight.slice(0, 8)} />
        <p className="label mt-6 mb-3">Lost the most</p>
        <KeptRows clubs={o.hindsight.slice(-8).reverse().filter((c) => !o.hindsight.slice(0, 8).includes(c))} />
      </Section>

      <Section title="The whole market, year by year"
        note="The typical fee against value each window. When it climbs, everyone is paying more for the same footballer.">
        <div className="card divide-y divide-line">
          {o.byYear.map((y) => (
            <div key={y.year} className="grid grid-cols-[5.5rem_1fr_4rem] items-center gap-3 px-4 py-2.5">
              <span className="num text-muted">{y.year}/{String(y.year + 1).slice(2)}</span>
              <Bar value={y.premium} max={yMax} colour={colour(y.premium)} both={o.byYear.some((x) => x.premium < 0)} />
              <span className="num text-right" style={{ color: colour(y.premium) }}>{pct(y.premium)}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="The biggest overpays"
        note={<>Fees of {eur(OVERPAY_MIN_FEE)} or more that beat both Mercato&apos;s value and
          Transfermarkt&apos;s, furthest over the higher of the two. A year on is his Mercato value
          the next summer (* if he&apos;d already moved on).</>}>
        <Deals deals={o.over} />
      </Section>

      <Section title="The best bargains" note="Fees under both values, furthest under the lower one.">
        <Deals deals={o.under} />
      </Section>

      <Section title="How this was made">
        <p className="max-w-3xl text-sm text-muted">
          For each 1 July we re-ran Mercato&apos;s transfer value using only what was known that day,
          then lined it up with every fee of €1m or more paid for that player in the next twelve
          months. Only regulars with a confident value count. Older refits miss more, defenders
          and keepers especially, so every fee is judged against both Mercato and Transfermarkt:
          a deal only looks dear when it beat both. Only players who were regulars in the top five
          leagues before the move count, so signings from elsewhere (Antony from Ajax, say) are
          left out, which is why some big spenders look tamer here than in other studies. The
          historical values also don&apos;t know each player&apos;s contract at the time, so part of a
          premium can be the price of buying out a long deal, and release clauses and deadline-day
          panic aren&apos;t modelled at all. Fees are Transfermarkt&apos;s reported
          figures, including add-ons where they were reported, so a deal with big add-ons can look
          dearer than it was. Paying over the value isn&apos;t always a mistake: a club can need a
          player more than the market average does.
        </p>
      </Section>
    </div>
  );
}
