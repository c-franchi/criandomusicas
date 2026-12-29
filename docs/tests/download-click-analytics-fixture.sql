-- Synthetic QA only. Minimal PostgreSQL objects mirror the authorization
-- dependencies; no production rows, service tokens, URLs or user identities.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
CREATE TYPE public.app_role AS ENUM ('admin','user');
CREATE FUNCTION public.has_role(uuid, public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce($1 = '00000000-0000-4000-8000-000000000003'::uuid AND $2 = 'admin', false) $$;
CREATE TYPE public.order_status AS ENUM ('DRAFT','AWAITING_PAYMENT','PAID','BRIEFING_COMPLETE','LYRICS_PENDING','LYRICS_GENERATED','LYRICS_APPROVED','MUSIC_GENERATING','MUSIC_READY','COMPLETED','CANCELLED');
CREATE TYPE public.payment_status AS ENUM ('PENDING','PAID','FAILED','REFUNDED','AWAITING_PIX');
CREATE TYPE public.track_status AS ENUM ('QUEUED','GENERATING','READY','FAILED');
CREATE TABLE public.orders(id uuid PRIMARY KEY, user_id uuid NOT NULL, payment_status payment_status NOT NULL, status order_status NOT NULL, sandbox_market text, is_preview boolean);
CREATE TABLE public.tracks(id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES public.orders ON DELETE CASCADE, audio_url text, status track_status NOT NULL);
CREATE TABLE public.musical_gifts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, checkout_order_id uuid, production_order_id uuid, is_test boolean NOT NULL);
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.musical_gifts ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.orders, public.tracks, public.musical_gifts TO authenticated;
CREATE POLICY own_order ON public.orders FOR SELECT TO authenticated USING(user_id=(select auth.uid()) OR public.has_role((select auth.uid()),'admin'));
CREATE POLICY own_track ON public.tracks FOR SELECT TO authenticated USING(EXISTS (SELECT 1 FROM public.orders WHERE orders.id=tracks.order_id));
CREATE POLICY own_gift ON public.musical_gifts FOR SELECT TO authenticated USING(owner_id=(select auth.uid()) OR public.has_role((select auth.uid()),'admin'));
-- Simulate permissive Supabase default grants; the candidate must revoke them.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
