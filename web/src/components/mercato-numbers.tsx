import { getModelStats, getRunHistory, getTrackRecord } from "@/lib/data";
import { Count } from "./count";
import { eur, shortDate } from "@/lib/format";
import { GapExplorer, LeagueExplorer, RunHistory, TrackExplorer } from "./numbers-explorers";

// Everything here reads the database through cached queries (refreshed within the hour),
// so it moves on its own: today's numbers with every model run, the run history with one
// point per run, and the track record whenever the weekly job finds a new season to test.

const pct = (v: number) => `${Math.round(v * 100)}%`;
const signed = (v: number) => `${v >= 0 ? "+" : "−"}${Math.round(Math.abs(v) * 100)}%`;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const season = (y: number) => `${y}/${String(y + 1).slice(2)}`;

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card p-5">
      <p className="label">{label}</p>
      <p className="num mt-2 text-3xl font-semibold"><Count>{value}</Count></p>
      {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
    </div>
  );
}

/** Numbers about Mercato itself: what it covers today, and how its past calls held up. */
export async function MercatoNumbers() {
  const [s, track, runs] = await Promise.all([getModelStats(), getTrackRecord(), getRunHistory()]);
  if (!s) return null;

  return (
    <section id="numbers" className="mt-20 scroll-mt-24">
      <p className="label">Mercato in numbers</p>
      <h2 className="display mt-2 text-4xl">How the model is doing</h2>
      <p className="mt-2 text-sm text-muted">
        Live from the database. Model {s.version ?? "–"}, last run {shortDate(s.runAt)}.
      </p>

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Players valued" value={s.players.toLocaleString("en-GB")}
          sub={`${s.confident.toLocaleString("en-GB")} with enough minutes to be confident`} />
        <Stat label="Clubs" value={String(s.clubs)} sub="Europe's top five leagues" />
        <Stat label="Same order as the market" value={s.rankAgreement != null ? s.rankAgreement.toFixed(2) : "–"}
          sub="Rank agreement with Transfermarkt, 1 is identical" />
        <Stat label="Within 50% of Transfermarkt" value={s.within50 != null ? pct(s.within50) : "–"}
          sub={`Top five total ${eur(s.leagues.reduce((a, l) => a + l.mercato, 0))}`} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <GapExplorer bins={s.gapBins} />
        <LeagueExplorer leagues={s.leagues} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {runs.length > 0 && <RunHistory runs={runs} />}
        <div className="card p-6">
          <p className="label">Always on</p>
          <h3 className="mt-1 text-lg font-semibold">How these numbers stay current</h3>
          <ul className="mt-4 space-y-3 text-sm">
            {[
              ["Daily", "Squads", "Current squads from API-Football, so every club is refreshed at least weekly."],
              ["Daily", "Club and league strength", "Global Football Rankings and the FIFA ranking, scraped each morning."],
              ["Weekly", "Model", "Refit on the latest data: a new run, new values, a new point on the chart."],
              ["Weekly", "Track record", "Re-tested; a season joins once a full year has played out after it."],
              ["Hourly", "This page", "Reads the database fresh, so every new run shows up on its own."],
            ].map(([when, what, how]) => (
              <li key={what} className="flex gap-3">
                <span className="chip h-fit w-16 justify-center">{when}</span>
                <span><span className="font-medium text-text">{what}.</span> <span className="text-muted">{how}</span></span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <h3 className="display mt-14 text-3xl">Track record</h3>
      <p className="mt-2 max-w-3xl text-sm text-muted">
        The whole model re-run as of 1 July each year, with only what was known then: stats,
        fees and Transfermarkt&apos;s scale up to that day. Then checked against the year that
        followed. A new season joins once a full year has played out after it.
      </p>

      {!track.length ? (
        <p className="mt-6 text-sm text-muted">The track record is being worked out. Check back soon.</p>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Seasons tested" value={String(track.length)}
              sub={`${season(track[0].year)} to ${season(track[track.length - 1].year)}`} />
            <Stat label="Market followed Mercato" value={signed(mean(track.map((t) => t.spread)))}
              sub={`Extra rise next year, most undervalued vs most overvalued. Positive in ${track.filter((t) => t.spread > 0).length} of ${track.length} seasons`} />
            <Stat label="Undervalued calls that rose" value={pct(mean(track.map((t) => t.topBeatPeers)))}
              sub="Beat players of the same age and position the next year" />
            <Stat label="Players followed" value={Math.round(mean(track.map((t) => t.followed))).toLocaleString("en-GB")}
              sub="Regulars checked a year later, each season" />
          </div>
          <TrackExplorer track={track} />
        </>
      )}
    </section>
  );
}
