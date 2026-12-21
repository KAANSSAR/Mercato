-- History behind the data stories, kept by the track record's yearly refits: every player's
-- Mercato value as of 1 July each year (with only what was known then), and the fees paid in
-- the year after it next to the value he had going in. Transfermarkt ids; names as they were.
create table if not exists value_history (
    as_of          date not null,
    tm_player_id   int not null,
    name           text not null,
    tm_club_id     int,
    club_name      text,
    line           text,
    age            real,
    value_eur      numeric not null,
    tm_value_eur   numeric,
    regular        boolean not null,
    low_confidence boolean not null,
    primary key (as_of, tm_player_id)
);
create index if not exists value_history_top on value_history (as_of, value_eur desc);

create table if not exists fee_history (
    as_of           date not null,
    tm_player_id    int not null,
    transfer_date   date not null,
    from_tm_club_id int,
    from_club_name  text,
    to_tm_club_id   int,
    to_club_name    text,
    fee_eur         numeric not null,
    value_eur       numeric not null,
    tm_value_eur    numeric,
    regular         boolean not null,
    low_confidence  boolean not null,
    primary key (as_of, tm_player_id)
);
