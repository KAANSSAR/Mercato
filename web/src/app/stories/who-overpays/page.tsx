import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Loader } from "@/components/logo";
import { Crest } from "@/components/media";
import { Bar, Empty, Section, StoryHead } from "@/components/stories";
import { type ClubSpend, type Deal, getOverpay, OVERPAY_MIN_DEALS, OVERPAY_MIN_FEE } from "@/lib/data";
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
      {deals.map((d) => (
        <div key={`${d.name}${d.date}`} className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-2.5 sm:grid-cols-[1fr_6rem_6rem_4rem]">
          <span className="min-w-0">
            {d.playerId ? <Link href={`/players/${d.playerId}`} className="font-medium hover:text-accent">{d.name}</Link>
              : <span className="font-medium">{d.name}</span>}
            <span className="block truncate text-xs text-muted">{d.from ?? "?"} → {d.to ?? "?"}, {d.date.slice(0, 7)}</span>
          </span>
          <span className="num hidden text-right sm:block">{eur(d.fee)}</span>
          <span className="num hidden text-right text-muted sm:block">{eur(d.value)}</span>
          <span className="num text-right" style={{ color: colour(d.premium) }}>{pct(d.premium)}</span>
        </div>
      ))}
    </div>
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
          <p className="mt-1 text-xs text-muted">the fee against Mercato&apos;s value</p>
        </div>
        <div className="card p-5">
          <p className="label">Biggest overpayer</p>
          <p className="mt-2 truncate text-2xl font-medium">{over[0]?.club ?? "–"}</p>
          <p className="mt-1 text-xs text-muted">{over[0] ? `${pct(over[0].premium)} on a typical signing` : ""}</p>
        </div>
      </div>

      <Section title="The clubs that pay over the odds"
        note={<>Each club&apos;s typical signing: the median fee over the player&apos;s Mercato value going in.
          Clubs with at least {OVERPAY_MIN_DEALS} signings. Orange is paying more than the value, green less.</>}>
        <ClubRows clubs={over} max={max} />
      </Section>

      {under.length > 0 && <Section title="And the ones that don't"
        note="The best at buying below value. A low number can mean good scouting, a strong hand in talks, or buying from clubs that had to sell.">
        <ClubRows clubs={under} max={max} />
      </Section>}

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
        note={`Fees of ${eur(OVERPAY_MIN_FEE)} or more, furthest over the value Mercato had for the player that summer. Fee, then value.`}>
        <Deals deals={o.over} />
      </Section>

      <Section title="The best bargains" note="The same, furthest under.">
        <Deals deals={o.under} />
      </Section>

      <Section title="How this was made">
        <p className="max-w-3xl text-sm text-muted">
          For each 1 July we re-ran Mercato&apos;s transfer value using only what was known that day,
          then lined it up with every fee of €1m or more paid for that player in the next twelve
          months. Only regulars with a confident value count. Fees are Transfermarkt&apos;s reported
          figures, including add-ons where they were reported, so a deal with big add-ons can look
          dearer than it was. Paying over the value isn&apos;t always a mistake: a club can need a
          player more than the market average does.
        </p>
      </Section>
    </div>
  );
}
