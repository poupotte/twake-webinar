-- The tenant of a request is in transaction settings, set by `inTenant`:
--   app.org_id   the organization (empty for a B2C user or no tenant)
--   app.user_id  the uuid of the person (empty for a guest or an event)
--   app.email    their email
--   app.room_id  the one room a public request may reach (guest, callback)
--   app.system   'on' for work across tenants: poller, outbox relay, import
-- Row level security is forced, so the owner of the tables is held by it too.

create function app_org() returns text language sql stable
  as $$ select nullif(current_setting('app.org_id', true), '') $$;
create function app_user() returns uuid language sql stable
  as $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;
create function app_email() returns text language sql stable
  as $$ select nullif(current_setting('app.email', true), '') $$;
create function app_room() returns uuid language sql stable
  as $$ select nullif(current_setting('app.room_id', true), '')::uuid $$;
create function app_system() returns boolean language sql stable
  as $$ select coalesce(current_setting('app.system', true), '') = 'on' $$;

create table rooms (
  id uuid primary key default gen_random_uuid(),
  org_id text,
  owner_id uuid not null,
  owner_email text not null,
  owner_name text,
  name text not null,
  -- The link of the room: 12 characters, xxx-xxx-xxx-xxx, as in Greenlight.
  friendly_id text not null unique,
  -- The meeting in BBB: 40 random characters, as in Greenlight.
  meeting_id text not null unique,
  last_session timestamptz,
  online boolean not null default false,
  create_time text,
  recordings_processing int not null default 0,
  created_at timestamptz not null default now()
);
create index rooms_org on rooms (org_id);
create index rooms_owner on rooms (owner_id);

create table room_settings (
  room_id uuid not null references rooms on delete cascade,
  org_id text,
  name text not null,
  value text not null,
  primary key (room_id, name)
);

create table room_members (
  room_id uuid not null references rooms on delete cascade,
  org_id text,
  user_id uuid not null,
  email text not null,
  name text,
  primary key (room_id, user_id)
);
create index room_members_user on room_members (user_id);

-- Shares waiting for the first sign-in of a person, by email.
create table room_invites (
  room_id uuid not null references rooms on delete cascade,
  org_id text,
  email text not null,
  primary key (room_id, email)
);
create index room_invites_email on room_invites (email);

create table room_presentations (
  room_id uuid primary key references rooms on delete cascade,
  org_id text,
  filename text not null,
  content_type text not null,
  data bytea not null,
  uploaded_at timestamptz not null default now()
);

-- A cache of what BBB holds: the visibility lives in BBB.
create table recordings (
  record_id text primary key,
  room_id uuid not null references rooms on delete cascade,
  org_id text,
  name text not null,
  visibility text not null,
  length_minutes int not null default 0,
  participants int not null default 0,
  recorded_at timestamptz not null,
  formats jsonb not null default '[]'
);
create index recordings_room on recordings (room_id);

create table org_settings (
  org_id text primary key,
  settings jsonb not null default '{}',
  blocked boolean not null default false,
  updated_at timestamptz not null default now()
);

create table org_room_configuration (
  org_id text not null,
  name text not null,
  value text not null,
  primary key (org_id, name)
);

