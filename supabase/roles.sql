-- Aegir staff levels: 1 = coach, 2 = management.
-- Run once in Supabase > SQL Editor, after schema.sql and admin.sql. Safe to run again.
--
-- How the security works
--   * Every staff login has a level in public.staff. No row means no access at all.
--   * Every staff page asks the database for its data through a function, and each function
--     checks the caller's level first. A level 1 login gets "Not allowed" from every level 2
--     function, even if someone opens a management page directly. The page check only decides
--     what to draw; the database check is what keeps the data safe.
--   * Coaches never see parents' phone numbers or emails, or players' birth years.

-- ---------------------------------------------------------------------------
-- 1. Staff table: the level is the source of truth.
--    `role` stays as a read-only text copy ('coach' / 'manager') so older functions keep working.
-- ---------------------------------------------------------------------------
alter table public.staff add column if not exists level smallint;

do $$
declare
  pol record;
  saved jsonb := '[]'::jsonb;
begin
  -- Only on the first run: copy the old text role into the new level, then make role derived.
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'staff' and column_name = 'role'
               and is_generated = 'NEVER') then
    update public.staff set level = case role when 'manager' then 2 else 1 end where level is null;

    -- Row-level security policies that read staff.role (for example "managers read leads" on
    -- trial_leads) block dropping the column. Save each one, drop it, and put it back unchanged
    -- once role exists again as a copy of level, so those tables keep the same rules.
    for pol in
      select distinct p.schemaname, p.tablename, p.policyname, p.permissive, p.roles, p.cmd,
             p.qual, p.with_check
      from pg_depend d
      join pg_policy pp on d.classid = 'pg_policy'::regclass and d.objid = pp.oid
      join pg_class c on c.oid = pp.polrelid
      join pg_namespace n on n.oid = c.relnamespace
      join pg_policies p on p.schemaname = n.nspname and p.tablename = c.relname and p.policyname = pp.polname
      where d.refobjid = 'public.staff'::regclass
        and d.refobjsubid = (select attnum from pg_attribute
                             where attrelid = 'public.staff'::regclass and attname = 'role')
    loop
      saved := saved || jsonb_build_object(
        'sql', format('create policy %I on %I.%I as %s for %s to %s%s%s',
                      pol.policyname, pol.schemaname, pol.tablename, pol.permissive, pol.cmd,
                      (select string_agg(case when r = 'public' then 'public' else quote_ident(r::text) end, ', ')
                         from unnest(pol.roles) r),
                      case when pol.qual is not null then ' using (' || pol.qual || ')' else '' end,
                      case when pol.with_check is not null then ' with check (' || pol.with_check || ')' else '' end));
      execute format('drop policy %I on %I.%I', pol.policyname, pol.schemaname, pol.tablename);
    end loop;

    alter table public.staff drop constraint if exists staff_role_check;
    alter table public.staff drop column role;  -- fails with a clear message if a view still uses it
    alter table public.staff add column role text
      generated always as (case level when 2 then 'manager' else 'coach' end) stored;

    for pol in select value->>'sql' as sql from jsonb_array_elements(saved) loop
      execute pol.sql;
    end loop;
  end if;
end $$;

alter table public.staff alter column level set not null;
alter table public.staff drop constraint if exists staff_level_check;
alter table public.staff add constraint staff_level_check check (level in (1, 2));
alter table public.staff add column if not exists role text
  generated always as (case level when 2 then 'manager' else 'coach' end) stored;
alter table public.staff add column if not exists created_at timestamptz not null default now();

-- The training groups. U12 has two levels; plain 'U12' stays valid for players not placed yet and
-- for records from before the split. To add or rename a group, change this list (and SQUADS in
-- public/attendance/common.js), then run this file again.
create or replace function public.squad_ok(p text)
returns boolean language sql immutable as $$
  select p in ('U12 Beginner', 'U12 Intermediate', 'U12', 'U16', 'U21', 'Masters');
$$;

