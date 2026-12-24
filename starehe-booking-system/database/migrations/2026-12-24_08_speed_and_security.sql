-- =====================================================================
-- Migration 08 — speed and security
-- Safe to run more than once. Changes no data.
--
-- 1. Faster row-level security
--    Policies called auth.uid() / is_staff() / current_user_role() once
--    for EVERY row a query looked at. Wrapping them in (select …) lets
--    Postgres work them out once per query instead (Supabase's own
--    recommendation). Who can see what is exactly the same as before.
--
-- 2. master_list_student_counts(ids) — student and flagged counts for many
--    master lists in one call (replaces one query per master list in the
--    approver queue, and downloading every student row in the kitchen).
--
-- 3. Indexes for the admin activity log, teacher bookings and the
--    sign-up abuse checks on the public teacher booking form.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Row-level security: evaluate the caller once per query
-- ---------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('users',               'users_select',               'using',      $e$id = (select auth.uid()) or (select public.current_user_role()) = 'admin'$e$),
      ('users',               'users_update_own',           'using',      $e$id = (select auth.uid())$e$),
      ('users',               'users_update_own',           'with check', $e$id = (select auth.uid())$e$),
      ('club_patrons',        'club_patrons_select',        'using',      $e$id = (select auth.uid()) or (select public.is_staff())$e$),
      ('club_patrons',        'club_patrons_insert_own',    'with check', $e$id = (select auth.uid())$e$),
      ('club_patrons',        'club_patrons_update_own',    'using',      $e$id = (select auth.uid())$e$),
      ('club_patrons',        'club_patrons_update_own',    'with check', $e$id = (select auth.uid())$e$),
      ('bookings',            'bookings_select',            'using',      $e$club_patron_id = (select auth.uid()) or (select public.is_staff())$e$),
      ('bookings',            'bookings_insert_own',        'with check', $e$club_patron_id = (select auth.uid()) and booking_type = 'club_function' and status = 'pending' and pdf_path is null and teacher_id is null$e$),
      ('master_lists',        'master_lists_select',        'using',      $e$(select public.is_staff()) or public.owns_booking(booking_id)$e$),
      ('master_list_students','mls_select',                 'using',      $e$(select public.is_staff()) or public.owns_master_list(master_list_id)$e$),
      ('requisitions',        'requisitions_select',        'using',      $e$(select public.is_staff()) or public.owns_booking(booking_id)$e$),
      ('approvals',           'approvals_select',           'using',      $e$(select public.is_staff()) or public.owns_booking(booking_id)$e$),
      ('notifications',       'notifications_select_own',   'using',      $e$user_id = (select auth.uid())$e$),
      ('notifications',       'notifications_update_own',   'using',      $e$user_id = (select auth.uid())$e$),
      ('notifications',       'notifications_update_own',   'with check', $e$user_id = (select auth.uid())$e$),
      ('emails',              'emails_select',              'using',      $e$(select public.current_user_role()) = 'admin' or public.owns_booking(booking_id)$e$),
      ('booking_suspensions', 'booking_suspensions_select', 'using',      $e$(select public.is_staff()) or public.owns_booking(booking_id)$e$),
      ('club_suspensions',    'club_suspensions_select',    'using',      $e$patron_id = (select auth.uid()) or (select public.is_staff())$e$),
      ('academic_terms',      'academic_terms_select',      'using',      $e$(select public.is_staff())$e$)
    ) as v(tbl, pol, kind, expr)
  loop
    -- Only touch policies that exist, so this never fails part-way.
    if exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = r.tbl and policyname = r.pol
    ) then
      execute format('alter policy %I on public.%I %s (%s)', r.pol, r.tbl, r.kind, r.expr);
    end if;
  end loop;
end
$$;

-- ---------------------------------------------------------------------
-- 2. Student counts for many master lists at once
-- ---------------------------------------------------------------------
create or replace function public.master_list_student_counts(p_ids uuid[])
returns table (master_list_id uuid, total bigint, flagged bigint)
language sql stable
set search_path = public
as $$
  select s.master_list_id,
         count(*)                                   as total,
         count(*) filter (where s.flag_type is not null) as flagged
  from public.master_list_students s
  where s.master_list_id = any (p_ids)
  group by s.master_list_id
$$;

-- Server only (the app calls it with the service-role key).
revoke all on function public.master_list_student_counts(uuid[]) from public, anon, authenticated;
grant execute on function public.master_list_student_counts(uuid[]) to service_role;

-- ---------------------------------------------------------------------
-- 3. Indexes
-- ---------------------------------------------------------------------
create index if not exists audit_logs_created_idx      on public.audit_logs (created_at desc);
create index if not exists bookings_teacher_idx        on public.bookings (teacher_id) where teacher_id is not null;
create index if not exists bookings_resource_idx       on public.bookings (resource_id) where resource_id is not null;
create index if not exists bookings_teacher_recent_idx on public.bookings (created_at desc) where booking_type = 'teacher';
create index if not exists teachers_email_recent_idx   on public.teachers (email, created_at desc);
