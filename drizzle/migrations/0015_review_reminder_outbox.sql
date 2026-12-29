-- Future-only, single transactional review reminder per real completed music order.
-- This is a Drizzle-managed migration; do not apply an equivalent Supabase copy.
CREATE TABLE public.review_reminder_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  -- Do not mail existing customers just because the feature is deployed.
  eligible_ready_from timestamptz NOT NULL DEFAULT now(),
  -- Do not activate the repaired cron until the new Edge code is verified.
  dispatch_enabled boolean NOT NULL DEFAULT false
);
--> statement-breakpoint
INSERT INTO public.review_reminder_settings DEFAULT VALUES;
--> statement-breakpoint
ALTER TABLE public.review_reminder_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.review_reminder_settings FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.review_reminder_settings TO service_role;
--> statement-breakpoint
CREATE TABLE public.review_reminder_outbox (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  ready_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > ready_at),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 3),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','email_sending','push_sending','accepted','failed','uncertain','skipped')),
  channel text CHECK (channel IN ('email','push')),
  claimed_at timestamptz,
  provider_id text,
  last_error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (state <> 'accepted' OR channel IS NOT NULL),
  CHECK (state <> 'accepted' OR channel <> 'email' OR provider_id IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE public.review_reminder_outbox ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.review_reminder_outbox FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.review_reminder_outbox TO service_role;
--> statement-breakpoint
CREATE INDEX review_reminder_due_idx ON public.review_reminder_outbox (next_attempt_at, expires_at) WHERE state = 'pending';
--> statement-breakpoint
-- Only service-role calls may list candidates, and only fixed recent/future-created data.
-- State and payment/review ownership are checked again immediately before fulfillment.
CREATE FUNCTION public.list_review_reminder_candidates()
RETURNS TABLE (order_id uuid)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT o.id
  FROM public.orders AS o
  CROSS JOIN public.review_reminder_settings AS s
  LEFT JOIN public.review_reminder_outbox AS q ON q.order_id = o.id
  WHERE s.singleton AND s.dispatch_enabled
    AND o.payment_status = 'PAID'
    AND o.status IN ('MUSIC_READY','COMPLETED')
    AND o.is_preview IS NOT TRUE
    AND o.sandbox_market IS NULL
    AND o.review_notification_sent IS NOT TRUE
    AND o.music_ready_at >= s.eligible_ready_from
    AND o.music_ready_at >= now() - interval '72 hours'
    AND o.music_ready_at <= now() - interval '24 hours'
    AND NOT EXISTS (SELECT 1 FROM public.reviews AS r WHERE r.order_id = o.id)
    AND EXISTS (SELECT 1 FROM public.tracks AS t WHERE t.order_id = o.id AND t.status = 'READY' AND t.audio_url LIKE 'https://%')
    AND NOT EXISTS (
      SELECT 1 FROM public.musical_gifts AS g
      WHERE (g.production_order_id = o.id OR g.checkout_order_id = o.id)
        AND (g.status IS DISTINCT FROM 'ACTIVE' OR g.is_test IS DISTINCT FROM false
          OR g.payment_confirmed_at IS NULL OR g.owner_id IS DISTINCT FROM o.user_id
          OR g.music_source IS DISTINCT FROM 'new' OR g.production_order_id IS DISTINCT FROM o.id)
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.it_live_payments AS p
      WHERE p.order_id = o.id AND p.status = 'paid'
        AND (p.user_id IS DISTINCT FROM o.user_id OR p.currency IS DISTINCT FROM 'eur'
          OR p.paid_at IS NULL OR p.amount_cents IS NULL OR p.amount_cents <= 0)
    )
    AND (upper(coalesce(o.currency, '')) <> 'EUR' OR EXISTS (
      SELECT 1 FROM public.it_live_payments AS p
      WHERE p.order_id = o.id AND p.user_id = o.user_id AND p.status = 'paid'
        AND p.currency = 'eur' AND p.amount_cents > 0 AND p.paid_at IS NOT NULL
    ))
    AND (q.order_id IS NULL OR q.state = 'accepted'
      OR (q.state = 'pending' AND q.attempt_count < 3 AND q.next_attempt_at <= now() AND q.expires_at > now()))
  ORDER BY o.music_ready_at, o.id
  LIMIT 12;
$function$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.list_review_reminder_candidates() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.list_review_reminder_candidates() TO service_role;
--> statement-breakpoint
-- Repair only the existing review job and only the command. Keep schedule, active state,
-- job id and all other cron jobs intact. No stored credential is copied into the command.
-- If the reviewed production prerequisites are absent, fail closed and let operator investigate.
DO $migration$
DECLARE
  review_job_id bigint;
  review_job_count bigint;
BEGIN
  SELECT count(*), min(jobid) INTO review_job_count, review_job_id
  FROM cron.job
  WHERE jobname = 'send-review-reminders';
  IF review_job_count <> 1 THEN
    RAISE EXCEPTION 'review_reminder_expected_one_cron_job';
  END IF;
  IF NOT EXISTS (
      SELECT 1 FROM cron.job WHERE jobid = review_job_id
      AND active IS TRUE AND schedule = '0 * * * *'
  ) THEN
    RAISE EXCEPTION 'review_reminder_unexpected_cron_schedule';
  END IF;
  IF (SELECT count(*) FROM public.scheduled_job_credentials
      WHERE job_name = 'send-review-reminder' AND is_active IS TRUE) <> 1 THEN
    RAISE EXCEPTION 'review_reminder_expected_active_credential';
  END IF;
  PERFORM cron.alter_job(
    review_job_id,
    command := $job$
      SELECT net.http_post(
        url := 'https://haiiaqzhuydsjujtdcnq.supabase.co/functions/v1/send-review-reminder',
        headers := (
          SELECT jsonb_build_object(
            'Content-Type','application/json',
            'x-scheduled-job-key',credential::text
          )
          FROM public.scheduled_job_credentials
          WHERE job_name = 'send-review-reminder' AND is_active IS TRUE
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 120000
      )
      WHERE EXISTS (
        SELECT 1 FROM public.scheduled_job_credentials
        WHERE job_name = 'send-review-reminder' AND is_active IS TRUE
      ) AND EXISTS (
        SELECT 1 FROM public.review_reminder_settings
        WHERE singleton AND dispatch_enabled
      );
    $job$
  );
END
$migration$;
