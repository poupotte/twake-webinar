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
