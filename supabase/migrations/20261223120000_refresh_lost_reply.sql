-- A sign-in survives a lost reply.
--
-- The app swaps its refresh token for a new one about once an hour. If the reply never arrived (the app was
-- closed while the server was still waking up, or the signal dropped), the phone kept a token the server had
-- already used up, and the next time it opened the person was signed out. Two web tabs swapping at the same
-- moment did the same.
--
-- Now the token before the current one works for as long as the current one hasn't been used: that is what a
-- lost reply looks like. Using it replaces the current one, so a family still has one live token at a time.
-- Any older token, and every token after signing out, a password reset or a suspension, is refused as before.
--
-- Safe to run twice, and safe before or after the server update: the function keeps its name and arguments.
ALTER TABLE public.refresh_tokens ADD COLUMN IF NOT EXISTS replaced_by uuid;
CREATE INDEX IF NOT EXISTS refresh_tokens_replaced_by_idx ON public.refresh_tokens (replaced_by) WHERE replaced_by IS NOT NULL;

CREATE OR REPLACE FUNCTION public.rotate_refresh_token(
  p_token_hash text, p_next_hash text, p_expires_at timestamptz
) RETURNS TABLE(user_id uuid, auth_version integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user uuid; v_family uuid; v_version integer; v_old uuid; v_live uuid; v_next uuid;
BEGIN
  SELECT t.user_id INTO v_user FROM public.refresh_tokens t WHERE t.token_hash = p_token_hash;
  IF NOT FOUND THEN RETURN; END IF;
  -- The lock makes two swaps at the same moment take turns.
  SELECT u.auth_version INTO v_version FROM public.users u
    WHERE u.id = v_user AND u.deleted_at IS NULL AND u.is_active IS NOT FALSE FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  -- The live token to use up: this one, or the unused one that replaced it.
  SELECT t.id, t.family_id, live.id INTO v_old, v_family, v_live
    FROM public.refresh_tokens t
    JOIN public.refresh_tokens live
      ON live.user_id = t.user_id AND live.revoked_at IS NULL AND live.expires_at > now()
     AND live.id = CASE WHEN t.revoked_at IS NULL THEN t.id ELSE t.replaced_by END
    WHERE t.token_hash = p_token_hash AND t.expires_at > now();
  IF NOT FOUND THEN RETURN; END IF;

  INSERT INTO public.refresh_tokens(user_id, token_hash, expires_at, family_id)
    VALUES (v_user, p_next_hash, p_expires_at, v_family) RETURNING id INTO v_next;
  UPDATE public.refresh_tokens SET revoked_at = now(), replaced_by = v_next WHERE id = v_live;
  -- After a lost reply, the token the phone still holds points at the newest one too, in case this reply is lost as well.
  IF v_old <> v_live THEN UPDATE public.refresh_tokens SET replaced_by = v_next WHERE id = v_old; END IF;
  RETURN QUERY SELECT v_user, v_version;
END;
$$;

REVOKE ALL ON FUNCTION public.rotate_refresh_token(text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rotate_refresh_token(text, text, timestamptz) TO service_role;
