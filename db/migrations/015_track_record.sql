-- Mercato's track record for the home page: the model re-run as of 1 July in past years,
-- with only what was known then, scored against what happened in the year after.
create table if not exists track_record (
    as_of          date primary key,
    model_version  text not null,
    players        int not null,
    metrics        jsonb not null,
    computed_at    timestamptz not null default now()
);
