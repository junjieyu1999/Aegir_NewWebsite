-- Aegir coach check-ins, month goals and monthly reports.
-- Run in Supabase > SQL Editor, after roles.sql. Safe to run again, including over an earlier
-- version of this file.
--
--   * Coaches (level 1) set their group's month goal, and after each session send a quick
--     check-in: theme, a 1-5 rating, one win, one concern. A full session plan is optional.
--   * Management (level 2) reads everything and saves the monthly report drafts.
--   * Coaches see the coach summary for their own groups once management marks a report final.
--   * Pages reach these tables only through the functions below, which check the level.
--     The tables have row-level security on and no direct grants.

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
-- The training groups. U12 has two levels; plain 'U12' stays valid for players not placed yet and
-- for records from before the split. To add or rename a group, change this list (and SQUADS in
-- public/attendance/common.js), then run this file again.
create or replace function public.squad_ok(p text)
returns boolean language sql immutable as $$
  select p in ('U12 Beginner', 'U12 Intermediate', 'U12', 'U16', 'U21', 'Masters');
$$;

create table if not exists public.month_goals (
  id uuid primary key default gen_random_uuid(),
  month date not null check (extract(day from month) = 1),       -- first day of the month
  squad text not null check (public.squad_ok(squad)),
  goal text not null check (length(btrim(goal)) > 0),
  measure_1 text, measure_2 text, measure_3 text,                 -- "3 ways we'll know"
  wk1_theme text, wk2_theme text, wk3_theme text, wk4_theme text, -- week 4 is the checkpoint
  raw jsonb,                                                      -- what the coach typed, before any tidy-up
  ai_flags text[] not null default '{}',
  written_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (month, squad)
);

create table if not exists public.session_plans (
  id uuid primary key default gen_random_uuid(),
  session_date date not null,
  squad text not null check (public.squad_ok(squad)),
  week smallint not null check (week between 1 and 4),
  theme text,
  goal text not null check (length(btrim(goal)) > 0),
  warmup_min smallint not null default 15 check (warmup_min between 0 and 180),
  warmup text,
  opener_min smallint not null default 15 check (opener_min between 0 and 180),
  opener text,
  skills_min smallint not null default 35 check (skills_min between 0 and 180),
  skills text,
  game_min smallint not null default 35 check (game_min between 0 and 180),
  game text,
  fitness_min smallint not null default 12 check (fitness_min between 0 and 180),
  fitness text,
  review_min smallint not null default 8 check (review_min between 0 and 180),
  review text,
  raw jsonb,                                                      -- what the coach typed, before any tidy-up
  ai_flags text[] not null default '{}',
  reflection text,                                                -- "how did it go", after the session
  reflection_at timestamptz,
  coach_email text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_date, squad)
);
create index if not exists session_plans_date_idx on public.session_plans (session_date);
-- Sessions run 120 minutes (an earlier version of this file used 75).
alter table public.session_plans
  alter column warmup_min set default 15, alter column opener_min set default 15,
  alter column skills_min set default 35, alter column game_min set default 35,
  alter column fitness_min set default 12, alter column review_min set default 8;

-- The quick check-in after a session. One per coach, group and date.
create table if not exists public.session_checkins (
  id uuid primary key default gen_random_uuid(),
  session_date date not null,
  squad text not null check (public.squad_ok(squad)),
  theme text,
  rating smallint not null check (rating between 1 and 5),        -- how it went, 1 to 5
  win text,
  concern text,
  notes text,
  raw jsonb,                                                      -- what the coach typed, before any tidy-up
  ai_flags text[] not null default '{}',
  coach_email text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_date, squad, coach_email)
);
create index if not exists session_checkins_date_idx on public.session_checkins (session_date);

create table if not exists public.monthly_reports (
  id uuid primary key default gen_random_uuid(),
  month date not null check (extract(day from month) = 1),
  squad text not null check (public.squad_ok(squad)),
  management_report text not null default '',
  coach_summary text not null default '',
  parent_summary text not null default '',
  stats jsonb,                                                    -- the figures the draft was written from
  model text,
  status text not null default 'draft' check (status in ('draft', 'final')),
  updated_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (month, squad)
);

alter table public.monthly_reports add column if not exists coach_summary text not null default '';

