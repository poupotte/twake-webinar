CREATE OR REPLACE FUNCTION public.app_room()
 RETURNS uuid
 LANGUAGE sql
 STABLE
AS $function$ select nullif(current_setting('app.room_id', true), '')::uuid $function$;
