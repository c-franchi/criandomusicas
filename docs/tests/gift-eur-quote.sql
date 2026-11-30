-- Read-only assertions for the deployed private EUR quotation helper.
DO $$
BEGIN
 IF gift_private.eur_gift_quote('{"product":"short","music_source":"new","duration_seconds":15,"has_card":false}') IS DISTINCT FROM 499 THEN RAISE EXCEPTION '15s quote'; END IF;
 IF gift_private.eur_gift_quote('{"product":"short","music_source":"new","duration_seconds":30,"has_card":false}') IS DISTINCT FROM 799 THEN RAISE EXCEPTION '30s quote'; END IF;
 IF gift_private.eur_gift_quote('{"product":"short","music_source":"new","duration_seconds":30,"has_card":true}') IS DISTINCT FROM 1298 THEN RAISE EXCEPTION '30s with card quote'; END IF;
 IF gift_private.eur_gift_quote('{"product":"digital","music_source":"new","duration_seconds":30,"has_card":true}') IS DISTINCT FROM 1299 THEN RAISE EXCEPTION 'digital 30s quote'; END IF;
 IF gift_private.eur_gift_quote('{"product":"physical","music_source":"new","duration_seconds":30,"has_card":true}') IS NOT NULL THEN RAISE EXCEPTION 'physical remains unavailable'; END IF;
END $$;