-- Tables made by an earlier version of this file still have the old fixed list of groups:
-- swap any group check on them for squad_ok(), so the U12 levels can be saved.
do $$
declare t text; c record;
begin
  foreach t in array array['month_goals', 'session_plans', 'session_checkins', 'monthly_reports'] loop
    for c in select conname from pg_constraint
             where conrelid = format('public.%I', t)::regclass and contype = 'c'
               and pg_get_constraintdef(oid) ilike '%squad%' loop
      execute format('alter table public.%I drop constraint %I', t, c.conname);
    end loop;
    execute format('alter table public.%I add constraint %I check (public.squad_ok(squad))', t, t || '_squad_check');
  end loop;
end $$;

alter table public.month_goals enable row level security;
alter table public.session_checkins enable row level security;
alter table public.session_plans enable row level security;
alter table public.monthly_reports enable row level security;
revoke all on public.month_goals, public.session_plans, public.session_checkins, public.monthly_reports from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Helpers
-- ---------------------------------------------------------------------------
create or replace function public.my_email()
returns text language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

-- Week of the month for a date: days 1-7 = 1, 8-14 = 2, 15-21 = 3, 22 onwards = 4 (checkpoint).
create or replace function public.plan_week(p_date date)
returns smallint language sql immutable as $$
  select least(4, (extract(day from p_date)::int - 1) / 7 + 1)::smallint
$$;

-- ---------------------------------------------------------------------------
-- 3. Coach functions (level 1 and up)
-- ---------------------------------------------------------------------------

