-- Closing dating by hand in admin must stick. refresh_dating_launch() used to set dating_launched_at
-- again on the next status read (or the next sign-up) whenever the gender targets were met, which undid
-- the close at once. This flag records the admin's close; the function leaves dating closed while it's set.
-- Not applied automatically: apply by hand in Supabase (project "moviematch"). The API works with or
-- without it; without it, closing by hand behaves as before.
-- Undo: ALTER TABLE public.platform_settings DROP COLUMN dating_closed_by_admin; and re-run the function
-- from 20261006120000_dating_optin.sql.

ALTER TABLE public.platform_settings ADD COLUMN IF NOT EXISTS dating_closed_by_admin boolean NOT NULL DEFAULT false;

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
  SELECT count(*) INTO males FROM public.users WHERE gender = 'male' AND deleted_at IS NULL AND dating_enabled;
  SELECT count(*) INTO females FROM public.users WHERE gender = 'female' AND deleted_at IS NULL AND dating_enabled;

  IF settings.dating_launched_at IS NULL
     AND males >= settings.male_target
     AND females >= settings.female_target THEN
    UPDATE public.platform_settings
      SET dating_launched_at = now(), updated_at = now()
      WHERE id = 1;
  END IF;
END;
$function$;
