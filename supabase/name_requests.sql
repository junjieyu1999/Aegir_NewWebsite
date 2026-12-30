-- Player requests from the check-in page: "Can't find my name?" and "My birth year is wrong".
-- Run once in Supabase > SQL Editor, after schema.sql and roles.sql. Safe to run again.
--
-- How it works
--   * A player who can't find their name on /attendance/check-in/ sends their name, birth year,
--     group (or "not sure") and an optional note. It is saved here as a pending request,
--     tied to the session they were trying to check in to.
--   * Only someone holding the live QR code can send one, and only while check-in is open
--     (30 minutes before the session starts until 30 minutes after it ends).
--   * The public (anon) role cannot read this table, or any other. It can only call
--     request_missing_name(), which saves one request and returns nothing but "ok".
--   * Management (level 2) sees the requests on /admin/name-requests/ and either adds the
--     player, links the request to a player who is already on the list, or dismisses it.
--     Adding or linking can also mark the player present for that session.
--   * No contact details or ID numbers are collected: only what a players row needs.
--   * A player whose birth year is refused can say which year is right. Management checks it and
--     corrects the player's birth year (which also unlocks check-in) or dismisses it.
--   * Handled requests are deleted after 90 days.

create table if not exists public.player_requests (
  id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  session_id uuid null,
  session_date date null,
  player_name text not null,
  birth_year integer not null,
  squad text null,
  note text null,
  -- An archived player with the same name, found when the request came in.
  archived_match uuid null,
  status text not null default 'pending',
  player_id uuid null,
  handled_at timestamptz null,
  handled_by text null,
  constraint player_requests_pkey primary key (id),
  constraint player_requests_session_fkey foreign key (session_id) references public.sessions (id) on delete set null,
  constraint player_requests_player_fkey foreign key (player_id) references public.players (id) on delete set null,
  constraint player_requests_archived_fkey foreign key (archived_match) references public.players (id) on delete set null,
  constraint player_requests_name_check check (length(btrim(player_name)) between 2 and 80),
  constraint player_requests_birth_year_check check (birth_year between 1990 and 2035),
  constraint player_requests_squad_check check (squad is null or public.squad_ok(squad)),
  constraint player_requests_note_check check (note is null or length(note) <= 200),
  constraint player_requests_status_check check (status in ('pending', 'added', 'linked', 'dismissed'))
);
-- Added 30 Dec 2026: the kind of request, and for a birth year fix, the player it is about.
alter table public.player_requests add column if not exists kind text not null default 'missing';
alter table public.player_requests add column if not exists target_player uuid null;
alter table public.player_requests drop constraint if exists player_requests_kind_check;
alter table public.player_requests add constraint player_requests_kind_check check (kind in ('missing', 'birth_year'));
alter table public.player_requests drop constraint if exists player_requests_target_fkey;
alter table public.player_requests add constraint player_requests_target_fkey
  foreign key (target_player) references public.players (id) on delete cascade;
alter table public.player_requests drop constraint if exists player_requests_status_check;
alter table public.player_requests add constraint player_requests_status_check
  check (status in ('pending', 'added', 'linked', 'fixed', 'dismissed'));

create index if not exists player_requests_status_idx on public.player_requests using btree (status, created_at desc);
create index if not exists player_requests_session_idx on public.player_requests using btree (session_id);

alter table public.player_requests enable row level security;
revoke all on table public.player_requests from public, anon, authenticated;
grant select, insert, update, delete on table public.player_requests to service_role;

