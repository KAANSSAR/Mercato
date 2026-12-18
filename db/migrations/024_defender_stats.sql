-- What defenders are actually judged on (model v3.1): duels won and lost, times dribbled past,
-- aerials lost, passing and long balls, crosses, errors and blocks. About 20 MB once the last
-- five seasons are re-pulled. stats_v marks which matches have them (2) and which don't yet (1).

alter table bsd_player_match
    add column if not exists duels_won           smallint,
    add column if not exists duels_lost          smallint,
    add column if not exists aerials_lost        smallint,
    add column if not exists dribbled_past       smallint,
    add column if not exists tackles             smallint,
    add column if not exists passes              smallint,
    add column if not exists passes_accurate     smallint,
    add column if not exists long_balls          smallint,
    add column if not exists long_balls_accurate smallint,
    add column if not exists crosses             smallint,
    add column if not exists crosses_accurate    smallint,
    add column if not exists errors_shot         smallint,
    add column if not exists errors_goal         smallint,
    add column if not exists blocks              smallint;

alter table bsd_events add column if not exists stats_v smallint not null default 1;
create index if not exists bsd_events_stats_v on bsd_events (stats_v, season);
