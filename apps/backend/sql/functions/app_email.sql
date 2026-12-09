CREATE OR REPLACE FUNCTION public.app_email()
 RETURNS text
 LANGUAGE sql
 STABLE
AS $function$ select nullif(current_setting('app.email', true), '') $function$;
