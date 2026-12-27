import "server-only";
import { cacheLife } from "next/cache";
import type postgres from "postgres";
import { rows } from "./db";

// Every read is cached for an hour: the database only changes after a match or the nightly
// model run, and visitors never wait on it. Numbers come back from Postgres as strings and
// dates as Date objects, so each query maps rows to plain, serialisable values.

const num = (x: unknown): number | null => (x == null ? null : Number(x));
const iso = (x: unknown): string | null =>
  x == null ? null : x instanceof Date ? x.toISOString().slice(0, 10) : String(x);

export type Status = {
  live: boolean;
  reason: string | null;
  lastUpdate: string | null;
};

export async function getStatus(): Promise<Status> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select live_enabled, reason, last_live_update from service_status limit 1`);
  // fail closed: no row (or no database) means live is off
  if (!r.length) return { live: false, reason: null, lastUpdate: null };
  return { live: Boolean(r[0].live_enabled), reason: r[0].reason ?? null,
           lastUpdate: iso(r[0].last_live_update) };
}

export type PlayerCard = {
  id: number;
  name: string;
  photo: string | null;
  group: string | null;
  age: number | null;
  clubId: number | null;
  club: string | null;
  clubLogo: string | null;
  nationId: number | null;
  nation: string | null;
  flag: string | null;
  p50: number | null;
  tm: number | null;
  rating: number | null;
  lowConfidence: boolean;
  clubAsOf: string | null;
};

/** Which of the model's values to show. Transfer value: what a club would likely pay, with
 *  the market's league, club, Champions League and age terms (the default). Performance
 *  value: how he plays alone, which is what tells you where a price is heading. */
export type View = "transfer" | "performance";
export const VIEWS: View[] = ["transfer", "performance"];
export function asView(x: unknown): View {
  return x === "performance" ? "performance" : "transfer";
}

// the latest run of that value (runs from before v3.3 had no variant: the latest overall)
const RUN = (db: postgres.Sql, view: View) => db`coalesce(
  (select max(id) from model_runs where variant = ${view}), (select max(id) from model_runs))`;

// the latest model run's valuation and the latest Transfermarkt value, per player
const CARD = (db: postgres.Sql, view: View = "transfer") => db`
  select p.mercato_id, p.name, p.photo_url, p.position_group, p.club_as_of,
         date_part('year', age(p.birth_date))::int as age,
         c.id as club_id, c.name as club, c.logo_url as club_logo,
         n.id as nation_id, n.name as nation, n.flag_code,
         v.p50_eur, v.rating, coalesce(v.low_confidence, true) as low_confidence,
         t.value_eur as tm_value
  from players p
  left join clubs c on c.id = p.club_id
  left join nations n on n.id = p.nation_id
  left join valuations v on v.mercato_id = p.mercato_id
       and v.model_run_id = ${RUN(db, view)}
  left join lateral (select value_eur from tm_values tv where tv.mercato_id = p.mercato_id
                     order by as_of desc limit 1) t on true`;

function card(r: Record<string, unknown>): PlayerCard {
  return {
    id: Number(r.mercato_id), name: String(r.name), photo: (r.photo_url as string) ?? null,
    group: (r.position_group as string) ?? null, age: num(r.age),
    clubId: num(r.club_id), club: (r.club as string) ?? null,
    clubLogo: (r.club_logo as string) ?? null, nationId: num(r.nation_id), nation: (r.nation as string) ?? null,
    flag: (r.flag_code as string) ?? null, p50: num(r.p50_eur), tm: num(r.tm_value),
    rating: num(r.rating), lowConfidence: Boolean(r.low_confidence),
    clubAsOf: iso(r.club_as_of),
  };
}

export type Player = PlayerCard & {
  subPosition: string | null;
  foot: string | null;
  height: number | null;
  contractUntil: string | null;
  clubColours: [string | null, string | null];
  nationColours: [string | null, string | null];
  league: string | null;
  p10: number | null;
  p90: number | null;
  capped: boolean;
  drivers: Record<string, number>;
  components: Record<string, number | number[] | null>;
  tmAsOf: string | null;
  modelVersion: string | null;
  valuedAt: string | null;
  clubSource: string | null;
  inTop5: boolean;
  availability: string | null;
  injuryType: string | null;
  injuryReturn: string | null;
  view: View;
  breakdown: Breakdown | null;
  inputs: Record<string, [number, number]>;
};

/** How his value is reached: from a typical regular in his line, aged 27, through each
 *  step to his value. Steps add up to end exactly (to rounding). */
export type Breakdown = { start: number; age_ref: number; steps: [string, number][]; end: number };

export async function getPlayer(id: number, view: View = "transfer"): Promise<Player | null> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select p.mercato_id, p.name, p.photo_url, p.position_group, p.sub_position, p.foot,
           p.club_as_of, p.club_source, p.current_top5, m.run_at,
           p.availability, p.injury_type, p.injury_return,
           p.height_cm, coalesce(bp.contract_until, case when moved.after_tm then null else p.contract_until end)
             as contract_until, date_part('year', age(p.birth_date))::int as age,
           c.id as club_id, c.name as club, c.logo_url as club_logo, c.tm_competition,
           c.colour_primary as c1, c.colour_secondary as c2,
           n.id as nation_id, n.name as nation, n.flag_code, n.colour_primary as n1, n.colour_secondary as n2,
           v.p10_eur, v.p50_eur, v.p90_eur, v.shap, v.rating, v.components, v.breakdown, v.inputs,
           coalesce(v.low_confidence, true) as low_confidence, coalesce(v.capped, false) as capped,
           m.version, t.value_eur as tm_value, t.as_of as tm_as_of
    from players p
    left join clubs c on c.id = p.club_id
    left join nations n on n.id = p.nation_id
    left join model_runs m on m.id = ${RUN(db, view)}
    left join valuations v on v.mercato_id = p.mercato_id and v.model_run_id = m.id
    left join lateral (select value_eur, as_of from tm_values tv where tv.mercato_id = p.mercato_id
                       order by as_of desc limit 1) t on true
    -- contract end: BSD's weekly profile first; Transfermarkt's only if he hasn't moved since
    left join lateral (select b.contract_until from bsd_player_profile b
                       where b.mercato_id = p.mercato_id and b.contract_until is not null
                       order by b.fetched_at desc limit 1) bp on true
    left join lateral (select exists (select 1 from club_moves cm where cm.mercato_id = p.mercato_id
                         and cm.detected_on > coalesce(t.as_of, '1900-01-01'::date)) as after_tm) moved on true
    where p.mercato_id = ${id}`);
  if (!r.length) return null;
  const x = r[0];
  return {
    ...card(x),
    subPosition: x.sub_position ?? null, foot: x.foot ?? null, height: num(x.height_cm),
    contractUntil: iso(x.contract_until),
    clubColours: [x.c1 ?? null, x.c2 ?? null], nationColours: [x.n1 ?? null, x.n2 ?? null],
    league: x.tm_competition ?? null,
    p10: num(x.p10_eur), p90: num(x.p90_eur), capped: Boolean(x.capped),
    drivers: (x.shap as Record<string, number>) ?? {},
    components: (x.components as Record<string, number | number[] | null>) ?? {},
    tmAsOf: iso(x.tm_as_of), modelVersion: x.version ?? null,
    valuedAt: iso(x.run_at), clubSource: x.club_source ?? null, inTop5: Boolean(x.current_top5),
    availability: x.availability ?? null, injuryType: x.injury_type || null,
    injuryReturn: iso(x.injury_return),
    view, breakdown: (x.breakdown as Breakdown) ?? null,
    inputs: (x.inputs as Record<string, [number, number]>) ?? {},
  };
}