-- ---------------------------------------------------------------------------
-- 1. Public: send a request (check-in page, with the session's QR token)
-- ---------------------------------------------------------------------------
create or replace function public.request_missing_name(
  p_token text, p_name text, p_birth_year integer, p_squad text default null, p_note text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_session public.sessions%rowtype;
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_squad text := nullif(btrim(coalesce(p_squad, '')), '');
  v_note text := nullif(left(regexp_replace(btrim(coalesce(p_note, '')), '\s+', ' ', 'g'), 200), '');
  v_active text;
  v_archived uuid;
  v_id uuid;
begin
  select * into v_session from public.sessions where token = coalesce(p_token, '') limit 1;
  if not found or v_session.cancelled then
    return jsonb_build_object('ok', false, 'message', 'This QR code is not active. Please scan the code your coach is showing.');
  end if;
  if now() < v_session.starts_at - interval '30 minutes' or now() > v_session.ends_at + interval '30 minutes' then
    return jsonb_build_object('ok', false, 'message', 'Check-in is closed for this session. Please tell your coach.');
  end if;

  if length(v_name) < 2 or length(v_name) > 80 or v_name !~ '[[:alpha:]]' then
    return jsonb_build_object('ok', false, 'field', 'name', 'message', 'Type your full name.');
  end if;
  if p_birth_year is null or p_birth_year < 1990 or p_birth_year > 2035 then
    return jsonb_build_object('ok', false, 'field', 'birth_year', 'message', 'Type your birth year, like 2012.');
  end if;
  -- Plain 'U12' means "not placed yet", so it isn't offered; anything not on the list counts as "not sure".
  if v_squad is not null and (v_squad = 'U12' or not public.squad_ok(v_squad)) then
    v_squad := null;
  end if;

  -- Already on the active list under this exact name: searching will find it.
  select display_name into v_active from public.players
   where active and lower(display_name) = lower(v_name) limit 1;
  if found then
    return jsonb_build_object('ok', false, 'field', 'name', 'on_list', true,
      'message', format('%s is already on the list. Search for your name and tap it.', v_active));
  end if;

  -- The same request for this session is already waiting.
  if exists (select 1 from public.player_requests
              where session_id = v_session.id and status = 'pending' and kind = 'missing'
                and lower(player_name) = lower(v_name)) then
    return jsonb_build_object('ok', true, 'already', true, 'name', v_name);
  end if;

  -- Spam limit: a session never needs this many.
  if (select count(*) from public.player_requests where session_id = v_session.id) >= 25 then
    return jsonb_build_object('ok', false, 'message', 'We can''t take more requests for this session. Please tell your coach.');
  end if;

  select id into v_archived from public.players
   where not active and lower(display_name) = lower(v_name) limit 1;

  insert into public.player_requests (session_id, session_date, player_name, birth_year, squad, note, archived_match)
  values (v_session.id, v_session.session_date, v_name, p_birth_year, v_squad, v_note, v_archived)
  returning id into v_id;

  -- Keep children's details no longer than needed.
  delete from public.player_requests
   where status <> 'pending' and coalesce(handled_at, created_at) < now() - interval '90 days';

  return jsonb_build_object('ok', true, 'id', v_id, 'name', v_name, 'squad', v_squad, 'session_date', v_session.session_date);
end;
$$;

-- A player whose birth year is refused at check-in says which year is right.
-- The current birth year on file is never sent back.
create or replace function public.request_birth_year_fix(
  p_token text, p_player_id uuid, p_birth_year integer, p_note text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_session public.sessions%rowtype;
  v_player public.players%rowtype;
  v_note text := nullif(left(regexp_replace(btrim(coalesce(p_note, '')), '\s+', ' ', 'g'), 200), '');
  v_id uuid;
begin
  select * into v_session from public.sessions where token = coalesce(p_token, '') limit 1;
  if not found or v_session.cancelled then
    return jsonb_build_object('ok', false, 'message', 'This QR code is not active. Please scan the code your coach is showing.');
  end if;
  if now() < v_session.starts_at - interval '30 minutes' or now() > v_session.ends_at + interval '30 minutes' then
    return jsonb_build_object('ok', false, 'message', 'Check-in is closed for this session. Please tell your coach.');
  end if;
  select * into v_player from public.players where id = p_player_id and active;
  if not found then
    return jsonb_build_object('ok', false, 'message', 'We could not find that player. Please tell your coach.');
  end if;
  if p_birth_year is null or p_birth_year < 1990 or p_birth_year > 2035 then
    return jsonb_build_object('ok', false, 'field', 'birth_year', 'message', 'Type your birth year, like 2012.');
  end if;
  if exists (select 1 from public.player_requests
              where session_id = v_session.id and status = 'pending' and kind = 'birth_year'
                and target_player = v_player.id) then
    return jsonb_build_object('ok', true, 'already', true, 'name', v_player.display_name);
  end if;
  if (select count(*) from public.player_requests where session_id = v_session.id) >= 25 then
    return jsonb_build_object('ok', false, 'message', 'We can''t take more requests for this session. Please tell your coach.');
  end if;

  insert into public.player_requests (kind, target_player, session_id, session_date, player_name, birth_year, squad, note)
  values ('birth_year', v_player.id, v_session.id, v_session.session_date, v_player.display_name, p_birth_year, v_player.squad, v_note)
  returning id into v_id;

  delete from public.player_requests
   where status <> 'pending' and coalesce(handled_at, created_at) < now() - interval '90 days';

  return jsonb_build_object('ok', true, 'id', v_id, 'name', v_player.display_name, 'squad', v_player.squad,
                            'session_date', v_session.session_date);
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Management (level 2)
-- ---------------------------------------------------------------------------
-- Requests to show: 'pending' (default), 'handled' (added, linked or dismissed) or 'all'.
-- Each request lists up to 5 players whose name shares a word with it, so a misspelt
-- or shortened name can be linked instead of added twice.
create or replace function public.admin_name_requests(p_show text default 'pending')
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_level(2);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', r.id, 'kind', r.kind, 'created_at', r.created_at, 'session_id', r.session_id, 'session_date', r.session_date,
             'target', (select jsonb_build_object('id', t.id, 'name', t.display_name, 'birth_year', t.birth_year,
                                                  'squad', t.squad, 'active', t.active, 'locked', t.locked_until > now())
                          from public.players t where t.id = r.target_player),
             'name', r.player_name, 'birth_year', r.birth_year, 'squad', r.squad, 'note', r.note,
             'status', r.status, 'handled_at', r.handled_at, 'handled_by', r.handled_by,
             'player_id', r.player_id, 'player_name', (select display_name from public.players where id = r.player_id),
             'session_open', (s.id is not null and not s.cancelled),
             'matches', case when r.kind <> 'missing' then '[]'::jsonb else coalesce((
               select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.display_name, 'squad', m.squad,
                                                   'active', m.active, 'birth_year', m.birth_year)
                                order by m.exact desc, m.same_year desc, m.active desc, m.display_name)
               from (select p.id, p.display_name, p.squad, p.active, p.birth_year,
                            lower(p.display_name) = lower(r.player_name) as exact,
                            p.birth_year = r.birth_year as same_year
                       from public.players p
                      where lower(p.display_name) = lower(r.player_name)
                         or p.id = r.archived_match
                         or exists (select 1
                                      from unnest(regexp_split_to_array(lower(r.player_name), '[^[:alnum:]]+')) a(w)
                                      join unnest(regexp_split_to_array(lower(p.display_name), '[^[:alnum:]]+')) b(w)
                                        on a.w = b.w
                                     where length(a.w) >= 3)
                      order by 6 desc, 7 desc nulls last, 4 desc, 2
                      limit 5) m), '[]'::jsonb) end)
           order by r.created_at desc)
    from public.player_requests r
    left join public.sessions s on s.id = r.session_id
    where case coalesce(p_show, 'pending')
            when 'pending' then r.status = 'pending'
            when 'handled' then r.status <> 'pending'
            else true end
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_name_request_count()
returns integer
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_level(2);
  return (select count(*)::integer from public.player_requests where status = 'pending');
