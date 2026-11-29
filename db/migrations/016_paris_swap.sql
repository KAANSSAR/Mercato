-- PSG and Paris FC were matched to each other's API-Football team, so each showed the
-- other's crest, colours and squad. Swap their ids back, clear the crests so the media
-- job fetches the right ones, and mark both squads stale so the squads job redoes them first. db/overrides/clubs.csv pins PSG so the mapping can't redo it.
do $$
declare
  psg int;
  pfc int;
begin
  select api_football_id into psg from clubs where tm_club_id = 583;
  select api_football_id into pfc from clubs where name ilike 'paris fc';
  if psg = 85 then
    raise notice 'PSG already on 85, nothing to swap';
    return;
  end if;
  update clubs set api_football_id = null where tm_club_id = 583 or name ilike 'paris fc';
  update clubs set api_football_id = pfc, logo_url = null, squad_as_of = null where tm_club_id = 583;
  update clubs set api_football_id = psg, logo_url = null, squad_as_of = null where name ilike 'paris fc';
end $$;

select name, tm_club_id, api_football_id from clubs where tm_club_id = 583 or name ilike 'paris fc';
