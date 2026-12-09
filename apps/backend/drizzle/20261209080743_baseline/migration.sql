-- The schema of migrations/001_init.sql to 003_events.sql, which a database
-- migrated by them records as applied without running it (see
-- adoptLegacySchema in src/infra/db.ts).
--
-- The functions of sql/functions come first: the policies call them.
CREATE OR REPLACE FUNCTION public.app_email()
 RETURNS text
 LANGUAGE sql
 STABLE
AS $function$ select nullif(current_setting('app.email', true), '') $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.app_org()
 RETURNS text
 LANGUAGE sql
 STABLE
AS $function$ select nullif(current_setting('app.org_id', true), '') $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.app_room()
 RETURNS uuid
 LANGUAGE sql
 STABLE
AS $function$ select nullif(current_setting('app.room_id', true), '')::uuid $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.app_system()
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$ select coalesce(current_setting('app.system', true), '') = 'on' $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.app_user()
 RETURNS uuid
 LANGUAGE sql
 STABLE
AS $function$ select nullif(current_setting('app.user_id', true), '')::uuid $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.meeting_room_tenant(p_meeting_id text)
 RETURNS TABLE(id uuid, org_id text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare previous text := coalesce(current_setting('app.system', true), '');
begin
  perform set_config('app.system', 'on', true);
  return query select r.id, r.org_id from rooms r where r.meeting_id = p_meeting_id;
  perform set_config('app.system', previous, true);
end $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.public_room_tenant(p_friendly_id text)
 RETURNS TABLE(id uuid, org_id text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare previous text := coalesce(current_setting('app.system', true), '');
begin
  perform set_config('app.system', 'on', true);
  return query select r.id, r.org_id from rooms r where r.friendly_id = p_friendly_id;
  perform set_config('app.system', previous, true);
end $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.room_in_tenant(r_org text, r_owner uuid, r_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
  select app_system() or (
    r_org is not distinct from app_org() and (
      (app_room() is not null and r_id = app_room())
      or (app_room() is null and app_user() is not null
          and (r_org is not null or r_owner = app_user()))
      -- Work on behalf of an organization, such as one of its events
      or (app_room() is null and app_user() is null and r_org is not null)
    )
  )
$function$;
--> statement-breakpoint
CREATE TABLE "last_changes" (
	"object" text PRIMARY KEY,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "last_changes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "outbox" (
	"id" bigserial PRIMARY KEY,
	"org_id" text,
	"event" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"sent_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "outbox" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "parked_events" (
	"source" text,
	"id" text,
	"exchange" text NOT NULL,
	"routing_key" text NOT NULL,
	"message_id" text,
	"body" jsonb NOT NULL,
	"reason" text NOT NULL,
	"parked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "parked_events_pkey" PRIMARY KEY("source","id")
);
--> statement-breakpoint
ALTER TABLE "parked_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "processed_events" (
	"id" text,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"source" text,
	CONSTRAINT "processed_events_pkey" PRIMARY KEY("source","id")
);
--> statement-breakpoint
ALTER TABLE "processed_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "org_room_configuration" (
	"org_id" text,
	"name" text,
	"value" text NOT NULL,
	CONSTRAINT "org_room_configuration_pkey" PRIMARY KEY("org_id","name")
);
--> statement-breakpoint
ALTER TABLE "org_room_configuration" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "org_settings" (
	"org_id" text PRIMARY KEY,
	"settings" jsonb DEFAULT '{}' NOT NULL,
	"blocked" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "org_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "recordings" (
	"record_id" text PRIMARY KEY,
	"room_id" uuid NOT NULL,
	"org_id" text,
	"name" text NOT NULL,
	"visibility" text NOT NULL,
	"length_minutes" integer DEFAULT 0 NOT NULL,
	"participants" integer DEFAULT 0 NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	"formats" jsonb DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "recordings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "imported_rooms" (
	"friendly_id" text PRIMARY KEY,
	"meeting_id" text NOT NULL CONSTRAINT "imported_rooms_meeting_id_key" UNIQUE,
	"owner_email" text NOT NULL,
	"owner_subject" text,
	"name" text NOT NULL,
	"last_session" timestamp with time zone,
	"created_at" timestamp with time zone,
	"settings" jsonb DEFAULT '{}' NOT NULL,
	"shared_emails" jsonb DEFAULT '[]' NOT NULL,
	"presentation_filename" text,
	"presentation_content_type" text,
	"presentation" bytea
);
--> statement-breakpoint
ALTER TABLE "imported_rooms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "room_invites" (
	"room_id" uuid,
	"org_id" text,
	"email" text,
	CONSTRAINT "room_invites_pkey" PRIMARY KEY("room_id","email")
);
--> statement-breakpoint
ALTER TABLE "room_invites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "room_members" (
	"room_id" uuid,
	"org_id" text,
	"user_id" uuid,
	"email" text NOT NULL,
	"name" text,
	CONSTRAINT "room_members_pkey" PRIMARY KEY("room_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "room_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "room_presentations" (
	"room_id" uuid PRIMARY KEY,
	"org_id" text,
	"filename" text NOT NULL,
	"content_type" text NOT NULL,
	"data" bytea NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "room_presentations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "room_settings" (
	"room_id" uuid,
	"org_id" text,
	"name" text,
	"value" text NOT NULL,
	CONSTRAINT "room_settings_pkey" PRIMARY KEY("room_id","name")
);
--> statement-breakpoint
ALTER TABLE "room_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "rooms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"org_id" text,
	"owner_id" uuid NOT NULL,
	"owner_email" text NOT NULL,
	"owner_name" text,
	"name" text NOT NULL,
	"friendly_id" text NOT NULL CONSTRAINT "rooms_friendly_id_key" UNIQUE,
	"meeting_id" text NOT NULL CONSTRAINT "rooms_meeting_id_key" UNIQUE,
	"last_session" timestamp with time zone,
	"online" boolean DEFAULT false NOT NULL,
	"create_time" text,
	"recordings_processing" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rooms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "org_members" (
	"org_id" text,
	"user_id" uuid,
	"email" text NOT NULL,
	"name" text,
	"role" text,
	"disabled" boolean DEFAULT false NOT NULL,
	"role_from_event" boolean DEFAULT false NOT NULL,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "org_members_pkey" PRIMARY KEY("org_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "org_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "revoked_sessions" (
	"session_id" text PRIMARY KEY,
	"revoked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"email" text PRIMARY KEY,
	"version" bigint NOT NULL,
	"language" text,
	"timezone" text,
	"theme" text,
	"avatar" text,
	"name" text
);
--> statement-breakpoint
ALTER TABLE "user_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "outbox_pending" ON "outbox" ("id") WHERE sent_at is null;--> statement-breakpoint
CREATE INDEX "recordings_room" ON "recordings" ("room_id");--> statement-breakpoint
CREATE INDEX "imported_rooms_owner" ON "imported_rooms" ("owner_email");--> statement-breakpoint
CREATE INDEX "room_invites_email" ON "room_invites" ("email");--> statement-breakpoint
CREATE INDEX "room_members_user" ON "room_members" ("user_id");--> statement-breakpoint
CREATE INDEX "rooms_org" ON "rooms" ("org_id");--> statement-breakpoint
CREATE INDEX "rooms_owner" ON "rooms" ("owner_id");--> statement-breakpoint
CREATE INDEX "org_members_email" ON "org_members" ("org_id","email");--> statement-breakpoint
ALTER TABLE "recordings" ADD CONSTRAINT "recordings_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "room_invites" ADD CONSTRAINT "room_invites_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "room_members" ADD CONSTRAINT "room_members_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "room_presentations" ADD CONSTRAINT "room_presentations_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "room_settings" ADD CONSTRAINT "room_settings_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE POLICY "system" ON "last_changes" AS PERMISSIVE FOR ALL TO public USING (app_system()) WITH CHECK (app_system());--> statement-breakpoint
CREATE POLICY "write" ON "outbox" AS PERMISSIVE FOR INSERT TO public WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "relay" ON "outbox" AS PERMISSIVE FOR ALL TO public USING (app_system());--> statement-breakpoint
CREATE POLICY "system" ON "parked_events" AS PERMISSIVE FOR ALL TO public USING (app_system()) WITH CHECK (app_system());--> statement-breakpoint
CREATE POLICY "system" ON "processed_events" AS PERMISSIVE FOR ALL TO public USING (app_system()) WITH CHECK (app_system());--> statement-breakpoint
CREATE POLICY "tenant" ON "org_room_configuration" AS PERMISSIVE FOR ALL TO public USING (app_system() or (org_id = app_org())) WITH CHECK (app_system() or (org_id = app_org()));--> statement-breakpoint
CREATE POLICY "tenant" ON "org_settings" AS PERMISSIVE FOR ALL TO public USING (app_system() or (org_id = app_org())) WITH CHECK (app_system() or (org_id = app_org()));--> statement-breakpoint
CREATE POLICY "tenant" ON "recordings" AS PERMISSIVE FOR ALL TO public USING (org_id is not distinct from app_org() or app_system()) WITH CHECK (org_id is not distinct from app_org() or app_system());--> statement-breakpoint
CREATE POLICY "room" ON "recordings" AS RESTRICTIVE FOR ALL TO public USING (exists (select 1 from rooms r where r.id = room_id)) WITH CHECK (exists (select 1 from rooms r where r.id = room_id));--> statement-breakpoint
CREATE POLICY "own" ON "imported_rooms" AS PERMISSIVE FOR ALL TO public USING (app_system() or owner_email = app_email()) WITH CHECK (app_system());--> statement-breakpoint
CREATE POLICY "tenant" ON "room_invites" AS PERMISSIVE FOR ALL TO public USING (org_id is not distinct from app_org() or app_system()) WITH CHECK (org_id is not distinct from app_org() or app_system());--> statement-breakpoint
CREATE POLICY "room" ON "room_invites" AS RESTRICTIVE FOR ALL TO public USING (exists (select 1 from rooms r where r.id = room_id)) WITH CHECK (exists (select 1 from rooms r where r.id = room_id));--> statement-breakpoint
CREATE POLICY "tenant" ON "room_members" AS PERMISSIVE FOR ALL TO public USING (org_id is not distinct from app_org() or app_system()) WITH CHECK (org_id is not distinct from app_org() or app_system());--> statement-breakpoint
CREATE POLICY "room" ON "room_members" AS RESTRICTIVE FOR ALL TO public USING (exists (select 1 from rooms r where r.id = room_id)) WITH CHECK (exists (select 1 from rooms r where r.id = room_id));--> statement-breakpoint
CREATE POLICY "tenant" ON "room_presentations" AS PERMISSIVE FOR ALL TO public USING (org_id is not distinct from app_org() or app_system()) WITH CHECK (org_id is not distinct from app_org() or app_system());--> statement-breakpoint
CREATE POLICY "room" ON "room_presentations" AS RESTRICTIVE FOR ALL TO public USING (exists (select 1 from rooms r where r.id = room_id)) WITH CHECK (exists (select 1 from rooms r where r.id = room_id));--> statement-breakpoint
CREATE POLICY "tenant" ON "room_settings" AS PERMISSIVE FOR ALL TO public USING (org_id is not distinct from app_org() or app_system()) WITH CHECK (org_id is not distinct from app_org() or app_system());--> statement-breakpoint
CREATE POLICY "room" ON "room_settings" AS RESTRICTIVE FOR ALL TO public USING (exists (select 1 from rooms r where r.id = room_id)) WITH CHECK (exists (select 1 from rooms r where r.id = room_id));--> statement-breakpoint
CREATE POLICY "tenant" ON "rooms" AS PERMISSIVE FOR ALL TO public USING (room_in_tenant(org_id, owner_id, id)) WITH CHECK (room_in_tenant(org_id, owner_id, id));--> statement-breakpoint
CREATE POLICY "tenant" ON "org_members" AS PERMISSIVE FOR ALL TO public USING (app_system() or (org_id = app_org())) WITH CHECK (app_system() or (org_id = app_org()));--> statement-breakpoint
CREATE POLICY "own" ON "user_settings" AS PERMISSIVE FOR ALL TO public USING (app_system() or email = app_email()) WITH CHECK (app_system() or email = app_email());--> statement-breakpoint
-- Row level security binds the owner of the tables too.
ALTER TABLE "last_changes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "outbox" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "parked_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "processed_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "org_room_configuration" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "org_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "recordings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "imported_rooms" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "room_invites" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "room_members" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "room_presentations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "room_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "rooms" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "org_members" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Public requests know a room by its link, BBB callbacks by its meeting: they
-- learn its tenant through these lookups, which run as their owner. Only the
-- serving role, granted at each migration, may call them.
REVOKE ALL ON FUNCTION public_room_tenant(text) FROM public;--> statement-breakpoint
REVOKE ALL ON FUNCTION meeting_room_tenant(text) FROM public;
