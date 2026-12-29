-- Browser initiation only: a click is not proof that the file was saved.
-- Separate from the permissive public sharing telemetry: an authenticated
-- purchaser may append only an event for a ready track of their own real order.
CREATE TABLE public.download_click_analytics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  track_id uuid REFERENCES public.tracks(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX download_click_analytics_order_created_idx
  ON public.download_click_analytics (order_id, created_at DESC);
--> statement-breakpoint
ALTER TABLE public.download_click_analytics ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE public.download_click_analytics FROM PUBLIC, anon, authenticated, service_role;
--> statement-breakpoint
-- Column privileges prevent a browser from selecting event IDs/timestamps.
-- No client update/delete: preserve click history if the track is replaced.
GRANT INSERT (order_id, track_id) ON TABLE public.download_click_analytics TO authenticated;
--> statement-breakpoint
GRANT SELECT ON TABLE public.download_click_analytics TO authenticated, service_role;
--> statement-breakpoint
CREATE POLICY "Purchasers record own real ready track download clicks"
  ON public.download_click_analytics FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) IS NOT NULL
    AND NOT public.has_role((select auth.uid()), 'admin'::public.app_role)
    AND EXISTS (
      SELECT 1 FROM public.orders o
      JOIN public.tracks t ON t.order_id = o.id
      WHERE o.id = download_click_analytics.order_id
        AND t.id = download_click_analytics.track_id
        AND o.user_id = (select auth.uid())
        AND o.payment_status = 'PAID'
        AND o.status IN ('MUSIC_READY', 'COMPLETED')
        AND o.sandbox_market IS NULL
        AND NOT coalesce(o.is_preview, false)
        AND t.status = 'READY'
        AND coalesce(btrim(t.audio_url), '') <> ''
        AND NOT EXISTS (
          SELECT 1 FROM public.musical_gifts g
          WHERE g.is_test = true
            AND (g.checkout_order_id = o.id OR g.production_order_id = o.id)
        )
    )
  );
--> statement-breakpoint
CREATE POLICY "Admins read download click analytics"
  ON public.download_click_analytics FOR SELECT TO authenticated
  USING (public.has_role((select auth.uid()), 'admin'::public.app_role));