// ---------------------------------------------------------------- match data (BSD)

export type MatchRow = {
  eventId: number; date: string; home: boolean; league: string;
  opponent: string | null; opponentId: number | null; opponentLogo: string | null;
  scored: number | null; conceded: number | null;
  minutes: number; rating: number | null; goals: number; assists: number;
  xg: number | null; xa: number | null; shots: number; keyPasses: number;
};

export type Shot = {
  eventId: number; date: string; minute: number | null; opponent: string | null;
  x: number; y: number; xg: number | null; xgot: number | null;
  result: string | null; situation: string | null; body: string | null;
};

/** Seasons (start years) we hold match data for, newest first. */
export async function getMatchSeasons(id: number): Promise<number[]> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select distinct e.season from bsd_player_match b join bsd_events e using (bsd_event_id)
    where b.mercato_id = ${id} order by e.season desc`);
  return r.map((x) => Number(x.season));
}

/** His matches in one season, newest first. xG counts as 0 in a match with an xG feed
 * where he had no shot (BSD leaves it empty then). */
export async function getMatchLog(id: number, season: number): Promise<MatchRow[]> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select e.bsd_event_id, e.kickoff, e.league, e.home_goals, e.away_goals, e.home_xg,
           (b.bsd_team_id = e.home_bsd_id) as home,
           o.id as opp_id, o.name as opp, o.logo_url as opp_logo,
           b.minutes, b.rating, b.goals, b.assists, b.xg, b.xa, b.shots, b.key_passes
    from bsd_player_match b
    join bsd_events e using (bsd_event_id)
    left join clubs o on o.bsd_team_id =
      case when b.bsd_team_id = e.home_bsd_id then e.away_bsd_id else e.home_bsd_id end
    where b.mercato_id = ${id} and e.season = ${season} and coalesce(b.minutes, 0) > 0
    order by e.kickoff desc`);
  return r.map((x) => {
    const hasXg = x.home_xg != null;
    return {
      eventId: Number(x.bsd_event_id), date: iso(x.kickoff)!, home: Boolean(x.home), league: x.league,
      opponent: x.opp ?? null, opponentId: num(x.opp_id), opponentLogo: x.opp_logo ?? null,
      scored: num(x.home ? x.home_goals : x.away_goals), conceded: num(x.home ? x.away_goals : x.home_goals),
      minutes: Number(x.minutes ?? 0), rating: num(x.rating), goals: Number(x.goals ?? 0),
      assists: Number(x.assists ?? 0),
      xg: x.xg != null ? Number(x.xg) : hasXg ? 0 : null,
      xa: x.xa != null ? Number(x.xa) : hasXg ? 0 : null,
      shots: Number(x.shots ?? 0), keyPasses: Number(x.key_passes ?? 0),
    };
  });
}

/** Every shot he took in one season. BSD's x is the distance from the goal he attacked
 * and y the position across the pitch, both 0 to 100. */
export async function getShots(id: number, season: number): Promise<Shot[]> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select s.bsd_event_id, e.kickoff, s.minute, s.x, s.y, s.xg, s.xgot, s.result, s.situation, s.body,
           o.name as opp
    from bsd_shots s
    join bsd_events e using (bsd_event_id)
    left join clubs o on o.bsd_team_id = case when s.home then e.away_bsd_id else e.home_bsd_id end
    where s.mercato_id = ${id} and e.season = ${season} and s.x is not null
      and coalesce(s.situation, '') <> 'shootout'
    order by e.kickoff, s.idx`);
  return r.map((x) => ({
    eventId: Number(x.bsd_event_id), date: iso(x.kickoff)!, minute: num(x.minute), opponent: x.opp ?? null,
    x: Number(x.x), y: Number(x.y), xg: num(x.xg), xgot: num(x.xgot),
    result: x.result ?? null, situation: x.situation ?? null, body: x.body ?? null,
  }));
}

export async function getTmHistory(id: number): Promise<{ date: string; value: number }[]> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select as_of, value_eur from tm_values where mercato_id = ${id} order by as_of`);
  return r.map((x) => ({ date: iso(x.as_of)!, value: Number(x.value_eur) }));
}

export type Club = {
  id: number;
  name: string;
  logo: string | null;
  colours: [string | null, string | null];
  league: string | null;
  gfrRating: number | null;
  gfrRank: number | null;
  gfrAsOf: string | null;
  squadAsOf: string | null;
  valuedAt: string | null;
};

export async function getClub(id: number): Promise<Club | null> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select c.id, c.name, c.logo_url, c.colour_primary, c.colour_secondary, c.tm_competition,
           g.rating as gfr_rating, g.rank as gfr_rank, g.snapshot as gfr_as_of,
           coalesce(c.squad_as_of, (select min(p.club_as_of) from players p
                                    where p.club_id = c.id and p.current_top5)) as squad_as_of,
           (select run_at from model_runs order by id desc limit 1) as valued_at
    from clubs c left join lateral (
      -- the club's newest GFR rating, even if the very latest snapshot missed the match
      select rating, rank, snapshot from gfr_club_ratings r
      where r.tm_club_id = c.tm_club_id order by snapshot desc limit 1) g on true
    where c.id = ${id}`);
  if (!r.length) return null;
  const x = r[0];
  return { id: Number(x.id), name: x.name, logo: x.logo_url ?? null,
           colours: [x.colour_primary ?? null, x.colour_secondary ?? null],
           league: x.tm_competition ?? null, gfrRating: num(x.gfr_rating),
           gfrRank: num(x.gfr_rank), gfrAsOf: iso(x.gfr_as_of), squadAsOf: iso(x.squad_as_of),
           valuedAt: iso(x.valued_at) };
}

export async function getSquad(clubId: number): Promise<PlayerCard[]> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select * from (${CARD(db)}) s where s.club_id = ${clubId}
      and s.mercato_id in (select mercato_id from players where current_top5)
    order by s.p50_eur desc nulls last`);
  return r.map(card);
}

export type RankingKind = "top" | "under" | "over";

