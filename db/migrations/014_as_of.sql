-- "Accurate as of" dates for the site. A player's club is as old as the source that last
-- confirmed it: the Transfermarkt dataset (frozen at 6 July 2026, updates paused upstream)
-- or an API-Football squad list (refreshed by the daily squads job).
alter table players add column if not exists club_as_of date;
alter table players add column if not exists club_source text;  -- transfermarkt, api-football
alter table clubs   add column if not exists squad_as_of date;  -- last API-Football squad pull

update players set club_as_of = '2026-07-06', club_source = 'transfermarkt'
where club_as_of is null and club_id is not null;