-- Players: which group they train with (shown to coaches, set by management).
alter table public.players add column if not exists squad text;
alter table public.players drop constraint if exists players_squad_check;
alter table public.players add constraint players_squad_check
  check (squad is null or public.squad_ok(squad));

-- Staff: the name shown on check-ins and reports, and the group each coach usually takes.
-- The default group only pre-fills the coach's forms: any coach can still pick any group.
alter table public.staff add column if not exists display_name text;
alter table public.staff add column if not exists default_squad text;
alter table public.staff drop constraint if exists staff_display_name_check;
alter table public.staff add constraint staff_display_name_check
  check (display_name is null or length(btrim(display_name)) between 1 and 40);
alter table public.staff drop constraint if exists staff_default_squad_check;
alter table public.staff add constraint staff_default_squad_check
  check (default_squad is null or public.squad_ok(default_squad));

-- A staff member's name for pages: their display name, or the username part of the login.
create or replace function public.staff_name(p_email text)
returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(btrim(display_name), '') from public.staff where lower(email) = lower(p_email)),
                  split_part(coalesce(p_email, ''), '@', 1));
$$;

-- ---------------------------------------------------------------------------
-- 2. Who is calling
-- ---------------------------------------------------------------------------
-- Level of the logged-in person: 0 (not staff), 1 (coach) or 2 (management).
create or replace function public.my_level()
returns integer
language sql stable security definer set search_path = public as $$
  select coalesce((
    select level::integer from public.staff
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  ), 0);
$$;

-- Kept for the existing attendance functions, which check my_role().
create or replace function public.my_role()
returns text
language sql stable security definer set search_path = public as $$
  select case public.my_level() when 2 then 'manager' when 1 then 'coach' else null end;
$$;

create or replace function public.is_manager()
returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_level() >= 2;
$$;

-- Stops the calling function unless the caller has at least this level.
create or replace function public.require_level(p_level integer)
returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if public.my_level() < p_level then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Level 1 (coaches and management)
-- ---------------------------------------------------------------------------
-- The signed-in staff member's own name, level and usual group (pre-fills the coach forms).
create or replace function public.my_staff_profile()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_level(1);
  return (select jsonb_build_object('email', email, 'level', level, 'name', public.staff_name(email),
                                    'default_squad', default_squad)
            from public.staff where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
end;
$$;

-- Player list for the pool deck: names, groups and recent attendance. No birth years.
create or replace function public.coach_players()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_level(1);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', p.id, 'name', p.display_name, 'squad', p.squad,
             'last_seen', (select max(s.session_date) from public.attendance a
                           join public.sessions s on s.id = a.session_id
                           where a.player_id = p.id and a.status in ('present', 'late')),
             'recent', (select count(*) from public.attendance a
                        join public.sessions s on s.id = a.session_id
                        where a.player_id = p.id and a.status in ('present', 'late')
                          and not s.cancelled and s.session_date > current_date - 30))
           order by p.squad nulls last, p.display_name)
    from public.players p where p.active
  ), '[]'::jsonb);
end;
$$;

-- Trial children from 3 days ago to 14 days ahead. No parent contact details.
create or replace function public.coach_trials()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_level(1);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', t.id, 'child_name', t.child_name, 'child_age', t.child_age,
             'swim_ability', t.swim_ability, 'trial_date', t.trial_date, 'status', t.status)
           order by t.trial_date, t.child_name)
    from public.trial_leads t
    where t.trial_date between current_date - 3 and current_date + 14
      and t.status in ('new', 'contacted', 'trial_booked', 'attended')
  ), '[]'::jsonb);
end;
$$;

