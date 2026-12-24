CREATE OR REPLACE FUNCTION gift_private.eur_gift_quote(p_gift jsonb) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
 SELECT CASE
 WHEN p_gift->>'product' = 'short' AND p_gift->>'music_source' = 'new' THEN
   CASE (p_gift->>'duration_seconds')::integer WHEN 15 THEN 499 WHEN 30 THEN 799 ELSE NULL END
   + CASE WHEN (p_gift->>'has_card')::boolean THEN 499 ELSE 0 END
 WHEN p_gift->>'product' = 'digital' AND (p_gift->>'has_card')::boolean THEN
   CASE WHEN p_gift->>'music_source' = 'existing' THEN 499
        WHEN p_gift->>'music_source' = 'new' THEN CASE (p_gift->>'duration_seconds')::integer WHEN 15 THEN 999 WHEN 30 THEN 1299 ELSE CASE WHEN p_gift->>'duration_seconds' IS NULL THEN 2499 ELSE NULL END END
        ELSE NULL END
 ELSE NULL END;
$$;
REVOKE ALL ON FUNCTION gift_private.eur_gift_quote(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION gift_private.eur_gift_quote(jsonb) TO service_role;
DO $migration$
DECLARE source text; old_block text := $old$   select coalesce(price_promo_cents,price_cents) into price from public.pricing_config where id=plan and is_active;
   if price is null or price<=0 then raise exception 'gift_price_unavailable'; end if;
   if g.product='short' and g.has_card then
    select coalesce(price_promo_cents,price_cents) into extra from public.pricing_config where id='gift_short_card' and is_active;
    if extra is null or extra<=0 then raise exception 'gift_price_unavailable'; end if;
    price:=price+extra;
   end if;$old$;
BEGIN
 source := pg_get_functiondef('gift_private.gift_action'::regproc);
 IF strpos(source, old_block)=0 THEN RAISE EXCEPTION 'Gift price validation source changed'; END IF;
 source := replace(source, old_block, $new$   if p_data->>'market'='IT' then
    price:=gift_private.eur_gift_quote(to_jsonb(g));
    if price is null or price<=0 then raise exception 'gift_price_unavailable'; end if;
   else
$new$ || old_block || E'\n   end if;');
 source := replace(source, $old$   if not exists(select 1 from public.pix_config where is_active=true and length(btrim(pix_key))>0) then raise exception 'gift_pix_unavailable'; end if;$old$, $new$   if coalesce(p_data->>'market','BR')<>'IT' and not exists(select 1 from public.pix_config where is_active=true and length(btrim(pix_key))>0) then raise exception 'gift_pix_unavailable'; end if;$new$);
 source := replace(source, '  perform gift_private.ensure_gift_order(p_id);', $new$  perform gift_private.ensure_gift_order(p_id);
  if p_action='submit' and p_data->>'market'='IT' then
   update public.orders set currency='EUR', language=case when g.details->>'language' in ('pt-BR','en','es','it') then g.details->>'language' else 'it' end
   where id=(select checkout_order_id from public.musical_gifts where id=p_id) and user_id=g.owner_id;
  end if;$new$);
 EXECUTE source;
END $migration$;