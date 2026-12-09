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
