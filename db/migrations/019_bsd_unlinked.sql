-- BSD players looked up and not found in our data, so the daily link job asks once only.
create table if not exists bsd_unlinked (
    bsd_player_id int primary key,
    name          text,
    birth_date    date,
    checked_at    timestamptz not null default now()
);