-- Role and state of each member, from the SSO claims at sign-in and from
-- the b2b.member.* events, the newest winning.
create table org_members (
  org_id text not null,
  user_id uuid not null,
  email text not null,
  name text,
  role text,
  disabled boolean not null default false,
  role_from_event boolean not null default false,
  seen_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index org_members_email on org_members (org_id, email);

create table user_settings (
  email text primary key,
  version bigint not null,
  language text,
  timezone text,
  theme text,
  avatar text,
  name text
);

-- Rooms imported from Greenlight, waiting for their owner's first sign-in.
create table imported_rooms (
  friendly_id text primary key,
  meeting_id text not null unique,
  owner_email text not null,
  owner_subject text,
  name text not null,
  last_session timestamptz,
  created_at timestamptz,
  settings jsonb not null default '{}',
  shared_emails jsonb not null default '[]',
  presentation_filename text,
  presentation_content_type text,
  presentation bytea
);
create index imported_rooms_owner on imported_rooms (owner_email);

create table outbox (
  id bigserial primary key,
  org_id text,
  event jsonb not null,
  created_at timestamptz not null default now(),
  attempts int not null default 0,
  sent_at timestamptz
);
create index outbox_pending on outbox (id) where sent_at is null;

create table processed_events (
  message_id text primary key,
  processed_at timestamptz not null default now()
);

create table revoked_sessions (
  session_id text primary key,
  revoked_at timestamptz not null default now()
);

-- Tenant isolation. A room is seen by its organization, by its owner when it
-- has none (B2C), by a public request on it alone, and by system work.
create function room_in_tenant(r_org text, r_owner uuid, r_id uuid)
  returns boolean language sql stable as $$
  select app_system() or (
    r_org is not distinct from app_org() and (
      (app_room() is not null and r_id = app_room())
      or (app_room() is null and app_user() is not null
          and (r_org is not null or r_owner = app_user()))
      -- Work on behalf of an organization, such as one of its events
      or (app_room() is null and app_user() is null and r_org is not null)
    )
  )
$$;

alter table rooms enable row level security;
alter table rooms force row level security;
create policy tenant on rooms
  using (room_in_tenant(org_id, owner_id, id))
  with check (room_in_tenant(org_id, owner_id, id));

-- The rows of a room follow it: the policy of rooms applies to the subquery.
do $$
declare t text;
begin
  foreach t in array array['room_settings', 'room_members', 'room_invites',
                           'room_presentations', 'recordings'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format($p$create policy tenant on %I
      using (org_id is not distinct from app_org() or app_system())
      with check (org_id is not distinct from app_org() or app_system())$p$, t);
    execute format($p$create policy room on %I as restrictive
      using (exists (select 1 from rooms r where r.id = room_id))
      with check (exists (select 1 from rooms r where r.id = room_id))$p$, t);
  end loop;
end $$;

do $$
declare t text;
begin
  foreach t in array array['org_settings', 'org_room_configuration',
                           'org_members'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format($p$create policy tenant on %I
      using (app_system() or (org_id = app_org()))
      with check (app_system() or (org_id = app_org()))$p$, t);
  end loop;
end $$;

alter table user_settings enable row level security;
alter table user_settings force row level security;
create policy own on user_settings
  using (app_system() or email = app_email())
  with check (app_system() or email = app_email());

alter table imported_rooms enable row level security;
alter table imported_rooms force row level security;
create policy own on imported_rooms
  using (app_system() or owner_email = app_email())
  with check (app_system());

alter table outbox enable row level security;
alter table outbox force row level security;
create policy write on outbox for insert with check (true);
create policy relay on outbox using (app_system());

alter table processed_events enable row level security;
alter table processed_events force row level security;
create policy system on processed_events using (app_system()) with check (app_system());

-- Public requests know a room by its link, BBB callbacks by its meeting.
-- They learn its tenant here, and nothing else, then run in it.
create function public_room_tenant(p_friendly_id text)
  returns table (id uuid, org_id text) language plpgsql volatile
  security definer set search_path = public as $$
declare previous text := coalesce(current_setting('app.system', true), '');
begin
  perform set_config('app.system', 'on', true);
  return query select r.id, r.org_id from rooms r where r.friendly_id = p_friendly_id;
  perform set_config('app.system', previous, true);
end $$;

create function meeting_room_tenant(p_meeting_id text)
  returns table (id uuid, org_id text) language plpgsql volatile
  security definer set search_path = public as $$
declare previous text := coalesce(current_setting('app.system', true), '');
begin
  perform set_config('app.system', 'on', true);
  return query select r.id, r.org_id from rooms r where r.meeting_id = p_meeting_id;
  perform set_config('app.system', previous, true);
end $$;

revoke all on function public_room_tenant(text) from public;
revoke all on function meeting_room_tenant(text) from public;
