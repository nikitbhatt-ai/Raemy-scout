-- Scout schema — core system of record for the prospecting pipeline.
--
-- Tables:
--   prospects    : one row per discovered business (deduped on Google place_id)
--   usage_log    : one row per model call (tokens + dollar cost), written by runAgent()
--   places_cache : raw Google Place Details keyed by place_id (compliance: cache details,
--                  don't re-bill / re-scrape). Additive infra for the discovery step.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
do $$ begin
  create type gap_priority as enum ('high', 'med', 'low');
exception when duplicate_object then null; end $$;

do $$ begin
  create type prospect_status as enum ('new', 'contacted', 'replied', 'booked', 'dead');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- prospects
-- ---------------------------------------------------------------------------
create table if not exists prospects (
  id                    uuid primary key default gen_random_uuid(),
  place_id              text unique not null,
  name                  text not null,
  area                  text,
  phone                 text,
  website               text,
  rating                numeric,
  rating_count          integer,
  hours_json            jsonb,
  weekend_status        text,
  gap_priority          gap_priority,
  sub_vertical          text,
  owner_name            text,
  email                 text,
  instagram_handle      text,
  enrichment_confidence text,
  status                prospect_status not null default 'new',
  source                text not null default 'google_places',
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index if not exists prospects_area_idx on prospects (area);
create index if not exists prospects_gap_priority_idx on prospects (gap_priority);
create index if not exists prospects_status_idx on prospects (status);

-- ---------------------------------------------------------------------------
-- usage_log
-- ---------------------------------------------------------------------------
create table if not exists usage_log (
  id            uuid primary key default gen_random_uuid(),
  agent_name    text not null,
  model         text not null,
  input_tokens  integer not null default 0,
  output_tokens integer not null default 0,
  cost_usd      numeric not null default 0,
  run_ref       text,
  created_at    timestamptz not null default now()
);

create index if not exists usage_log_run_ref_idx on usage_log (run_ref);
create index if not exists usage_log_created_at_idx on usage_log (created_at);

-- ---------------------------------------------------------------------------
-- places_cache  (raw Place Details, cached to respect rate limits / avoid re-billing)
-- ---------------------------------------------------------------------------
create table if not exists places_cache (
  place_id   text primary key,
  raw        jsonb not null,
  fetched_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- updated_at trigger for prospects
-- ---------------------------------------------------------------------------
create or replace function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists prospects_set_updated_at on prospects;
create trigger prospects_set_updated_at
  before update on prospects
  for each row execute function set_updated_at();
