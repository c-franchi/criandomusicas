-- First-time, private transactional email dispatch status; no recipient/content stored.
create table public.lyrics_ready_email_outbox (
  order_id uuid primary key references public.orders(id) on delete cascade,
  state text not null default 'pending' check (state in ('pending','sending','accepted','failed','uncertain')),
  claimed_at timestamptz,
  provider_id text,
  last_error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
--> statement-breakpoint
alter table public.lyrics_ready_email_outbox enable row level security;
--> statement-breakpoint
revoke all on table public.lyrics_ready_email_outbox from public, anon, authenticated;
--> statement-breakpoint
grant select,insert,update on table public.lyrics_ready_email_outbox to service_role;
