CREATE OR REPLACE FUNCTION public.app_system()
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$ select coalesce(current_setting('app.system', true), '') = 'on' $function$;
