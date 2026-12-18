-- Two sample staff logins for testing the coach and management views.
-- Run in Supabase > SQL Editor after roles.sql. Safe to run again.
--
-- 1. First make the two logins in Supabase > Authentication > Users > Add user > Create new user,
--    tick "Auto Confirm User", and choose your own passwords (never commit passwords to GitHub):
--      coach.demo@aegir-staff.com     -> signs in as  coach.demo    (level 1, coach)
--      manager.demo@aegir-staff.com   -> signs in as  manager.demo  (level 2, management)
--    Or, once you are signed in as management, add them on /admin/staff/ instead and skip this file.
-- 2. Then run this to give them their levels.
-- 3. Delete both rows (or use "Remove access" on /admin/staff/) when you have finished testing.

insert into public.staff (email, level) values
  ('coach.demo@aegir-staff.com', 1),
  ('manager.demo@aegir-staff.com', 2)
on conflict (email) do update set level = excluded.level;

select email, level, role from public.staff order by level desc, email;