end;
$$;

-- Marks a player present for the request's session, timed when the request came in
-- (late if that was more than 15 minutes after the start, as for a normal check-in).
-- Returns true if a mark was added, false if there was no open session or one already existed.
create or replace function public.mark_from_request(p_request public.player_requests, p_player_id uuid)
returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  v_session public.sessions%rowtype;
begin
  select * into v_session from public.sessions where id = p_request.session_id;
  if not found or v_session.cancelled then return false; end if;
  insert into public.attendance (session_id, player_id, status, checked_in_at, method)
  values (v_session.id, p_player_id,
          case when p_request.created_at > v_session.starts_at + interval '15 minutes' then 'late' else 'present' end,
          p_request.created_at, 'coach')
  on conflict (session_id, player_id) do nothing;
  return found;
end;
$$;

-- Add the player from a request. Name, group and birth year can be corrected first.
create or replace function public.admin_add_from_request(
  p_id uuid, p_name text, p_squad text, p_birth_year integer, p_mark_present boolean default true)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  r public.player_requests%rowtype;
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_player uuid;
  v_marked boolean := false;
begin
  perform public.require_level(2);
  select * into r from public.player_requests where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if r.status <> 'pending' then raise exception 'This request has already been handled'; end if;
  if r.kind <> 'missing' then raise exception 'This is a birth year request'; end if;
  if length(v_name) = 0 then raise exception 'Enter the player''s name'; end if;
  if exists (select 1 from public.players where lower(display_name) = lower(v_name)) then
    raise exception 'Another player already has that name. Use "Already on the list" instead, or change the name.';
  end if;

  insert into public.players (display_name, squad, birth_year, active, joined_on)
  values (v_name, nullif(btrim(coalesce(p_squad, '')), ''), p_birth_year, true,
          least(coalesce(r.session_date, current_date), current_date))
  returning id into v_player;

  if coalesce(p_mark_present, false) then
    v_marked := public.mark_from_request(r, v_player);
  end if;

  update public.player_requests
     set status = 'added', player_id = v_player, handled_at = now(), handled_by = auth.jwt() ->> 'email'
   where id = p_id;
  return jsonb_build_object('player_id', v_player, 'marked', v_marked);
