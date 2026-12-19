-- Aegir Water Polo Club: Supabase schema
-- Run in Supabase > SQL Editor. Tables are ordered so foreign keys resolve.
-- If you already created these tables, skip this file; only the RLS section at the bottom may be new.

create table if not exists public.players (
  id uuid not null default gen_random_uuid(),
  display_name text not null,
  active boolean not null default true,
  joined_on date not null default current_date,
  created_at timestamptz not null default now(),
  birth_year integer null,
  failed_attempts integer not null default 0,
  locked_until timestamptz null,
  constraint players_pkey primary key (id),
  constraint players_birth_year_check check (
    birth_year = 1234 or (birth_year >= 1990 and birth_year <= 2035)
  ),
  constraint players_display_name_check check (length(trim(both from display_name)) > 0)
);
create unique index if not exists players_name_uq on public.players using btree (lower(display_name));

create table if not exists public.sessions (
  id uuid not null default gen_random_uuid(),
  session_date date not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  token text not null default replace(gen_random_uuid()::text, '-', ''),
  cancelled boolean not null default false,
  created_at timestamptz not null default now(),
  constraint sessions_pkey primary key (id),
  constraint sessions_session_date_key unique (session_date),
  constraint sessions_token_key unique (token),
  constraint sessions_check check (ends_at > starts_at)
);

create table if not exists public.attendance (
  session_id uuid not null,
  player_id uuid not null,
  status text not null,
  checked_in_at timestamptz not null default now(),
  method text not null,
  constraint attendance_pkey primary key (session_id, player_id),
  constraint attendance_player_id_fkey foreign key (player_id) references public.players (id) on delete cascade,
  constraint attendance_session_id_fkey foreign key (session_id) references public.sessions (id) on delete cascade,
  constraint attendance_method_check check (method = any (array['self', 'coach'])),
  constraint attendance_status_check check (status = any (array['present', 'late', 'excused']))
);
create index if not exists attendance_player_idx on public.attendance using btree (player_id);

create table if not exists public.staff (
  email text not null,
  role text not null,
  constraint staff_pkey primary key (email),
  constraint staff_role_check check (role = any (array['coach', 'manager']))
);

create table if not exists public.trial_leads (
  id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  parent_name text not null,
  whatsapp text not null,
  child_name text not null,
  child_age integer not null,
  swim_ability text not null,
  preferred_pool text not null,
  trial_date date null,
  lang text not null default 'en',
  source_page text null,
  consent boolean not null,
  status text not null default 'new',
  notes text null,
  player_id uuid null,
  constraint trial_leads_pkey primary key (id),
  constraint trial_leads_player_id_fkey foreign key (player_id) references public.players (id) on delete set null,
  constraint trial_leads_consent_check check (consent = true),
  constraint trial_leads_lang_check check (lang = any (array['en', 'zh'])),
  constraint trial_leads_parent_name_check check (length(btrim(parent_name)) >= 1 and length(btrim(parent_name)) <= 80),
  constraint trial_leads_preferred_pool_check check (preferred_pool = any (array['bishan', 'tampines', 'either'])),
  constraint trial_leads_status_check check (
    status = any (array['new', 'contacted', 'trial_booked', 'attended', 'joined', 'not_interested'])
  ),
  constraint trial_leads_swim_ability_check check (
    swim_ability = any (array['not-yet', 'learning', 'comfortable', 'strong'])
  ),
  constraint trial_leads_child_age_check check (child_age >= 3 and child_age <= 25),
  constraint trial_leads_whatsapp_check check (whatsapp ~ '^\+[0-9]{8,15}$'),
  constraint trial_leads_child_name_check check (length(btrim(child_name)) >= 1 and length(btrim(child_name)) <= 80)
);
create index if not exists trial_leads_created_idx on public.trial_leads using btree (created_at desc);
create index if not exists trial_leads_status_idx on public.trial_leads using btree (status);

-- Added Dec 2026: the trial date the parent picked (null = "none of these suit me").
-- Safe to run on an existing table.
alter table public.trial_leads add column if not exists trial_date date null;
create index if not exists trial_leads_trial_date_idx on public.trial_leads using btree (trial_date);

-- Added Dec 2026: the parent's email (required on the form from now on; older rows stay empty).
-- Every trial is now at Bishan, so new rows save preferred_pool = 'bishan'.
-- Safe to run on an existing table.
alter table public.trial_leads add column if not exists email text null;
alter table public.trial_leads drop constraint if exists trial_leads_email_check;
alter table public.trial_leads add constraint trial_leads_email_check
  check (email is null or (length(email) <= 254 and email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[a-z][a-z0-9-]+$'));
notify pgrst, 'reload schema';

-- Table permissions for the server-side role. Newer Supabase projects don't grant these
-- automatically, which causes "permission denied for table trial_leads".
-- Only service_role (used by /api/trial on the server) gets access; the public anon role does not.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;

-- ---------------------------------------------------------------------------
-- Row-level security. These tables hold children's data.
-- With RLS on and NO policies, the public (anon) and logged-in roles cannot read or write.
-- The website's /api/trial function uses the service-role key, which bypasses RLS.
-- Add explicit policies later when you build the coach/parent app.
-- ---------------------------------------------------------------------------
alter table public.trial_leads enable row level security;
alter table public.players enable row level security;
alter table public.sessions enable row level security;
alter table public.attendance enable row level security;
alter table public.staff enable row level security;
