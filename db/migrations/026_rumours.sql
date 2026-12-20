-- Transfer rumours (mercato.jobs.rumours) and confirmed moves (mercato.jobs.bsd_squads).
-- Only the facts are kept: who, from where, to where, the reported fee and stage, the
-- outlet and a link. Never the article's text.

-- Every article the job has read, so none is sent to the AI twice
create table if not exists rumour_items (
    url        text primary key,
    outlet     text not null,
    published  timestamptz,
    read_at    timestamptz not null default now(),
    n_rumours  smallint not null default 0
);

-- One row per player and destination club an article reports
create table if not exists rumour_reports (
    id            bigserial primary key,
    url           text not null references rumour_items(url) on delete cascade,
    outlet        text not null,
    published     timestamptz,
    player_name   text not null,
    mercato_id    int references players(mercato_id),
    from_club     text,
    from_club_id  int references clubs(id),
    to_club       text,
    to_club_id    int references clubs(id),
    kind          text not null default 'unknown'
                  check (kind in ('permanent', 'loan', 'free', 'extension', 'unknown')),
    stage         text not null default 'interest'
                  check (stage in ('interest', 'talks', 'bid', 'agreed', 'done', 'denied')),
    fee_eur       real,
    unique nulls not distinct (url, player_name, to_club)
);
create index if not exists rumour_reports_player on rumour_reports (mercato_id);
create index if not exists rumour_reports_published on rumour_reports (published);

-- Rumours: every report on the same player and destination over the last 90 days, as one
-- line. Probability comes from the furthest stage reported and how many outlets agree.
create or replace view rumours as
with r as (
    select *, coalesce(mercato_id::text, lower(player_name)) as pkey,
              coalesce(to_club_id::text, lower(coalesce(to_club, '?'))) as ckey,
              case stage when 'interest' then 1 when 'talks' then 2 when 'bid' then 3
                         when 'agreed' then 4 when 'done' then 5 else 0 end as stage_rank
    from rumour_reports
    where published > now() - interval '90 days' and kind <> 'extension'
), g as (
    select pkey, ckey,
           max(mercato_id) as mercato_id, max(player_name) as player_name,
           max(to_club_id) as to_club_id, max(to_club) as to_club,
           max(from_club_id) as from_club_id, max(from_club) as from_club,
           count(*) as n_reports, count(distinct outlet) as n_outlets,
           max(stage_rank) as stage_rank, min(published) as first_seen, max(published) as last_seen,
           percentile_cont(0.5) within group (order by fee_eur) as fee_eur,
           mode() within group (order by kind) as kind,
           array_agg(distinct outlet) as outlets,
           (array_agg(stage order by published desc))[1] as latest_stage,
           (array_agg(url order by published desc))[1] as latest_url
    from r group by pkey, ckey
)
select g.*,
       case when latest_stage = 'denied' then 'Low'
            when stage_rank >= 5 then 'Done'
            when stage_rank >= 4 or (stage_rank >= 3 and n_outlets >= 3) then 'Imminent'
            when stage_rank >= 3 or (stage_rank >= 2 and n_outlets >= 2) then 'High'
            when stage_rank >= 2 or n_outlets >= 2 then 'Medium'
            else 'Low' end as probability
from g;

-- Moves the daily squad check sees: a player listed by a new club (to_club_id null: he
-- left the top five)
create table if not exists club_moves (
    mercato_id    int not null references players(mercato_id),
    from_club_id  int references clubs(id),
    to_club_id    int references clubs(id),
    detected_on   date not null,
    primary key (mercato_id, detected_on)
);
create index if not exists club_moves_date on club_moves (detected_on);
