-- bsd_player_match kept BSD's whole payload per player per match in a jsonb column (stats),
-- about 1.3 kB a row: 1.15 GB of a 500 MB free database. Keep only the numbers the model and
-- the site use, as plain columns, and rebuild the table so the space comes back at once
-- (an update in place would first double it).
--
-- Run in the Supabase SQL editor in one go. The first line lifts read-only mode if Supabase
-- has switched it on; it does nothing otherwise.

set default_transaction_read_only = off;

begin;

create table bsd_player_match_slim as
select bsd_event_id, bsd_player_id, mercato_id, bsd_team_id, club_id, minutes, rating, goals,
       assists, xg, xa, xgot, shots, key_passes,
       round(nullif(stats->>'big_chance_created', '')::numeric)::smallint            as big_chances,
       round(nullif(stats->>'progressive_ball_carries_count', '')::numeric)::smallint as prog_carries,
       round(nullif(stats->>'won_tackle', '')::numeric)::smallint                    as tackles_won,
       round(nullif(stats->>'interception', '')::numeric)::smallint                  as interceptions,
       round(nullif(stats->>'ball_recovery', '')::numeric)::smallint                 as recoveries,
       round(nullif(stats->>'aerial_won', '')::numeric)::smallint                    as aerials_won,
       round(nullif(stats->>'total_clearance', '')::numeric)::smallint               as clearances,
       round(nullif(stats->>'saves', '')::numeric)::smallint                         as saves,
       round(nullif(stats->>'touches', '')::numeric)::smallint                       as touches,
       nullif(stats->>'goals_prevented', '')::real                                   as goals_prevented
from bsd_player_match;

drop table bsd_player_match;
alter table bsd_player_match_slim rename to bsd_player_match;

alter table bsd_player_match add primary key (bsd_event_id, bsd_player_id);
alter table bsd_player_match add foreign key (bsd_event_id)
    references bsd_events (bsd_event_id) on delete cascade;
alter table bsd_player_match add foreign key (mercato_id) references players (mercato_id);
alter table bsd_player_match add foreign key (club_id) references clubs (id);
create index bsd_player_match_mid on bsd_player_match (mercato_id);

commit;

-- how big it is now
select pg_size_pretty(pg_total_relation_size('bsd_player_match')) as player_match,
       pg_size_pretty(pg_database_size(current_database())) as whole_database;
