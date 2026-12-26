-- Suspended members no longer help dating open by itself: refresh_dating_launch() counted everyone who had switched
-- dating on and not deleted their account. The API counts the same way since this change.
-- Not applied automatically: apply by hand in Supabase (project "moviematch"). Safe to run twice. The API works with
-- or without it. Undo: run the function from 20261212120000_dating_closed_by_admin.sql again.

CREATE OR REPLACE FUNCTION public.refresh_dating_launch()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  settings public.platform_settings%ROWTYPE;
  males integer;
  females integer;
BEGIN
  SELECT * INTO settings FROM public.platform_settings WHERE id = 1;
  IF settings.dating_closed_by_admin THEN
    RETURN;
  END IF;
  SELECT count(*) INTO males FROM public.users WHERE gender = 'male' AND deleted_at IS NULL AND is_active AND dating_enabled;
  SELECT count(*) INTO females FROM public.users WHERE gender = 'female' AND deleted_at IS NULL AND is_active AND dating_enabled;

  IF settings.dating_launched_at IS NULL
     AND males >= settings.male_target
     AND females >= settings.female_target THEN
    UPDATE public.platform_settings
      SET dating_launched_at = now(), updated_at = now()
      WHERE id = 1;
  END IF;
END;
$function$;