export async function getRanking(kind: RankingKind, groups: string[], limit = 50,
                                 view: View = "transfer"): Promise<PlayerCard[]> {
  "use cache";
  cacheLife("days");
  // under and over: regulars only (no low-confidence values), Transfermarkt €5m and up,
  // so a €1m bench player at 3x doesn't top the list. Always on performance value: the
  // backtest found its gap to Transfermarkt is what tells you where a price is heading
  // (transfer value already prices in the club and league, so its gap mostly doesn't)
  const run: View = kind === "top" ? view : "performance";
  const r = await rows((db) => db`
    select * from (${CARD(db, run)}) s
    where s.position_group = any(${groups}::text[]) and s.p50_eur is not null
      and s.mercato_id in (select mercato_id from players where current_top5)
      and (${kind}::text = 'top' or (not s.low_confidence and s.tm_value >= 5000000))
    order by case when ${kind}::text = 'top' then s.p50_eur
                  when ${kind}::text = 'under' then s.p50_eur / nullif(s.tm_value, 0)
                  else -(s.p50_eur / nullif(s.tm_value, 0)) end desc nulls last
    limit ${limit}`);
  return r.map(card);
}

export async function searchPlayers(q: string, limit = 40): Promise<PlayerCard[]> {
  "use cache";
  cacheLife("days");
  const term = q.trim();
  if (term.length < 2) return [];
  const r = await rows((db) => db`
    select * from (${CARD(db)}) s
    where extensions.unaccent(lower(s.name)) like '%' || extensions.unaccent(lower(${term}::text)) || '%'
    order by (extensions.unaccent(lower(s.name)) like extensions.unaccent(lower(${term}::text)) || '%') desc,
             s.p50_eur desc nulls last
    limit ${limit}`);
  return r.map(card);
}

export type TeamHit = {
  id: number;
  name: string;
  logo: string | null;
  flag: string | null;
  league: string | null;
  colours: [string | null, string | null];
};

export async function searchClubs(q: string, limit = 10): Promise<TeamHit[]> {
  "use cache";
  cacheLife("days");
  const term = q.trim();
  if (term.length < 2) return [];
  const r = await rows((db) => db`
    select id, name, logo_url, tm_competition, colour_primary, colour_secondary from clubs
    where current_top5 and extensions.unaccent(lower(name)) like '%' || extensions.unaccent(lower(${term}::text)) || '%'
    order by (extensions.unaccent(lower(name)) like extensions.unaccent(lower(${term}::text)) || '%') desc, name
    limit ${limit}`);
  return r.map((x) => ({ id: Number(x.id), name: x.name, logo: x.logo_url ?? null, flag: null,
                         league: x.tm_competition ?? null,
                         colours: [x.colour_primary ?? null, x.colour_secondary ?? null] }));
}

// nations with at least one player in the top five leagues: those are the ones with a page
const NATIONS_WITH_PLAYERS = (db: postgres.Sql) => db`
  select nation_id from players where current_top5 and nation_id is not null`;

export async function searchNations(q: string, limit = 6): Promise<TeamHit[]> {
  "use cache";
  cacheLife("days");
  const term = q.trim();
  if (term.length < 2) return [];
  const r = await rows((db) => db`
    select id, name, flag_code, colour_primary, colour_secondary from nations
    where id in (${NATIONS_WITH_PLAYERS(db)})
      and extensions.unaccent(lower(name)) like '%' || extensions.unaccent(lower(${term}::text)) || '%'
    order by (extensions.unaccent(lower(name)) like extensions.unaccent(lower(${term}::text)) || '%') desc, name
    limit ${limit}`);
  return r.map((x) => ({ id: Number(x.id), name: x.name, logo: null, flag: x.flag_code ?? null,
                         league: null,
                         colours: [x.colour_primary ?? null, x.colour_secondary ?? null] }));
}

export type Nation = {
  id: number;
  name: string;
  flag: string | null;
  colours: [string | null, string | null];
  fifaRank: number | null;
  fifaPoints: number | null;
  fifaRelease: string | null;
  confederation: string | null;
  valuedAt: string | null;
};

export async function getNation(id: number): Promise<Nation | null> {
  "use cache";
  cacheLife("days");
  // FIFA's names mostly match API-Football's; a few (Korea Republic, Türkiye) won't, and
  // those nations just show no FIFA rank
  const r = await rows((db) => db`
    select n.id, n.name, n.flag_code, n.colour_primary, n.colour_secondary,
           f.rank, f.points, f.release, f.confederation,
           (select run_at from model_runs order by id desc limit 1) as valued_at
    from nations n
    left join fifa_ranking_latest f
      on extensions.unaccent(lower(f.team)) = extensions.unaccent(lower(n.name))
    where n.id = ${id}`);
  if (!r.length) return null;
  const x = r[0];
  return { id: Number(x.id), name: x.name, flag: x.flag_code ?? null,
           colours: [x.colour_primary ?? null, x.colour_secondary ?? null],
           fifaRank: num(x.rank), fifaPoints: num(x.points), fifaRelease: iso(x.release),
           confederation: x.confederation ?? null, valuedAt: iso(x.valued_at) };
}

export async function getNationPlayers(nationId: number): Promise<PlayerCard[]> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select * from (${CARD(db)}) s where s.nation_id = ${nationId}
      and s.mercato_id in (select mercato_id from players where current_top5)
    order by s.p50_eur desc nulls last`);
  return r.map(card);
}

/** The nations with the most current top five players, for prerendering at build. */
export async function currentNationIds(limit: number): Promise<number[]> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select nation_id as id from players where current_top5 and nation_id is not null
    group by nation_id order by count(*) desc limit ${limit}`);
  return r.map((x) => Number(x.id));
}

export async function topPlayerIds(limit: number): Promise<number[]> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select mercato_id from valuations where model_run_id = (select max(id) from model_runs)
    order by p50_eur desc limit ${limit}`);
  return r.map((x) => Number(x.mercato_id));
}

/** The current top five clubs with the most valuable squads, for prerendering at build. */
export async function currentClubIds(limit: number): Promise<number[]> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select c.id from clubs c
    left join players p on p.club_id = c.id and p.current_top5
    left join valuations v on v.mercato_id = p.mercato_id
      and v.model_run_id = (select max(id) from model_runs)
    where c.current_top5
    group by c.id order by coalesce(sum(v.p50_eur), 0) desc limit ${limit}`);
  return r.map((x) => Number(x.id));
}

// ---------------------------------------------------------------- Mercato itself

export type ModelStats = {
  version: string | null;
  runAt: string | null;
  players: number;
  confident: number;
  rankAgreement: number | null;
  within50: number | null;
  clubs: number;
  gapBins: { label: string; n: number; top: Example[] }[];
  leagues: { league: string; mercato: number; tm: number; players: number; top: Example[] }[];
};

export type Example = { id: number; name: string; photo: string | null; club: string | null;
                        p50: number; tm: number | null };

const GAP_BINS = ["−50% or more", "−50 to −20%", "−20 to 0%", "0 to +20%", "+20 to +50%", "+50% or more"];

