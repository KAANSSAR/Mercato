-- Bzzoiro Sports Data (BSD): squads, per-match player stats and shots for the top five.
-- Replaces API-Football, whose free account was suspended for calling from GitHub's IPs.

alter table clubs  add column if not exists bsd_team_id int unique;
alter table id_map add column if not exists bsd_player_id int unique;

-- what the latest BSD squad says about each player
alter table players add column if not exists availability text;          -- available, injured, suspended, doubtful
alter table players add column if not exists injury_type text;
alter table players add column if not exists injury_return date;
alter table players add column if not exists last_played_at timestamptz;

-- one row per top-five league match we have pulled
create table if not exists bsd_events (
    bsd_event_id  int primary key,
    league        text not null,        -- Transfermarkt code: GB1, ES1, IT1, L1, FR1
    season        int  not null,        -- start year: 2026 = 2026/27
    kickoff       timestamptz not null,
    home_bsd_id   int,
    away_bsd_id   int,
    home_club_id  int references clubs(id),
    away_club_id  int references clubs(id),
    home_goals    int,
    away_goals    int,
    home_xg       real,
    away_xg       real,
    xg_estimated  boolean,              -- true when BSD estimated any xG itself
    pulled_at     timestamptz not null default now()
);
create index if not exists bsd_events_season on bsd_events (league, season);

-- one row per player per match: the match log
create table if not exists bsd_player_match (
    bsd_event_id  int not null references bsd_events(bsd_event_id) on delete cascade,
    bsd_player_id int not null,
    mercato_id    int references players(mercato_id),
    bsd_team_id   int,
    club_id       int references clubs(id),
    minutes       int,
    rating        real,
    goals         int,
    assists       int,
    xg            real,
    xa            real,
    xgot          real,
    shots         int,
    key_passes    int,
    stats         jsonb not null,       -- everything BSD sends, for later features
    primary key (bsd_event_id, bsd_player_id)
);
create index if not exists bsd_player_match_mid on bsd_player_match (mercato_id);

-- every shot, for shot maps and xG against
create table if not exists bsd_shots (
    bsd_event_id  int not null references bsd_events(bsd_event_id) on delete cascade,
    idx           int not null,         -- order within the match
    bsd_player_id int,
    mercato_id    int references players(mercato_id),
    home          boolean,
    minute        int,
    added         int,
    result        text,                 -- goal, save, miss, block, post
    situation     text,
    body          text,
    x             real,                 -- BSD's raw 0-100 pitch position (normalise by home/away)
    y             real,
    goal_x        real,                 -- where it crossed the goal line, when known
    goal_y        real,
    xg            real,
    xgot          real,
    xg_estimated  boolean,
    primary key (bsd_event_id, idx)
);
create index if not exists bsd_shots_mid on bsd_shots (mercato_id);
