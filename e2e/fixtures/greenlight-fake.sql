-- The tables of Greenlight 3 that importGreenlight.ts reads, reduced to the
-- columns it reads, with one room of user3 shared with user2:
--   psql -v domain=<workplace domain> -f greenlight-fake.sql
create table users (id uuid primary key, email text, name text, external_id text, provider text);
create table rooms (id uuid primary key, user_id uuid, name text, friendly_id text, meeting_id text,
  last_session timestamptz, created_at timestamptz);
create table meeting_options (id uuid primary key, name text, default_value text);
create table room_meeting_options (room_id uuid, meeting_option_id uuid, value text);
create table shared_accesses (user_id uuid, room_id uuid);
create table settings (id uuid primary key, name text);
create table site_settings (setting_id uuid, value text, provider text);
create table rooms_configurations (meeting_option_id uuid, value text, provider text);
create table active_storage_blobs (id bigint primary key, key text, filename text, content_type text);
create table active_storage_attachments (name text, record_type text, record_id uuid, blob_id bigint);

insert into users values
  ('00000000-0000-0000-0000-000000000003', 'User3@' || :'domain', 'User Three', null, 'greenlight'),
  ('00000000-0000-0000-0000-000000000002', 'user2@' || :'domain', 'User Two', null, 'greenlight');
insert into rooms values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003',
  'Greenlight weekly', 'glx-imp-ort-001', 'greenlightimportedmeetingid0000000000001',
  '2026-11-20 10:00+00', '2025-01-10 09:00+00');
insert into meeting_options values
  ('20000000-0000-0000-0000-000000000001', 'record', 'false'),
  ('20000000-0000-0000-0000-000000000002', 'glViewerAccessCode', ''),
  ('20000000-0000-0000-0000-000000000003', 'muteOnStart', 'false'),
  ('20000000-0000-0000-0000-000000000004', 'glAnyoneJoinAsModerator', 'false');
insert into room_meeting_options values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'abc123'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003', 'true');
insert into shared_accesses values ('00000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001');
insert into settings values ('30000000-0000-0000-0000-000000000001', 'PrimaryColor'),
  ('30000000-0000-0000-0000-000000000002', 'ShareRooms');
insert into site_settings values ('30000000-0000-0000-0000-000000000001', '#467fcf', 'greenlight'),
  ('30000000-0000-0000-0000-000000000002', 'true', 'greenlight');
insert into rooms_configurations values ('20000000-0000-0000-0000-000000000004', 'optional', 'greenlight');