export async function getModelStats(): Promise<ModelStats | null> {
  "use cache";
  cacheLife("days");
  // current top five players with a confident value and a Transfermarkt value to compare
  const base = (db: postgres.Sql) => db`
    select v.p50_eur::float8 as p, t.value_eur::float8 as tm, c.tm_competition as league,
           v.low_confidence, p.mercato_id, p.name, p.photo_url, c.name as club
    from valuations v
    join players p on p.mercato_id = v.mercato_id and p.current_top5
    left join clubs c on c.id = p.club_id
    left join lateral (select value_eur from tm_values tv where tv.mercato_id = p.mercato_id
                       order by as_of desc limit 1) t on true
    where v.model_run_id = (select max(id) from model_runs)`;
  const [head, bins, leagues, run, examples] = await Promise.all([
    rows((db) => db`
      with x as (${base(db)}),
      r as (select rank() over (order by p) as rp, rank() over (order by tm) as rt, p, tm
            from x where not low_confidence and tm > 0)
      select (select count(*) from x) as players,
             (select count(*) from x where not low_confidence) as confident,
             (select corr(rp, rt) from r) as rank_agreement,
             (select avg((abs(ln(p / tm)) <= ln(1.5))::int) from r) as within50,
             (select count(distinct club_id) from players where current_top5) as clubs`),
    rows((db) => db`
      with x as (${base(db)})
      select width_bucket(ln(p / tm), array[ln(0.5), ln(0.8), 0, ln(1.2), ln(1.5)]) as b,
             count(*) as n
      from x where not low_confidence and tm > 0 group by 1 order by 1`),
    rows((db) => db`
      with x as (${base(db)})
      select league, sum(p) as mercato, sum(tm) as tm, count(*) as players
      from x where league = any(${["GB1", "ES1", "IT1", "L1", "FR1"]}::text[])
      group by league order by sum(p) desc`),
    rows((db) => db`select version, run_at from model_runs order by id desc limit 1`),
    // the five most valuable players in each gap bin and each league, for the click-through
    rows((db) => db`
      with x as (${base(db)}),
      y as (select x.*, width_bucket(ln(p / tm), array[ln(0.5), ln(0.8), 0, ln(1.2), ln(1.5)]) as b
            from x where not low_confidence and tm > 0)
      select 'bin' as kind, b::text as k, mercato_id, name, photo_url, club, p, tm from (
        select y.*, row_number() over (partition by b order by p desc) as rn from y) z where rn <= 5
      union all
      select 'league', league, mercato_id, name, photo_url, club, p, tm from (
        select x.*, row_number() over (partition by league order by p desc) as rn from x
        where league is not null) z where rn <= 5`),
  ]);
  const ex = (kind: string, k: string): Example[] => examples
    .filter((e) => e.kind === kind && e.k === k)
    .sort((a, b) => Number(b.p) - Number(a.p))
    .map((e) => ({ id: Number(e.mercato_id), name: e.name, photo: e.photo_url ?? null,
                   club: e.club ?? null, p50: Number(e.p), tm: num(e.tm) }));
  if (!head.length || !Number(head[0].players)) return null;
  const counts = new Map(bins.map((b) => [Number(b.b), Number(b.n)]));
  return {
    version: run[0]?.version ?? null, runAt: iso(run[0]?.run_at),
    players: Number(head[0].players), confident: Number(head[0].confident),
    rankAgreement: num(head[0].rank_agreement), within50: num(head[0].within50),
    clubs: Number(head[0].clubs),
    gapBins: GAP_BINS.map((label, i) => ({ label, n: counts.get(i) ?? 0, top: ex("bin", String(i)) })),
    leagues: leagues.map((l) => ({ league: l.league, mercato: Number(l.mercato), tm: Number(l.tm),
                                   players: Number(l.players), top: ex("league", l.league) })),
  };
}

export type TrackYear = {
  year: number;
  players: number;
  followed: number;
  rankAgreement: number;
  quintiles: number[];
  spread: number;
  topBeatPeers: number;
  fees: FeeCheck | null;
  feesAll: FeeCheck | null;
};

export type FeeCheck = { sales: number; mercatoMiss: number; tmMiss: number; mercatoBias: number;
                         tmBias: number; mercatoCloser: number; withinHalfMercato: number;
                         withinHalfTm: number };

function feeCheck(f: Record<string, number> | undefined): FeeCheck | null {
  if (!f) return null;
  return { sales: f.sales, mercatoMiss: f.mercato_miss, tmMiss: f.tm_miss,
           mercatoBias: f.mercato_bias ?? 0, tmBias: f.tm_bias ?? 0,
           mercatoCloser: f.mercato_closer, withinHalfMercato: f.within_half_mercato,
           withinHalfTm: f.within_half_tm };
}

export async function getTrackRecord(): Promise<TrackYear[]> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`select as_of, metrics from track_record order by as_of`);
  return r.map((x) => {
    const m = x.metrics as Record<string, unknown>;
    return {
      year: Number(iso(x.as_of)!.slice(0, 4)),
      players: Number(m.players), followed: Number(m.followed ?? 0),
      rankAgreement: Number(m.rank_agreement), quintiles: (m.quintiles as number[]) ?? [],
      spread: Number(m.spread), topBeatPeers: Number(m.top_beat_peers),
      fees: feeCheck(m.fees as Record<string, number> | undefined),
      feesAll: feeCheck(m.fees_all as Record<string, number> | undefined),
    };
  });
}

export type RunPoint = { id: number; version: string; runAt: string; players: number;
                         total: number; rankAgreement: number | null };

/** Every model run so far: grows by one point each time the model reruns. Rank agreement
 * against Transfermarkt's values as they stood on the run's day. */
export async function getRunHistory(): Promise<RunPoint[]> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    with v as (
      select r.id, r.version, r.run_at, v.p50_eur::float8 as p, v.low_confidence,
             (select value_eur from tm_values t where t.mercato_id = v.mercato_id
                and t.as_of <= r.run_at::date order by as_of desc limit 1)::float8 as tm
      from model_runs r join valuations v on v.model_run_id = r.id
      where r.variant in ('transfer', 'pure')),
    ranked as (
      select id, rank() over (partition by id order by p) as rp,
                 rank() over (partition by id order by tm) as rt
      from v where not low_confidence and tm > 0)
    select v.id, v.version, v.run_at, count(*) as players, sum(v.p) as total,
           (select corr(rp, rt) from ranked k where k.id = v.id) as rank_agreement
    from v group by v.id, v.version, v.run_at order by v.id`);
  return r.map((x) => ({ id: Number(x.id), version: x.version, runAt: iso(x.run_at)!,
                         players: Number(x.players), total: Number(x.total),
                         rankAgreement: num(x.rank_agreement) }));
}

// ---------------------------------------------------------------- other rankings

export type GfrClub = { rank: number; name: string; country: string; rating: number;
                        clubId: number | null; logo: string | null; colours: [string | null, string | null] };

/** Global Football Rankings' club table, newest snapshot, linked to our club pages where
 * matched. `country` is GFR's lowercase country slug, or null for the world. */
export async function getGfrClubs(country: string | null, limit = 100): Promise<{ rows: GfrClub[]; asOf: string | null }> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select g.rank, g.name, g.country, g.rating, g.snapshot, c.id as club_id, c.logo_url,
           c.colour_primary, c.colour_secondary
    from gfr_club_latest g left join clubs c on c.tm_club_id = g.tm_club_id
    where ${country}::text is null or g.country = ${country}
    order by g.rating desc limit ${limit}`);
  return {
    asOf: iso(r[0]?.snapshot),
    rows: r.map((x, i) => ({ rank: country ? i + 1 : Number(x.rank), name: x.name, country: x.country,
      rating: Number(x.rating), clubId: num(x.club_id), logo: x.logo_url ?? null,
      colours: [x.colour_primary ?? null, x.colour_secondary ?? null] })),
  };
}