-- A coach marks whether a trial child came. Only for trials in the same date window.
create or replace function public.coach_mark_trial(p_id uuid, p_attended boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_level(1);
  update public.trial_leads
     set status = case when p_attended then 'attended' else 'trial_booked' end
   where id = p_id
     and trial_date between current_date - 3 and current_date + 14
     and status in ('new', 'contacted', 'trial_booked', 'attended');
  if not found then raise exception 'That trial can no longer be changed here'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Level 2 (management only)
-- ---------------------------------------------------------------------------
create or replace function public.admin_trial_leads(p_limit integer default 200)
returns setof public.trial_leads
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_level(2);
  return query
    select * from public.trial_leads
    order by created_at desc
    limit least(greatest(coalesce(p_limit, 200), 1), 1000);
end;
$$;

create or replace function public.admin_set_trial_status(p_id uuid, p_status text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_level(2);
  update public.trial_leads set status = p_status where id = p_id;
end;
$$;

create or replace function public.admin_players()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_level(2);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', id, 'name', display_name, 'squad', squad, 'birth_year', birth_year,
             'active', active, 'joined_on', joined_on)
           order by active desc, display_name)
    from public.players
  ), '[]'::jsonb);
end;
$$;

-- Add a player (p_id null) or update one. Archive by setting p_active to false.
create or replace function public.admin_save_player(
  p_id uuid, p_name text, p_squad text, p_birth_year integer, p_active boolean, p_joined_on date)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  perform public.require_level(2);
  if p_id is null then
    insert into public.players (display_name, squad, birth_year, active, joined_on)
    values (btrim(p_name), nullif(p_squad, ''), p_birth_year, coalesce(p_active, true), coalesce(p_joined_on, current_date))
    returning id into v_id;
  else
    update public.players
       set display_name = btrim(p_name), squad = nullif(p_squad, ''), birth_year = p_birth_year,
           active = coalesce(p_active, active), joined_on = coalesce(p_joined_on, joined_on)
     where id = p_id
    returning id into v_id;
    if v_id is null then raise exception 'Player not found'; end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.admin_staff()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_level(2);
  return coalesce((
    select jsonb_agg(jsonb_build_object('email', email, 'level', level, 'created_at', created_at,
                                        'display_name', display_name, 'default_squad', default_squad)
                     order by level desc, email)
    from public.staff
  ), '[]'::jsonb);
end;
$$;

-- Name and usual group for a staff login. Blank clears either.
create or replace function public.admin_set_staff_profile(p_email text, p_name text, p_squad text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_squad text := nullif(btrim(coalesce(p_squad, '')), '');
begin
  perform public.require_level(2);
  if v_squad is not null and not public.squad_ok(v_squad) then raise exception 'Unknown group %', v_squad; end if;
  update public.staff
     set display_name = nullif(left(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), 40), ''), default_squad = v_squad
   where lower(email) = lower(btrim(p_email));
  if not found then raise exception 'No staff login %', p_email; end if;
end;
$$;

-- Give a login access (or change its level). The login itself is made in Supabase Auth,
-- or by the website's /api/admin/staff route.
create or replace function public.admin_set_staff(p_email text, p_level integer)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(btrim(p_email));
begin
  perform public.require_level(2);
  if p_level not in (1, 2) then raise exception 'Level must be 1 (coach) or 2 (management)'; end if;
  if v_email = lower(auth.jwt() ->> 'email') and p_level < 2 then
    raise exception 'You cannot lower your own level';
  end if;
  insert into public.staff (email, level) values (v_email, p_level)
  on conflict (email) do update set level = excluded.level;
end;
$$;

-- Take away a login's access. The login can still sign in but sees nothing.
create or replace function public.admin_remove_staff(p_email text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_level(2);
  if lower(btrim(p_email)) = lower(auth.jwt() ->> 'email') then
    raise exception 'You cannot remove your own access';
  end if;
  delete from public.staff where lower(email) = lower(btrim(p_email));
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Who may call what. Nothing here is open to the public (anon).
-- ---------------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'my_level()', 'my_role()', 'is_manager()', 'require_level(integer)', 'staff_name(text)', 'my_staff_profile()',
    'coach_players()', 'coach_trials()', 'coach_mark_trial(uuid, boolean)',
    'admin_trial_leads(integer)', 'admin_set_trial_status(uuid, text)',
    'admin_players()', 'admin_save_player(uuid, text, text, integer, boolean, date)',
    'admin_staff()', 'admin_set_staff(text, integer)', 'admin_remove_staff(text)',
    'admin_set_staff_profile(text, text, text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
