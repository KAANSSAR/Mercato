-- Twin Finder (mercato.scouting.twins, weekly after the model).
-- One profile per top-five season, plus one career profile per player (season 0).
create table if not exists player_seasons (
    mercato_id     int not null references players(mercato_id),
    season         int not null,           -- season end year (2026 = 2025-26), 0 = career
    club_id        int references clubs(id),
    league         text,
    position_group text,
    line           text not null,          -- ATT, MID, DEF, GK
    age            real,
    minutes        int not null,
    metrics        jsonb not null,         -- {key: {v: value, z: score vs peers, p: percentile}}
    primary key (mercato_id, season)
);

-- Nearest seasons (season > 0, twins from any season) and nearest careers (season 0;
-- pool 'all' or 'active' = current top-five players only).
create table if not exists twins (
    mercato_id      int not null references players(mercato_id),
    season          int not null,
    pool            text not null check (pool in ('all', 'active')),
    rank            smallint not null,
    twin_mercato_id int not null references players(mercato_id),
    twin_season     int not null,
    distance        real not null,
    primary key (mercato_id, season, pool, rank)
);
create index if not exists twins_twin on twins (twin_mercato_id);