export type GfrLeague = { rank: number; name: string; country: string; rating: number; ours: string | null };

export async function getGfrLeagues(limit = 60): Promise<{ rows: GfrLeague[]; asOf: string | null }> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select rank, name, country, rating, snapshot, tm_competition_id from gfr_league_latest
    order by rating desc limit ${limit}`);
  return { asOf: iso(r[0]?.snapshot),
           rows: r.map((x) => ({ rank: Number(x.rank), name: x.name, country: x.country,
             rating: Number(x.rating), ours: x.tm_competition_id ?? null })) };
}

export type FifaRow = { rank: number; team: string; points: number; confederation: string | null;
                        nationId: number | null; flag: string | null };

export async function getFifaRanking(limit = 211): Promise<{ rows: FifaRow[]; asOf: string | null }> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select f.rank, f.team, f.points, f.confederation, f.release, n.id as nation_id, n.flag_code
    from fifa_ranking_latest f
    left join nations n on extensions.unaccent(lower(n.name)) = extensions.unaccent(lower(f.team))
    order by f.rank limit ${limit}`);
  return { asOf: iso(r[0]?.release),
           rows: r.map((x) => ({ rank: Number(x.rank), team: x.team, points: Number(x.points),
             confederation: x.confederation ?? null, nationId: num(x.nation_id), flag: x.flag_code ?? null })) };
}

// ---------- Twin Finder ----------

export type Metric = { v: number; z: number; p: number };
export type Profile = {
  id: number;
  name: string;
  photo: string | null;
  group: string | null;
  line: string;
  season: number;            // season end year (2026 = 2025-26); 0 = career
  clubId: number | null;
  club: string | null;
  clubLogo: string | null;
  age: number | null;
  minutes: number;
  metrics: Record<string, Metric>;
  seasons: number | null;    // career only: how many seasons, from first to last
  first: number | null;
  last: number | null;
  active: boolean;           // a current top-five player
  inPool: boolean;           // a regular's season (900+ minutes): can be someone's twin
};
export type Twin = Profile & { rank: number; distance: number };

function profile(r: Record<string, unknown>): Profile {
  const m = (r.metrics as Record<string, unknown>) ?? {};
  const metrics: Record<string, Metric> = {};
  for (const [k, v] of Object.entries(m)) if (v && typeof v === "object") metrics[k] = v as Metric;
  return {
    id: Number(r.mercato_id), name: String(r.name), photo: (r.photo_url as string) ?? null,
    group: (r.position_group as string) ?? null, line: String(r.line), season: Number(r.season),
    clubId: num(r.club_id), club: (r.club as string) ?? null, clubLogo: (r.club_logo as string) ?? null,
    age: num(r.age), minutes: Number(r.minutes), metrics,
    seasons: num(m.seasons), first: num(m.first), last: num(m.last), active: Boolean(r.current_top5),
    inPool: m.pool !== false,
  };
}

const PROFILE = (db: postgres.Sql) => db`
  select s.mercato_id, s.season, s.line, s.age, s.minutes, s.metrics,
         coalesce(s.position_group, p.position_group) as position_group,
         p.name, p.photo_url, p.current_top5, c.id as club_id, c.name as club, c.logo_url as club_logo
  from player_seasons s
  join players p on p.mercato_id = s.mercato_id
  left join clubs c on c.id = s.club_id`;

/** Every season profile of a player, newest first, then his career profile (season 0). */
export async function getProfiles(id: number): Promise<Profile[]> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select * from (${PROFILE(db)}) x where x.mercato_id = ${id}
    order by (x.season = 0), x.season desc`);
  return r.map(profile);
}

/** The nearest seasons (season > 0) or careers (season 0, pool all or active). */
export async function getTwins(id: number, season: number, pool: "all" | "active"): Promise<Twin[]> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select x.*, t.rank, t.distance
    from twins t
    join (${PROFILE(db)}) x on x.mercato_id = t.twin_mercato_id and x.season = t.twin_season
    where t.mercato_id = ${id} and t.season = ${season} and t.pool = ${season === 0 ? pool : "all"}
    order by t.rank`);
  return r.map((x) => ({ ...profile(x), rank: Number(x.rank), distance: Number(x.distance) }));
}

/** The most valuable current players, those with a twin profile first: suggestions for
 *  the Twin Finder and Compare. */
export async function topCards(limit = 8): Promise<PlayerCard[]> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select s.* from (${CARD(db)}) s
    join players p on p.mercato_id = s.mercato_id and p.current_top5
    where s.p50_eur is not null
    order by exists (select 1 from player_seasons ps where ps.mercato_id = s.mercato_id) desc,
             s.p50_eur desc
    limit ${limit}`);
  return r.map(card);
}

export type TwinPool = { seasons: number; careers: number; first: number | null; last: number | null };

/** How big the Twin Finder's pool is, for its method notes. */
export async function getTwinPool(): Promise<TwinPool> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select count(*) filter (where season > 0) as seasons, count(*) filter (where season = 0) as careers,
           min(season) filter (where season > 0) as first, max(season) as last
    from player_seasons`);
  const x = r[0] ?? {};
  return { seasons: Number(x.seasons ?? 0), careers: Number(x.careers ?? 0),
           first: num(x.first), last: num(x.last) };
}

// ---------------------------------------------------------------- transfers

export type Probability = "Done" | "Imminent" | "High" | "Medium" | "Low";
export const PROBABILITIES: Probability[] = ["Imminent", "High", "Medium", "Low"];

export type Side = { id: number | null; name: string | null; logo: string | null };
export type Rumour = {
  playerId: number | null; player: string; photo: string | null; group: string | null;
  age: number | null; from: Side; to: Side; kind: string; probability: Probability;
  fee: number | null; value: number | null; tm: number | null;
  reports: number; outlets: string[]; firstSeen: string | null; lastSeen: string | null;
  url: string;
};

