-- Aegir website admin: lets managers see and update trial sign-ups on /admin/trials/.
-- Superseded by roles.sql (staff levels 1 and 2), which redefines these functions. Run this file first,
-- then roles.sql. If you run this file again later, run roles.sql again after it.
-- Run once in Supabase > SQL Editor, after schema.sql. Safe to run again.
--
-- Who counts as an admin: anyone in public.staff with role 'manager' (the same people who can
-- open the attendance dashboard). Coaches and the public get "not allowed".

create or replace function public.is_manager()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.staff
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')) and role = 'manager'
  );
$$;

create or replace function public.admin_trial_leads(p_limit integer default 200)
returns setof public.trial_leads
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_manager() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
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
  if not public.is_manager() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.trial_leads set status = p_status where id = p_id;
end;
$$;

revoke all on function public.is_manager() from public, anon;
revoke all on function public.admin_trial_leads(integer) from public, anon;
revoke all on function public.admin_set_trial_status(uuid, text) from public, anon;
grant execute on function public.is_manager() to authenticated;
grant execute on function public.admin_trial_leads(integer) to authenticated;
grant execute on function public.admin_set_trial_status(uuid, text) to authenticated;
