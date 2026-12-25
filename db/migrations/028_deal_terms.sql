-- What a transfer fee is made of: the fixed part, the add-ons, the years it's paid over and
-- any sell-on clause, read by jobs/deal_terms.py from club filings and reports. One row per
-- deal, from the most trusted source found so far (rank 1 is best):
--   1 filing     a listed club's stock-exchange notice (Juventus, Benfica, Porto, Sporting,
--                Dortmund, Ajax, the Turkish clubs, ...)
--   2 club       the club's own announcement
--   3 reporter   a named transfer reporter (Romano, Ornstein, Plettenberg, Falk, Moretto, ...)
--   4 news       other news reports
--   5 transfermarkt
-- A deal is either historical (tm_player_id, from fee_history) or a recent move (mercato_id,
-- from club_moves). found = false means it was looked for and nothing usable came back, so
-- it isn't searched again until checked_at is old.
create table if not exists deal_terms (
    deal_key         text primary key,          -- 'tm:<id>:<date>' or 'm:<id>:<date>'
    tm_player_id     int,
    mercato_id       int,
    player_name      text not null,
    to_club_name     text,
    deal_date        date not null,
    headline_eur     numeric,                   -- the fee as usually reported, if known
    found            boolean not null,
    fixed_eur        numeric,
    addons_eur       numeric,
    addons_kind      text,                      -- realistic, difficult or unknown
    instalment_years real,
    sell_on_pct      real,
    effective_eur    numeric,                   -- fixed + half the add-ons, in today's money
    source_kind      text,
    source_rank      int,
    source_name      text,
    url              text,
    checked_at       timestamptz not null default now()
);
create index if not exists deal_terms_tm on deal_terms (tm_player_id, deal_date);
create index if not exists deal_terms_m on deal_terms (mercato_id, deal_date);
