-- Past seasons are pulled player stats first and shots later: track which matches still
-- need their shots. Everything pulled so far came with its shots.
alter table bsd_events add column if not exists shots_pulled boolean not null default true;
