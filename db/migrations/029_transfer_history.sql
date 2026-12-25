-- Transfer history on player pages: the kind of each move (worked out from the dataset, which
-- only gives a fee: zero for free moves and loans) and the player's market value at the time.
alter table transfers add column if not exists kind text;          -- transfer, loan, end_of_loan, free
alter table transfers add column if not exists value_eur numeric;  -- Transfermarkt value at the move
create index if not exists transfers_player on transfers (mercato_id, transfer_date);