end;
$$;

-- The player is already on the list (misspelt, nickname, or archived): link the request to them.
-- An archived player is made active again.
create or replace function public.admin_link_request(p_id uuid, p_player_id uuid, p_mark_present boolean default true)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  r public.player_requests%rowtype;
  v_was_active boolean;
  v_marked boolean := false;
begin
  perform public.require_level(2);
  select * into r from public.player_requests where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if r.status <> 'pending' then raise exception 'This request has already been handled'; end if;
  if r.kind <> 'missing' then raise exception 'This is a birth year request'; end if;
  select active into v_was_active from public.players where id = p_player_id for update;
  if not found then raise exception 'Player not found'; end if;
  if not v_was_active then
    update public.players set active = true where id = p_player_id;
  end if;

  if coalesce(p_mark_present, false) then
    v_marked := public.mark_from_request(r, p_player_id);
  end if;

  update public.player_requests
     set status = 'linked', player_id = p_player_id, handled_at = now(), handled_by = auth.jwt() ->> 'email'
   where id = p_id;
  return jsonb_build_object('player_id', p_player_id, 'marked', v_marked, 'reactivated', not v_was_active);
end;
$$;

-- Correct the birth year of the player a request is about. This also clears any check-in lock
-- from wrong tries, so the player can check in straight away.
create or replace function public.admin_fix_birth_year(p_id uuid, p_birth_year integer, p_mark_present boolean default true)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  r public.player_requests%rowtype;
  v_marked boolean := false;
begin
  perform public.require_level(2);
  select * into r from public.player_requests where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if r.status <> 'pending' then raise exception 'This request has already been handled'; end if;
  if r.kind <> 'birth_year' or r.target_player is null then raise exception 'This is not a birth year request'; end if;
  if p_birth_year is null or p_birth_year < 1990 or p_birth_year > 2035 then
    raise exception 'Birth year must be between 1990 and 2035';
  end if;
  update public.players set birth_year = p_birth_year, failed_attempts = 0, locked_until = null
   where id = r.target_player;
  if coalesce(p_mark_present, false) then
    v_marked := public.mark_from_request(r, r.target_player);
  end if;
  update public.player_requests
     set status = 'fixed', player_id = r.target_player, handled_at = now(), handled_by = auth.jwt() ->> 'email'
   where id = p_id;
  return jsonb_build_object('player_id', r.target_player, 'marked', v_marked);
end;
$$;

create or replace function public.admin_dismiss_request(p_id uuid)
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.require_level(2);
  update public.player_requests
     set status = 'dismissed', handled_at = now(), handled_by = auth.jwt() ->> 'email'
   where id = p_id and status = 'pending';
  if not found then raise exception 'This request has already been handled'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Who may call what
-- ---------------------------------------------------------------------------
revoke all on function public.request_missing_name(text, text, integer, text, text) from public;
grant execute on function public.request_missing_name(text, text, integer, text, text) to anon, authenticated;
revoke all on function public.request_birth_year_fix(text, uuid, integer, text) from public;
grant execute on function public.request_birth_year_fix(text, uuid, integer, text) to anon, authenticated;

revoke all on function public.mark_from_request(public.player_requests, uuid) from public, anon, authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'admin_name_requests(text)', 'admin_name_request_count()',
    'admin_add_from_request(uuid, text, text, integer, boolean)',
    'admin_link_request(uuid, uuid, boolean)', 'admin_dismiss_request(uuid)',
    'admin_fix_birth_year(uuid, integer, boolean)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
