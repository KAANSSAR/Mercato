-- Two valuations a run from model v3: "pure" (on-pitch performance only, the default) and
-- "expert" (also BSD's overall player rating), behind the site's expert-ratings toggle.
alter table model_runs add column if not exists variant text not null default 'pure';
create index if not exists model_runs_variant on model_runs (variant, id desc);
