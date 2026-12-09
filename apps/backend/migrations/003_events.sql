-- Events consumed once in effect, in order per object, and set aside when
-- they come too early (ADR 067).
select set_config('app.system', 'on', true);

-- Keyed by where the event comes from and its id there: ('amqp', message id)
-- for a platform event, (source, id) for a CloudEvent.
alter table processed_events rename column message_id to id;
alter table processed_events add column source text not null default 'amqp';
alter table processed_events alter column source drop default;
alter table processed_events drop constraint processed_events_pkey;
alter table processed_events add primary key (source, id);

-- An event about an object the copy does not hold yet, retried until the
-- event that brings it arrives, then dead lettered.
create table parked_events (
  source text not null,
  id text not null,
  exchange text not null,
  routing_key text not null,
  message_id text,
  body jsonb not null,
  reason text not null,
  parked_at timestamptz not null default now(),
  primary key (source, id)
);

alter table parked_events enable row level security;
alter table parked_events force row level security;
create policy system on parked_events using (app_system()) with check (app_system());

-- When each object was last changed by an event, so an older one does not
-- overwrite it. Kept after the object is deleted, so a late event cannot bring
-- it back.
create table last_changes (
  object text primary key,
  at timestamptz not null
);

alter table last_changes enable row level security;
alter table last_changes force row level security;
create policy system on last_changes using (app_system()) with check (app_system());
