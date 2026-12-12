-- BSD player profiles: the expert rating (for the "with expert ratings" toggle), contract
-- and wage (for contract-aware prices later), and attribute history. Refreshed weekly.
create table if not exists bsd_player_profile (
    bsd_player_id      int primary key,
    mercato_id         int references players(mercato_id),
    rating             real,         -- BSD's overall rating, 0-100
    potential          text,
    injury_risk        text,
    attributes         jsonb,        -- tactical, attacking, defending, technical, creativity
    attributes_history jsonb,        -- the same, one row a year
    strengths          jsonb,
    weaknesses         jsonb,
    contract_until     date,
    wage_eur_annual    bigint,
    height_cm          int,
    preferred_foot     text,
    fetched_at         timestamptz not null default now()
);
create index if not exists bsd_player_profile_mid on bsd_player_profile (mercato_id);
