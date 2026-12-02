import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Count } from "@/components/count";
import { Loader } from "@/components/logo";
import { PlayerPhoto } from "@/components/media";
import { SearchBox } from "@/components/search-box";
import { TwinBoard } from "@/components/twins";
import { getProfiles, getTwinPool, getTwins, twinSuggestions } from "@/lib/data";
import { POSITION } from "@/lib/format";
import { LINE_NAME, seasonLabel, TWIN_METRICS } from "@/lib/twins";

export const metadata: Metadata = {
  title: "Twin Finder",
  description: "Whose season, or whose game, is closest to any player's? Nearest neighbours across every top-five league season since 2015-16.",
};

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function TwinsPage(props: PageProps<"/twins">) {
  return (
    <div className="rise mx-auto max-w-6xl px-5 pb-10 pt-10">
      <Suspense fallback={<Loader label="Finding twins" />}>
        <Twins searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Twins({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const id = Number(one(sp.player));
  if (!Number.isInteger(id) || id <= 0) return <Landing />;

  const profiles = await getProfiles(id);
  if (!profiles.length) return <Landing missing />;
  const seasons = profiles.filter((p) => p.season > 0);
  const career = profiles.find((p) => p.season === 0) ?? null;
  const want = one(sp.season);
  const target = want === "overall" ? career
    : seasons.find((p) => String(p.season) === want) ?? seasons[0] ?? career;
  if (!target) return <Landing missing />;
  const pool = target.season === 0 && one(sp.pool) === "active" ? "active" : "all";
  const [twins, stats] = await Promise.all([getTwins(id, target.season, pool), getTwinPool()]);

  const href = (season: string, p = pool) =>
    `/twins?player=${id}&season=${season}${season === "overall" && p === "active" ? "&pool=active" : ""}`;
  const club = target.season > 0 ? target.club : null;
  const surname = target.name.split(" ").slice(-1)[0];

  return (
    <>
      {/* who, and which version of him */}
      <section className="card relative overflow-hidden p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-accent/10 blur-3xl" />
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="label">Twin Finder</p>
            <h1 className="display mt-2 text-4xl leading-[1.25] sm:text-6xl">
              Who is {target.name}&apos;s{" "}
              <span className="rounded-md bg-accent px-2 text-bg [box-decoration-break:clone]">statistical twin?</span>
            </h1>
            <p className="mt-3 text-sm text-muted">
              {target.season > 0
                ? <>Every top-five {LINE_NAME[target.line] ?? "player"} season since {stats.first ? seasonLabel(stats.first) : "2015-16"}, against his {seasonLabel(target.season)}{club ? ` at ${club}` : ""}.</>
                : <>His whole career, averaged, against {pool === "active" ? "current top-five" : "every top-five"} {LINE_NAME[target.line] ?? "player"}{pool === "active" ? "" : " since " + (stats.first ? seasonLabel(stats.first) : "2015-16")}.</>}
            </p>
          </div>
          <div className="relative mx-auto flex flex-none flex-col items-center sm:mx-0">
            <div className="rounded-full p-1.5 ring-1 ring-line">
              <div className="rounded-full p-1 ring-2 ring-accent">
                <PlayerPhoto src={target.photo} name={target.name} size={132} />
              </div>
            </div>
            <span className="mt-3 rounded bg-panel-2 px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-muted ring-1 ring-line">
              {[club, target.season > 0 ? seasonLabel(target.season) : "career"].filter(Boolean).join(" · ")}
            </span>
            {target.age != null && target.season > 0 && (
              <span className="absolute -right-6 top-2 rotate-6 font-mono text-xs text-accent">age {Math.floor(target.age)}</span>
            )}
          </div>
        </div>

        {/* season or overall, and who to compare with */}
        <div className="mt-6 flex flex-col gap-3 border-t border-line pt-5">
          <div className="flex flex-wrap gap-1.5">
            {career && (
              <Link href={href("overall")} className={`chip ${target.season === 0 ? "border-accent bg-accent text-bg" : ""}`}>Overall</Link>
            )}
            {seasons.map((s) => (
              <Link key={s.season} href={href(String(s.season))}
                className={`chip ${target.season === s.season ? "border-accent bg-accent text-bg" : ""}`}>
                {seasonLabel(s.season)}
              </Link>
            ))}
          </div>
          {target.season === 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="label mr-1">Compare with</span>
              <Link href={href("overall", "all")} className={`chip ${pool === "all" ? "border-text bg-text text-bg" : ""}`}>Everyone since {stats.first ? seasonLabel(stats.first) : "2015-16"}</Link>
              <Link href={href("overall", "active")} className={`chip ${pool === "active" ? "border-text bg-text text-bg" : ""}`}>Current players only</Link>
            </div>
          )}
          <div className="max-w-sm">
            <SearchBox placeholder="Find another player's twin" pickPlayer="/twins?player={id}" />
          </div>
        </div>
      </section>

      {twins.length ? (
        <TwinBoard target={target} twins={twins} compareHref={`/compare?a=${id}&b={id}`} />
      ) : (
        <p className="card mt-6 p-6 text-sm text-muted">No twins found for this {target.season > 0 ? "season" : "profile"} yet.</p>
      )}

      <Method total={stats.seasons} careers={stats.careers} first={stats.first} last={stats.last} surname={surname} />
    </>
  );
}

function Method({ total, careers, first, last, surname }:
    { total: number; careers: number; first: number | null; last: number | null; surname: string }) {
  return (
    <section className="mt-6 grid gap-6 md:grid-cols-3">
      <div className="card p-6">
        <p className="label">Step 1 · The inputs</p>
        <p className="display mt-2 text-4xl"><Count>{`${TWIN_METRICS.length} metrics.`}</Count></p>
        <p className="mt-2 text-sm text-muted">
          Goals and assists per 90 (weighted by opponent), share of minutes, results and goals
          conceded against what was expected while he played, and how strong his opponents
          and team were. Each is scored against the same position in the same season.
        </p>
      </div>
      <div className="card p-6">
        <p className="label">Step 2 · The model</p>
        <p className="display mt-2 text-4xl">Nearest neighbour.</p>
        <p className="num mt-3 text-sm text-text">distance = √ Σ ({surname} − X)²</p>
        <p className="mt-2 text-sm text-muted">
          Summed over every metric. No weights and nothing fitted, so a twin is simply the
          season (or career) whose numbers sit closest. Lower is closer.
        </p>
      </div>
      <div className="card p-6">
        <p className="label">Step 3 · The pool</p>
        <p className="display mt-2 text-4xl"><Count>{`${total.toLocaleString("en-GB")} seasons.`}</Count></p>
        <p className="mt-2 text-sm text-muted">
          Every top-five league season with 1,200+ minutes{first && last ? `, ${seasonLabel(first)} to ${seasonLabel(last)}` : ""},
          and {careers.toLocaleString("en-GB")} careers. Twins stay within the same line (attack,
          midfield, defence, keepers). Shots, passes and tackles join the metrics with fuller match data.
        </p>
      </div>
    </section>
  );
}

async function Landing({ missing = false }: { missing?: boolean }) {
  const picks = await twinSuggestions(8);
  return (
    <>
      <section className="card relative overflow-hidden p-6 sm:p-10">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-accent/10 blur-3xl" />
        <p className="label">Twin Finder</p>
        <h1 className="display mt-2 text-5xl leading-[1.2] sm:text-7xl">
          Who is his <span className="rounded-md bg-accent px-2 text-bg [box-decoration-break:clone]">statistical twin?</span>
        </h1>
        <p className="mt-4 max-w-2xl text-muted">
          Pick any player. We find the seasons, or the whole careers, whose numbers sit closest to
          his, across every top-five league season since 2015-16.
        </p>
        {missing && (
          <p className="mt-3 text-sm text-warn">
            That player has no profile yet: he needs a top-five season with 1,200+ minutes.
          </p>
        )}
        <div className="mt-6 max-w-lg">
          <SearchBox big placeholder="Search a player" pickPlayer="/twins?player={id}" />
        </div>
      </section>
      {picks.length > 0 && (
        <section className="mt-6">
          <p className="label mb-3">Try one</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {picks.map((p) => (
              <Link key={p.id} href={`/twins?player=${p.id}`} className="card link-card group flex items-center gap-3 p-3">
                <PlayerPhoto src={p.photo} name={p.name} size={44} />
                <span className="min-w-0">
                  <span className="text-link block truncate font-medium">{p.name}</span>
                  <span className="block truncate text-xs text-muted">{[p.club, p.group ? POSITION[p.group] : null].filter(Boolean).join(" · ")}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