-- Month goals for one month (all groups).
create or replace function public.coach_month_goals(p_month date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_level(1);
  return coalesce((select jsonb_agg(to_jsonb(g) - 'raw' order by g.squad)
                   from public.month_goals g
                   where g.month = date_trunc('month', p_month)::date), '[]'::jsonb);
end;
$$;

create or replace function public.coach_save_month_goal(
  p_month date, p_squad text, p_goal text,
  p_measure_1 text, p_measure_2 text, p_measure_3 text,
  p_wk1 text, p_wk2 text, p_wk3 text, p_wk4 text,
  p_raw jsonb default null, p_flags text[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public.require_level(1);
  insert into public.month_goals as g (month, squad, goal, measure_1, measure_2, measure_3,
                                       wk1_theme, wk2_theme, wk3_theme, wk4_theme, raw, ai_flags, written_by)
  values (date_trunc('month', p_month)::date, p_squad, btrim(p_goal),
          nullif(btrim(p_measure_1), ''), nullif(btrim(p_measure_2), ''), nullif(btrim(p_measure_3), ''),
          nullif(btrim(p_wk1), ''), nullif(btrim(p_wk2), ''), nullif(btrim(p_wk3), ''), nullif(btrim(p_wk4), ''),
          p_raw, coalesce(p_flags, '{}'), public.my_email())
  on conflict (month, squad) do update set
    goal = excluded.goal, measure_1 = excluded.measure_1, measure_2 = excluded.measure_2,
    measure_3 = excluded.measure_3, wk1_theme = excluded.wk1_theme, wk2_theme = excluded.wk2_theme,
    wk3_theme = excluded.wk3_theme, wk4_theme = excluded.wk4_theme,
    raw = coalesce(excluded.raw, g.raw), ai_flags = excluded.ai_flags,
    written_by = excluded.written_by, updated_at = now()
  returning id into v_id;
  return v_id;
end;
$$;

-- Session plans between two dates (all groups). Coaches see each other's plans.
create or replace function public.coach_session_plans(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_level(1);
  return coalesce((select jsonb_agg((to_jsonb(s) - 'raw')
                                    || jsonb_build_object('mine', s.coach_email = public.my_email(),
                                                          'coach_name', public.staff_name(s.coach_email))
                                    order by s.session_date desc, s.squad)
                   from public.session_plans s
                   where s.session_date between p_from and p_to), '[]'::jsonb);
end;
$$;

-- Saves a plan. A coach can change only their own plans; management can change any.
create or replace function public.coach_save_session_plan(
  p_date date, p_squad text, p_theme text, p_goal text,
  p_warmup_min int, p_warmup text, p_opener_min int, p_opener text,
  p_skills_min int, p_skills text, p_game_min int, p_game text,
  p_fitness_min int, p_fitness text, p_review_min int, p_review text,
  p_raw jsonb default null, p_flags text[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_owner text;
begin
  perform public.require_level(1);
  select coach_email into v_owner from public.session_plans where session_date = p_date and squad = p_squad;
  if v_owner is not null and v_owner <> public.my_email() and not public.is_manager() then
    raise exception 'Another coach already planned % for %', p_squad, p_date using errcode = '42501';
  end if;
  insert into public.session_plans as s (session_date, squad, week, theme, goal,
      warmup_min, warmup, opener_min, opener, skills_min, skills, game_min, game,
      fitness_min, fitness, review_min, review, raw, ai_flags, coach_email)
  values (p_date, p_squad, public.plan_week(p_date), nullif(btrim(p_theme), ''), btrim(p_goal),
      coalesce(p_warmup_min, 10), nullif(btrim(p_warmup), ''), coalesce(p_opener_min, 10), nullif(btrim(p_opener), ''),
      coalesce(p_skills_min, 20), nullif(btrim(p_skills), ''), coalesce(p_game_min, 20), nullif(btrim(p_game), ''),
      coalesce(p_fitness_min, 8), nullif(btrim(p_fitness), ''), coalesce(p_review_min, 7), nullif(btrim(p_review), ''),
      p_raw, coalesce(p_flags, '{}'), public.my_email())
  on conflict (session_date, squad) do update set
    theme = excluded.theme, goal = excluded.goal,
    warmup_min = excluded.warmup_min, warmup = excluded.warmup,
    opener_min = excluded.opener_min, opener = excluded.opener,
    skills_min = excluded.skills_min, skills = excluded.skills,
    game_min = excluded.game_min, game = excluded.game,
    fitness_min = excluded.fitness_min, fitness = excluded.fitness,
    review_min = excluded.review_min, review = excluded.review,
    raw = coalesce(excluded.raw, s.raw), ai_flags = excluded.ai_flags, updated_at = now()
  returning id into v_id;
  return v_id;
end;
$$;

-- Quick check-in after a session. Saving again for the same date and group updates it.
create or replace function public.coach_save_checkin(
  p_date date, p_squad text, p_theme text, p_rating int,
  p_win text, p_concern text, p_notes text,
  p_raw jsonb default null, p_flags text[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public.require_level(1);
  insert into public.session_checkins as c (session_date, squad, theme, rating, win, concern, notes, raw, ai_flags, coach_email)
  values (p_date, p_squad, nullif(btrim(p_theme), ''), p_rating, nullif(btrim(p_win), ''), nullif(btrim(p_concern), ''),
          nullif(btrim(p_notes), ''), p_raw, coalesce(p_flags, '{}'), public.my_email())
  on conflict (session_date, squad, coach_email) do update set
    theme = excluded.theme, rating = excluded.rating, win = excluded.win, concern = excluded.concern,
    notes = excluded.notes, raw = coalesce(excluded.raw, c.raw), ai_flags = excluded.ai_flags, updated_at = now()
  returning id into v_id;
  return v_id;
end;
$$;

-- Check-ins between two dates (all groups), so coaches can see what the others worked on.
create or replace function public.coach_checkins(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_level(1);
  return coalesce((select jsonb_agg((to_jsonb(c) - 'raw')
                                    || jsonb_build_object('mine', c.coach_email = public.my_email(),
                                                          'coach_name', public.staff_name(c.coach_email))
                                    order by c.session_date desc, c.squad)
                   from public.session_checkins c
                   where c.session_date between p_from and p_to), '[]'::jsonb);
end;
$$;

-- Coach summaries that management has marked final, for the groups this coach worked with that
-- month (wrote the month goal, a check-in or a plan). Management sees all of them.
create or replace function public.coach_my_summaries()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_me text := public.my_email();
begin
  perform public.require_level(1);
  return coalesce((select jsonb_agg(jsonb_build_object('month', r.month, 'squad', r.squad,
                                    'coach_summary', r.coach_summary, 'updated_at', r.updated_at)
                                    order by r.month desc, r.squad)
    from public.monthly_reports r
    where r.status = 'final' and r.coach_summary <> ''
      and r.month > current_date - interval '13 months'
      and (public.is_manager()
           or exists (select 1 from public.month_goals g where g.month = r.month and g.squad = r.squad and g.written_by = v_me)
           or exists (select 1 from public.session_checkins c where c.squad = r.squad and c.coach_email = v_me
                        and c.session_date >= r.month and c.session_date < (r.month + interval '1 month')::date)
           or exists (select 1 from public.session_plans s where s.squad = r.squad and s.coach_email = v_me
                        and s.session_date >= r.month and s.session_date < (r.month + interval '1 month')::date))
  ), '[]'::jsonb);
end;
$$;

-- "How did it go" note after the session.
create or replace function public.coach_save_reflection(p_id uuid, p_text text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_level(1);
  update public.session_plans
     set reflection = nullif(btrim(p_text), ''), reflection_at = now(), updated_at = now()
   where id = p_id and (coach_email = public.my_email() or public.is_manager());
  if not found then raise exception 'You can only add notes to your own plans' using errcode = '42501'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Management functions (level 2)
-- ---------------------------------------------------------------------------

-- The coaches of one group in one month: everyone whose usual group it is, and everyone who
-- sent a check-in for it, with how many. A coach covering another group shows under both.
create or replace function public.group_coaches(p_month date, p_squad text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', public.staff_name(x.email), 'checkins', x.n,
                                               'usual', x.usual)
                            order by x.usual desc, x.n desc, public.staff_name(x.email)), '[]'::jsonb)
  from (
    select e.email, coalesce(c.n, 0) as n, coalesce(st.default_squad = p_squad, false) as usual
    from (select lower(email) as email from public.staff where default_squad = p_squad
          union
          select lower(coach_email) from public.session_checkins
           where squad = p_squad and session_date >= date_trunc('month', p_month)::date
             and session_date < (date_trunc('month', p_month) + interval '1 month')::date) e
    left join public.staff st on lower(st.email) = e.email
    left join (select lower(coach_email) as email, count(*) as n from public.session_checkins
                where squad = p_squad and session_date >= date_trunc('month', p_month)::date
                  and session_date < (date_trunc('month', p_month) + interval '1 month')::date
                group by 1) c on c.email = e.email
  ) x;
$$;

-- Every group's coaches for one month (management's Staff page).
create or replace function public.admin_group_coaches(p_month date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_level(2);
  return coalesce((
    select jsonb_object_agg(g.squad, public.group_coaches(p_month, g.squad))
    from (select default_squad as squad from public.staff where default_squad is not null
          union
          select squad from public.session_checkins
           where session_date >= date_trunc('month', p_month)::date
             and session_date < (date_trunc('month', p_month) + interval '1 month')::date) g
  ), '{}'::jsonb);
end;
$$;

-- Everything the monthly report is written from, for one month and group.
-- Attendance is counts only: no player names leave the database here.
create or replace function public.admin_report_data(p_month date, p_squad text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_month date := date_trunc('month', p_month)::date;
begin
  perform public.require_level(2);
  return jsonb_build_object(
    'month', to_char(v_month, 'YYYY-MM'),
    'squad', p_squad,
    'goal', (select to_jsonb(g) - 'raw' - 'id' - 'written_by' - 'created_at' - 'updated_at' - 'ai_flags'
             from public.month_goals g where g.month = v_month and g.squad = p_squad),
    'plans', coalesce((select jsonb_agg(jsonb_build_object(
                 'date', s.session_date, 'week', s.week, 'theme', s.theme, 'goal', s.goal,
                 'blocks', jsonb_build_array(
                    jsonb_build_object('block', 'Warm-up', 'minutes', s.warmup_min, 'plan', s.warmup),
                    jsonb_build_object('block', 'Game opener', 'minutes', s.opener_min, 'plan', s.opener),
                    jsonb_build_object('block', 'Skills', 'minutes', s.skills_min, 'plan', s.skills),
                    jsonb_build_object('block', 'Game', 'minutes', s.game_min, 'plan', s.game),
                    jsonb_build_object('block', 'Fitness', 'minutes', s.fitness_min, 'plan', s.fitness),
                    jsonb_build_object('block', 'Review', 'minutes', s.review_min, 'plan', s.review)),
                 'how_it_went', s.reflection) order by s.session_date)
               from public.session_plans s
               where s.squad = p_squad and s.session_date >= v_month
                 and s.session_date < (v_month + interval '1 month')::date), '[]'::jsonb),
    'checkins', coalesce((select jsonb_agg(jsonb_build_object(
                 'date', c.session_date, 'week', public.plan_week(c.session_date), 'theme', c.theme,
                 'rating_1_to_5', c.rating, 'win', c.win, 'concern', c.concern, 'notes', c.notes)
                 order by c.session_date)
               from public.session_checkins c
               where c.squad = p_squad and c.session_date >= v_month
                 and c.session_date < (v_month + interval '1 month')::date), '[]'::jsonb),
    -- Attendance is recorded per player, so a group's turnout depends on each player's group
    -- (Admin > Players). players_without_group and came_all_groups show when that's the gap,
    -- and roll_call_taken shows sessions where nobody was marked at all.
    'attendance', jsonb_build_object(
      'players_in_group', (select count(*) from public.players p where p.active and p.squad = p_squad),
      'players_without_group', (select count(*) from public.players p where p.active and p.squad is null),
      'sessions', coalesce((select jsonb_agg(jsonb_build_object(
            'date', se.session_date,
            'came', (select count(*) from public.attendance a join public.players p on p.id = a.player_id
                     where a.session_id = se.id and p.squad = p_squad and a.status in ('present', 'late')),
            'came_all_groups', (select count(*) from public.attendance a
                     where a.session_id = se.id and a.status in ('present', 'late')),
            'roll_call_taken', exists (select 1 from public.attendance a where a.session_id = se.id)
          ) order by se.session_date)
        from public.sessions se
        where not se.cancelled and se.session_date >= v_month
          and se.session_date < (v_month + interval '1 month')::date), '[]'::jsonb)),
    'report', (select to_jsonb(r) - 'stats' from public.monthly_reports r where r.month = v_month and r.squad = p_squad),
    -- Who coached this group this month. Shown on the reports page only; the server leaves it out
    -- of what goes to the AI model.
    'coaches', public.group_coaches(v_month, p_squad)
  );
end;
$$;

-- Saves (or replaces) the drafts for one month and group.
drop function if exists public.admin_save_report(date, text, text, text, jsonb, text, text);  -- earlier version
create or replace function public.admin_save_report(
  p_month date, p_squad text, p_management text, p_coaches text, p_parents text,
  p_stats jsonb default null, p_model text default null, p_status text default 'draft')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public.require_level(2);
  insert into public.monthly_reports as r (month, squad, management_report, coach_summary, parent_summary, stats, model, status, updated_by)
  values (date_trunc('month', p_month)::date, p_squad, coalesce(p_management, ''), coalesce(p_coaches, ''), coalesce(p_parents, ''),
          p_stats, p_model, coalesce(p_status, 'draft'), public.my_email())
  on conflict (month, squad) do update set
    management_report = excluded.management_report, coach_summary = excluded.coach_summary,
    parent_summary = excluded.parent_summary,
    stats = coalesce(excluded.stats, r.stats), model = coalesce(excluded.model, r.model),
    status = excluded.status, updated_by = excluded.updated_by, updated_at = now()
  returning id into v_id;
  return v_id;
end;
$$;

-- Active player names, only so the server can strip them before anything goes to the AI model.
create or replace function public.admin_player_names()
returns text[] language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_level(2);
  return coalesce((select array_agg(display_name) from public.players), '{}');
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Who can call what
-- ---------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'my_email()', 'plan_week(date)',
    'coach_month_goals(date)',
    'coach_save_month_goal(date,text,text,text,text,text,text,text,text,text,jsonb,text[])',
    'coach_session_plans(date,date)',
    'coach_save_session_plan(date,text,text,text,integer,text,integer,text,integer,text,integer,text,integer,text,integer,text,jsonb,text[])',
    'coach_save_reflection(uuid,text)',
    'coach_save_checkin(date,text,text,integer,text,text,text,jsonb,text[])',
    'coach_checkins(date,date)',
    'coach_my_summaries()',
    'admin_report_data(date,text)',
    'admin_group_coaches(date)',
    'admin_save_report(date,text,text,text,text,jsonb,text,text)',
    'admin_player_names()'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Only called from inside the functions above.
revoke all on function public.group_coaches(date, text) from public, anon, authenticated;

notify pgrst, 'reload schema';
