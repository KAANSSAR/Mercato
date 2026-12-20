-- How each value is reached (player page): the steps from a typical regular in his position
-- to his value, and the numbers behind each rating part with his percentile. Only the latest
-- run of each variant keeps them; older runs keep just their values (see model.value.save).
alter table valuations add column if not exists breakdown jsonb;
alter table valuations add column if not exists inputs jsonb;