const RUMOUR = (db: postgres.Sql) => db`
  select r.*, p.name as our_name, p.photo_url, p.position_group,
         date_part('year', age(p.birth_date))::int as age,
         fc.name as from_name, fc.logo_url as from_logo, fc.tm_competition as from_league,
         tc.name as to_name, tc.logo_url as to_logo, tc.tm_competition as to_league,
         v.p50_eur, t.value_eur as tm_value
  from rumours r
  left join players p on p.mercato_id = r.mercato_id
  left join clubs fc on fc.id = coalesce(r.from_club_id, p.club_id)
  left join clubs tc on tc.id = r.to_club_id
  left join valuations v on v.mercato_id = r.mercato_id and v.model_run_id = ${RUN(db, "transfer")}
  left join lateral (select value_eur from tm_values tv where tv.mercato_id = r.mercato_id
                     order by as_of desc limit 1) t on true`;

function rumour(x: Record<string, unknown>): Rumour {
  return {
    playerId: num(x.mercato_id), player: String(x.our_name ?? x.player_name),
    photo: (x.photo_url as string) ?? null, group: (x.position_group as string) ?? null, age: num(x.age),
    from: { id: num(x.from_club_id) ?? null, name: (x.from_name ?? x.from_club ?? null) as string | null,
            logo: (x.from_logo as string) ?? null },
    to: { id: num(x.to_club_id), name: (x.to_name ?? x.to_club ?? null) as string | null,
          logo: (x.to_logo as string) ?? null },
    kind: String(x.kind ?? "unknown"), probability: x.probability as Probability,
    fee: num(x.fee_eur), value: num(x.p50_eur), tm: num(x.tm_value),
    reports: Number(x.n_reports), outlets: (x.outlets as string[]) ?? [],
    firstSeen: iso(x.first_seen), lastSeen: iso(x.last_seen), url: String(x.latest_url),
  };
}

/** Rumours from the last 90 days, newest or biggest first. `league` filters on either club. */
export async function getRumours(opts: { probability: Probability | null; league: string | null;
                                         sort: "recent" | "fee"; limit?: number }): Promise<Rumour[]> {
  "use cache";
  cacheLife("hours");
  const { probability, league, sort, limit = 100 } = opts;
  const r = await rows((db) => db`
    select * from (${RUMOUR(db)}) x
    where x.probability <> 'Done'
      ${probability ? db`and x.probability = ${probability}` : db``}
      ${league ? db`and (x.to_league = ${league} or x.from_league = ${league})` : db``}
    order by ${sort === "fee" ? db`x.fee_eur desc nulls last, x.last_seen desc` : db`x.last_seen desc`}
    limit ${limit}`);
  return r.map(rumour);
}

export async function getPlayerRumours(id: number): Promise<Rumour[]> {
  "use cache";
  cacheLife("hours");
  const r = await rows((db) => db`
    select * from (${RUMOUR(db)}) x where x.mercato_id = ${id}
    order by x.stage_rank desc, x.last_seen desc limit 6`);
  return r.map(rumour);
}

export type Move = {
  playerId: number; player: string; photo: string | null; group: string | null; age: number | null;
  from: Side; to: Side; date: string | null; fee: number | null; value: number | null;
  tm: number | null; source: "squads" | "reported"; terms: DealTerms | null;
};

/** How a fee is made up, from club filings or reports (jobs/deal_terms.py). */
export type DealTerms = {
  fixed: number; addons: number | null; addonsKind: string | null; years: number | null;
  sellOn: number | null; effective: number | null; sourceKind: string; sourceName: string | null;
  url: string | null;
};
const dealTerms = (x: postgres.Row): DealTerms | null => x.dt_fixed == null ? null : {
  fixed: Number(x.dt_fixed), addons: num(x.dt_addons), addonsKind: x.dt_addons_kind ?? null,
  years: num(x.dt_years), sellOn: num(x.dt_sell_on), effective: num(x.dt_effective),
  sourceKind: String(x.dt_source_kind), sourceName: x.dt_source_name ?? null, url: x.dt_url ?? null,
};

/** Done deals: moves the daily squad lists show, with the fee if the news reported one,
 *  and signings reported as done that the squad lists haven't caught up with yet. */
export async function getMoves(league: string | null, limit = 100): Promise<Move[]> {
  "use cache";
  cacheLife("hours");
  const r = await rows((db) => db`
    with m as (
      select cm.mercato_id, cm.from_club_id, cm.to_club_id, cm.detected_on as date, 'squads' as source,
             (select percentile_cont(0.5) within group (order by rr.fee_eur) from rumour_reports rr
              where rr.mercato_id = cm.mercato_id and rr.to_club_id = cm.to_club_id
                and rr.stage in ('agreed', 'done') and rr.published > cm.detected_on - 120) as fee_eur
      from club_moves cm
      union all
      select r.mercato_id, r.from_club_id, r.to_club_id, r.last_seen::date, 'reported', r.fee_eur
      from rumours r
      where r.probability = 'Done' and r.mercato_id is not null and not exists (
        select 1 from club_moves cm where cm.mercato_id = r.mercato_id
          and cm.to_club_id is not distinct from r.to_club_id)
    )
    select m.*, p.name, p.photo_url, p.position_group, date_part('year', age(p.birth_date))::int as age,
           fc.name as from_name, fc.logo_url as from_logo, tc.name as to_name, tc.logo_url as to_logo,
           v.p50_eur, t.value_eur as tm_value,
           d.fixed_eur as dt_fixed, d.addons_eur as dt_addons, d.addons_kind as dt_addons_kind,
           d.instalment_years as dt_years, d.sell_on_pct as dt_sell_on, d.effective_eur as dt_effective,
           d.source_kind as dt_source_kind, d.source_name as dt_source_name, d.url as dt_url
    from m join players p on p.mercato_id = m.mercato_id
    left join clubs fc on fc.id = m.from_club_id
    left join clubs tc on tc.id = m.to_club_id
    left join valuations v on v.mercato_id = m.mercato_id and v.model_run_id = ${RUN(db, "transfer")}
    left join lateral (select value_eur from tm_values tv where tv.mercato_id = m.mercato_id
                       order by as_of desc limit 1) t on true
    left join lateral (select * from deal_terms dt where dt.found and dt.mercato_id = m.mercato_id
                         and abs(dt.deal_date - m.date) <= 120
                       order by dt.source_rank, abs(dt.deal_date - m.date) limit 1) d on true
    ${league ? db`where fc.tm_competition = ${league} or tc.tm_competition = ${league}` : db``}
    order by m.date desc, m.fee_eur desc nulls last
    limit ${limit}`);
  return r.map((x) => ({
    playerId: Number(x.mercato_id), player: String(x.name), photo: x.photo_url ?? null,
    group: x.position_group ?? null, age: num(x.age),
    from: { id: num(x.from_club_id), name: x.from_name ?? null, logo: x.from_logo ?? null },
    to: { id: num(x.to_club_id), name: x.to_name ?? null, logo: x.to_logo ?? null },
    date: iso(x.date), value: num(x.p50_eur), tm: num(x.tm_value),
    source: x.source as "squads" | "reported", terms: dealTerms(x),
    fee: num(x.fee_eur) ?? (x.dt_fixed == null ? null : Number(x.dt_fixed) + Number(x.dt_addons ?? 0)),
  }));
}

