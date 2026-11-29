import { getModelStats, getTrackRecord } from "@/lib/data";
import { eur, LEAGUE, shortDate } from "@/lib/format";
import { BarChart, Legend, LineChart } from "./home-charts";

const MERCATO = "var(--accent)";
const TM = "var(--muted)";
const pct = (v: number) => `${Math.round(v * 100)}%`;
const signed = (v: number) => `${v >= 0 ? "+" : "−"}${Math.round(Math.abs(v) * 100)}%`;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card p-5">
      <p className="label">{label}</p>
      <p className="num mt-2 text-3xl font-semibold">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
    </div>
  );
}

function Panel({ label, title, children, foot }:
    { label: string; title: string; children: React.ReactNode; foot?: React.ReactNode }) {
  return (
    <div className="card flex flex-col p-6">
      <p className="label">{label}</p>
      <h3 className="mt-1 text-lg font-semibold">{title}</h3>
      <div className="mt-4 flex-1">{children}</div>
      {foot && <p className="mt-3 text-xs text-dim">{foot}</p>}
    </div>
  );
}

/** Numbers about Mercato itself: what it covers today, and how its past calls held up. */
export async function MercatoNumbers() {
  const [s, track] = await Promise.all([getModelStats(), getTrackRecord()]);
  if (!s) return null;
  const years = track.map((t) => String(t.year));
  const withFees = track.filter((t) => t.fees);
  const quint = [0, 1, 2, 3, 4].map((i) => mean(track.map((t) => t.quintiles[i] ?? 0)));

  return (
    <section id="numbers" className="mt-20 scroll-mt-24">
      <p className="label">Mercato in numbers</p>
      <h2 className="display mt-2 text-4xl">How the model is doing</h2>

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Players valued" value={s.players.toLocaleString("en-GB")}
          sub={`${s.confident.toLocaleString("en-GB")} with enough minutes to be confident`} />
        <Stat label="Clubs" value={String(s.clubs)} sub="Europe's top five leagues" />
        <Stat label="Same order as the market" value={s.rankAgreement != null ? s.rankAgreement.toFixed(2) : "–"}
          sub="Rank agreement with Transfermarkt, 1 is identical" />
        <Stat label="Within 50% of Transfermarkt" value={s.within50 != null ? pct(s.within50) : "–"}
          sub={`Model ${s.version ?? "–"}, run ${shortDate(s.runAt)}`} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel label="Today" title="Where Mercato disagrees with the market"
          foot="Confident values only. Most players sit close to Transfermarkt; the tails are where Mercato has its own opinion.">
          <BarChart categories={["≤ −50%", "−50/−20", "−20/0", "0/+20", "+20/+50", "≥ +50%"]}
            series={[{ name: "Players", values: s.gapBins.map((b) => b.n), colour: MERCATO }]}
            format="count"
            details={s.gapBins.map((b) => [["Mercato vs TM", b.label],
              ["Share", pct(b.n / Math.max(1, s.gapBins.reduce((a, x) => a + x.n, 0)))]])} />
        </Panel>
        <Panel label="Today" title="Squad value by league">
          <div className="mb-3"><Legend items={[{ name: "Mercato", colour: MERCATO }, { name: "Transfermarkt", colour: TM }]} /></div>
          <BarChart categories={s.leagues.map((l) => LEAGUE[l.league]?.replace("Premier League", "Premier Lg") ?? l.league)}
            series={[{ name: "Mercato", values: s.leagues.map((l) => l.mercato), colour: MERCATO },
                     { name: "Transfermarkt", values: s.leagues.map((l) => l.tm), colour: TM }]}
            format="eur"
            details={s.leagues.map((l) => [["Players", l.players.toLocaleString("en-GB")],
              ["Mercato vs TM", signed(l.mercato / l.tm - 1)]])} />
        </Panel>
      </div>

      <h3 className="display mt-14 text-3xl">Track record</h3>
      <p className="mt-2 max-w-3xl text-sm text-muted">
        The whole model re-run as of 1 July each year, with only what was known then: stats,
        fees and Transfermarkt&apos;s scale up to that day. Then checked against the year that followed.
      </p>

      {!track.length ? (
        <p className="mt-6 text-sm text-muted">The track record is being worked out. Check back soon.</p>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Seasons tested" value={String(track.length)} sub={`${years[0]} to ${years[years.length - 1]}`} />
            <Stat label="Market followed Mercato" value={signed(mean(track.map((t) => t.spread)))}
              sub="Average extra rise next year: Mercato's most undervalued vs most overvalued" />
            <Stat label="Undervalued calls that rose" value={pct(mean(track.map((t) => t.topBeatPeers)))}
              sub="Beat players of the same age and position the next year" />
            {withFees.length ? (
              <Stat label="Closer to the fee than TM" value={pct(mean(withFees.map((t) => t.fees!.mercatoCloser)))}
                sub={`Of ${withFees.reduce((a, t) => a + t.fees!.sales, 0).toLocaleString("en-GB")} regulars sold in the following year`} />
            ) : <Stat label="Players followed" value={mean(track.map((t) => t.followed)).toFixed(0)} sub="A year" />}
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Panel label="Each season" title="Did the market move Mercato's way?"
              foot="How much more Transfermarkt raised the players Mercato rated furthest above it than the ones it rated furthest below, over the next year, against players of the same age and position. Above zero, the market came round to Mercato.">
              <BarChart categories={years} signed format="signed"
                series={[{ name: "Extra rise", values: track.map((t) => t.spread), colour: MERCATO }]}
                details={track.map((t) => [["Players followed", t.followed.toLocaleString("en-GB")],
                  ["Undervalued calls that rose", pct(t.topBeatPeers)]])} />
            </Panel>
            <Panel label="All seasons" title="Next year's move, by Mercato's call"
              foot="Players split into five equal groups by how far Mercato sat from Transfermarkt, then Transfermarkt's move over the next year against peers. Averaged over every season tested.">
              <BarChart categories={["Far below", "Below", "In line", "Above", "Far above"]} signed format="signed"
                series={[{ name: "Next-year move vs peers", values: quint, colour: MERCATO }]}
                details={["Most overvalued by the market", "", "", "", "Most undervalued by the market"].map(
                  (d) => (d ? [["Mercato said", d]] : []) as [string, string][])} />
            </Panel>
            {withFees.length > 0 && (
              <Panel label="Each season" title="How far from the fee actually paid"
                foot="Median miss on regulars sold for €1m or more in the year after, Mercato's value against Transfermarkt's on the same day. Lower is better. Fees include what Mercato leaves out on purpose (contract length, the buyer's budget, rumours), and Transfermarkt's values feed into negotiations.">
                <div className="mb-3"><Legend items={[{ name: "Mercato", colour: MERCATO }, { name: "Transfermarkt", colour: TM }]} /></div>
                <LineChart categories={withFees.map((t) => String(t.year))} format="pct"
                  series={[{ name: "Mercato", values: withFees.map((t) => t.fees!.mercatoMiss), colour: MERCATO },
                           { name: "Transfermarkt", values: withFees.map((t) => t.fees!.tmMiss), colour: TM }]}
                  details={withFees.map((t) => [["Sales", String(t.fees!.sales)],
                    ["Mercato closer", pct(t.fees!.mercatoCloser)]])} />
              </Panel>
            )}
            <Panel label="Each season" title="Agreement with the market"
              foot="Rank agreement between Mercato and Transfermarkt on the day, regulars only. High but not 1: Mercato should mostly agree, and disagree where the football says so.">
              <LineChart categories={years} format="corr" domain={[0.5, 1]}
                series={[{ name: "Rank agreement", values: track.map((t) => t.rankAgreement), colour: MERCATO }]}
                details={track.map((t) => [["Players valued", t.players.toLocaleString("en-GB")]])} />
            </Panel>
          </div>
        </>
      )}
      <p className="mt-4 text-xs text-dim">
        Total Mercato value in the top five today: {eur(s.leagues.reduce((a, l) => a + l.mercato, 0))}.
      </p>
    </section>
  );
}