// ---------------------------------------------------------------------------------------------
// Data stories: the track record's yearly refits, kept per player (value_history) and against
// the fees paid in the year after each refit (fee_history). Transfermarkt ids, linked to our
// players and clubs where we have them.

export type TopPlayer = {
  year: number; rank: number; tmId: number; name: string; club: string | null; clubId: number | null;
  line: string | null; age: number | null; value: number; tmValue: number | null;
  playerId: number | null; photo: string | null;
};

export async function getTopByYear(n = 10): Promise<TopPlayer[]> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    select x.*, m.mercato_id, p.photo_url, c.id as club_id from (
      select h.*, row_number() over (partition by h.as_of order by h.value_eur desc) as rank
      from value_history h where h.regular
    ) x
    left join id_map m on m.tm_player_id = x.tm_player_id
    left join players p on p.mercato_id = m.mercato_id
    left join clubs c on c.tm_club_id = x.tm_club_id
    where x.rank <= ${n}
    order by x.as_of, x.rank`);
  return r.map((x) => ({
    year: Number(iso(x.as_of)!.slice(0, 4)), rank: Number(x.rank), tmId: Number(x.tm_player_id),
    name: String(x.name),
    club: x.club_name ?? null, clubId: num(x.club_id), line: x.line ?? null,
    age: x.age == null ? null : Math.floor(Number(x.age)), value: Number(x.value_eur),
    tmValue: num(x.tm_value_eur), playerId: num(x.mercato_id), photo: x.photo_url ?? null,
  }));
}

export type ClubSpend = {
  club: string; clubId: number | null; logo: string | null; deals: number;
  premium: number; paid: number; valued: number;
};
export type ClubHindsight = {
  club: string; clubId: number | null; logo: string | null; deals: number;
  kept: number; // a year on, the typical signing was worth this share of his fee
};
export type Deal = {
  year: number; date: string; name: string; playerId: number | null; from: string | null;
  to: string | null; toId: number | null; fee: number; value: number; tm: number | null;
  premium: number; later: number | null; stayed: boolean | null;
};
export type Overpay = { clubs: ClubSpend[]; hindsight: ClubHindsight[]; over: Deal[];
                        under: Deal[]; byYear: { year: number; deals: number; premium: number }[];
                        deals: number; split: Split };
/** Fees whose make-up we know: the headline against the guaranteed part (deal_terms). */
export type Split = {
  deals: number; official: number; headline: number; fixed: number; addons: number;
  headlinePremium: number | null; effectivePremium: number | null;
  clubs: { club: string; clubId: number | null; logo: string | null; deals: number;
           headlinePremium: number; effectivePremium: number }[];
};
// a club needs this many fees with a known make-up to be compared
export const SPLIT_MIN_DEALS = 5;

// a buying club needs this many fees for its median to mean anything
export const OVERPAY_MIN_DEALS = 10;
// single deals need a real fee to be a story
export const OVERPAY_MIN_FEE = 20_000_000;

// Each fee against a fair price going in: the middle (geometric mean) of Mercato's value and
// Transfermarkt's, so neither one's miss alone makes a deal look dear or cheap. A single deal
// only counts as an overpay when the fee beat both, and a bargain when it was under both.
// "A year on" is the player's value the next 1 July, from the same yearly refits (for clubs,
// the same middle of Mercato's and Transfermarkt's).
export async function getOverpay(): Promise<Overpay> {
  "use cache";
  cacheLife("days");
  const [clubs, hindsight, over, under, years] = await Promise.all([
    rows((db) => db`
      with f as (select f.*, sqrt(f.value_eur * coalesce(f.tm_value_eur, f.value_eur)) as fair
                 from fee_history f where f.regular and not f.low_confidence)
      select f.to_club_name, c.id as club_id, c.logo_url, count(*) as deals,
             percentile_cont(0.5) within group (order by f.fee_eur / f.fair) - 1 as premium,
             sum(f.fee_eur) as paid, sum(f.fair) as valued
      from f left join clubs c on c.tm_club_id = f.to_tm_club_id
      where f.to_club_name is not null
      group by f.to_tm_club_id, f.to_club_name, c.id, c.logo_url
      having count(*) >= ${OVERPAY_MIN_DEALS}
      order by premium desc`),
    rows((db) => db`
      select f.to_club_name, c.id as club_id, c.logo_url, count(*) as deals,
             percentile_cont(0.5) within group
               (order by sqrt(h.value_eur * coalesce(h.tm_value_eur, h.value_eur)) / f.fee_eur) as kept
      from fee_history f
      join value_history h on h.tm_player_id = f.tm_player_id
                          and h.as_of = (f.as_of + interval '1 year')::date
      left join clubs c on c.tm_club_id = f.to_tm_club_id
      where f.regular and not f.low_confidence and f.to_club_name is not null
      group by f.to_tm_club_id, f.to_club_name, c.id, c.logo_url
      having count(*) >= ${OVERPAY_MIN_DEALS}
      order by kept desc`),
    deals(db => db`f.fee_eur > greatest(f.value_eur, coalesce(f.tm_value_eur, 0))`,
          db => db`greatest(f.value_eur, coalesce(f.tm_value_eur, 0))`, "desc"),
    deals(db => db`f.fee_eur < least(f.value_eur, coalesce(f.tm_value_eur, f.value_eur))`,
          db => db`least(f.value_eur, coalesce(f.tm_value_eur, f.value_eur))`, "asc"),
    rows((db) => db`
      select as_of, count(*) as deals,
             percentile_cont(0.5) within group
               (order by fee_eur / sqrt(value_eur * coalesce(tm_value_eur, value_eur))) - 1 as premium
      from fee_history where regular and not low_confidence group by as_of order by as_of`),
  ]);
  const split = await getSplit();
  const club = (x: postgres.Row) => ({
    club: String(x.to_club_name), clubId: num(x.club_id), logo: x.logo_url ?? null,
    deals: Number(x.deals),
  });
  return {
    clubs: clubs.map((x) => ({ ...club(x), premium: Number(x.premium), paid: Number(x.paid),
                               valued: Number(x.valued) })),
    hindsight: hindsight.map((x) => ({ ...club(x), kept: Number(x.kept) })),
    over, under,
    byYear: years.map((x) => ({ year: Number(iso(x.as_of)!.slice(0, 4)), deals: Number(x.deals),
                                premium: Number(x.premium) })),
    deals: years.reduce((s, x) => s + Number(x.deals), 0),
    split,
  };
}

async function getSplit(): Promise<Split> {
  const base = (db: postgres.Sql) => db`
    select f.*, d.fixed_eur, coalesce(d.addons_eur, 0) as addons_eur, d.effective_eur, d.source_rank,
           sqrt(f.value_eur * coalesce(f.tm_value_eur, f.value_eur)) as fair
    from fee_history f
    join deal_terms d on d.deal_key = 'tm:' || f.tm_player_id || ':' || f.transfer_date and d.found
    where f.regular and not f.low_confidence`;
  const [[t], clubs] = await Promise.all([
    rows((db) => db`
      with s as (${base(db)})
      select count(*) as deals, count(*) filter (where source_rank <= 2) as official,
             sum(fee_eur) as headline, sum(fixed_eur) as fixed, sum(addons_eur) as addons,
             percentile_cont(0.5) within group (order by fee_eur / fair) - 1 as hp,
             percentile_cont(0.5) within group (order by effective_eur / fair) - 1 as ep
      from s`),
    rows((db) => db`
      with s as (${base(db)})
      select s.to_club_name, c.id as club_id, c.logo_url, count(*) as deals,
             percentile_cont(0.5) within group (order by fee_eur / fair) - 1 as hp,
             percentile_cont(0.5) within group (order by effective_eur / fair) - 1 as ep
      from s left join clubs c on c.tm_club_id = s.to_tm_club_id
      where s.to_club_name is not null
      group by s.to_tm_club_id, s.to_club_name, c.id, c.logo_url
      having count(*) >= ${SPLIT_MIN_DEALS}
      order by hp desc`),
  ]);
  return {
    deals: Number(t?.deals ?? 0), official: Number(t?.official ?? 0), headline: Number(t?.headline ?? 0),
    fixed: Number(t?.fixed ?? 0), addons: Number(t?.addons ?? 0),
    headlinePremium: num(t?.hp), effectivePremium: num(t?.ep),
    clubs: clubs.map((x) => ({
      club: String(x.to_club_name), clubId: num(x.club_id), logo: x.logo_url ?? null,
      deals: Number(x.deals), headlinePremium: Number(x.hp), effectivePremium: Number(x.ep),
    })),
  };
}

type Frag = postgres.Sql;

/** Single deals of OVERPAY_MIN_FEE or more that pass `where`, furthest from `ref` first. */
async function deals(where: (db: Frag) => postgres.PendingQuery<postgres.Row[]>,
                     ref: (db: Frag) => postgres.PendingQuery<postgres.Row[]>,
                     dir: "asc" | "desc", limit = 10): Promise<Deal[]> {
  const r = await rows((db) => db`
    select f.*, h.name, f.fee_eur / ${ref(db)} - 1 as premium, m.mercato_id, c.id as to_id,
           n.value_eur as later, n.tm_club_id as later_club
    from fee_history f
    join value_history h on h.as_of = f.as_of and h.tm_player_id = f.tm_player_id
    left join value_history n on n.tm_player_id = f.tm_player_id
                             and n.as_of = (f.as_of + interval '1 year')::date
    left join id_map m on m.tm_player_id = f.tm_player_id
    left join clubs c on c.tm_club_id = f.to_tm_club_id
    where f.regular and not f.low_confidence and f.fee_eur >= ${OVERPAY_MIN_FEE} and ${where(db)}
    order by f.fee_eur / ${ref(db)} ${dir === "desc" ? db`desc` : db`asc`}
    limit ${limit}`);
  return r.map((x) => ({
    year: Number(iso(x.as_of)!.slice(0, 4)), date: iso(x.transfer_date)!,
    name: String(x.name), playerId: num(x.mercato_id),
    from: x.from_club_name ?? null, to: x.to_club_name ?? null, toId: num(x.to_id),
    fee: Number(x.fee_eur), value: Number(x.value_eur), tm: num(x.tm_value_eur),
    premium: Number(x.premium), later: num(x.later),
    stayed: x.later == null ? null : Number(x.later_club) === Number(x.to_tm_club_id),
  }));
}

// ---------------------------------------------------------------------------------------------
// A player's transfer history: every move in the Transfermarkt dataset, then recent moves the
// squad lists caught, each with the split of the fee where a filing or report gave it.

export type HistoryMove = {
  date: string; kind: string | null; from: Side; to: Side; fee: number | null;
  tmValue: number | null; mercatoThen: number | null; terms: DealTerms | null;
};

export async function getTransferHistory(id: number): Promise<HistoryMove[]> {
  "use cache";
  cacheLife("days");
  const r = await rows((db) => db`
    with im as (select tm_player_id from id_map where mercato_id = ${id} limit 1),
    t as (
      select transfer_date as date, kind, fee_eur, value_eur, from_club_id, to_club_id
      from transfers where mercato_id = ${id}
      union all
      select cm.detected_on, 'transfer', null, null, cm.from_club_id, cm.to_club_id
      from club_moves cm
      where cm.mercato_id = ${id} and cm.detected_on >
        coalesce((select max(transfer_date) from transfers where mercato_id = ${id}), '1900-01-01'::date) + 30
    )
    select t.*, fc.name as from_name, fc.logo_url as from_logo, tc.name as to_name, tc.logo_url as to_logo,
           fc.current_top5 as from_top5, tc.current_top5 as to_top5, case when h.low_confidence then null
             when h.value_eur > 0 and h.tm_value_eur > 0 then sqrt(h.value_eur * h.tm_value_eur)
           end as mercato_then,
           d.fixed_eur as dt_fixed, d.addons_eur as dt_addons, d.addons_kind as dt_addons_kind,
           d.instalment_years as dt_years, d.sell_on_pct as dt_sell_on, d.effective_eur as dt_effective,
           d.source_kind as dt_source_kind, d.source_name as dt_source_name, d.url as dt_url
    from t
    left join clubs fc on fc.id = t.from_club_id
    left join clubs tc on tc.id = t.to_club_id
    left join value_history h on h.tm_player_id = (select tm_player_id from im)
      and h.as_of = make_date((extract(year from t.date) - case when extract(month from t.date) >= 7 then 0 else 1 end)::int, 7, 1)
    left join lateral (
      select * from deal_terms dt
      where dt.found and (t.fee_eur is not null or t.kind = 'transfer')
        and (dt.mercato_id = ${id} or dt.tm_player_id = (select tm_player_id from im))
        and abs(dt.deal_date - t.date) <= 120
      order by dt.source_rank, abs(dt.deal_date - t.date) limit 1) d on true
    order by t.date desc`);
  return r.map((x) => ({
    date: iso(x.date)!, kind: x.kind ?? null,
    // only clubs with a page of their own (the top five leagues) link
    from: { id: x.from_top5 ? num(x.from_club_id) : null, name: x.from_name ?? null, logo: x.from_logo ?? null },
    to: { id: x.to_top5 ? num(x.to_club_id) : null, name: x.to_name ?? null, logo: x.to_logo ?? null },
    fee: num(x.fee_eur) ?? (x.dt_fixed == null ? null : Number(x.dt_fixed) + Number(x.dt_addons ?? 0)),
    tmValue: num(x.value_eur), mercatoThen: num(x.mercato_then), terms: dealTerms(x),
  }));
}
