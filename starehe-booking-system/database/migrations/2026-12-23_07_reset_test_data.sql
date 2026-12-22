-- =====================================================================
-- 2026-12-23  "Clear test data" for the admin
-- Run once in Supabase → SQL Editor, AFTER migration 06. Safe to re-run.
--
-- Adds public.reset_test_data(), used by Admin → Clear test data
-- (app/api/admin/reset-test-data). It runs as ONE transaction: either
-- everything below is cleared, or nothing changes.
--
-- CLEARS                                   KEEPS
--   every booking (teacher + club)           every account and role
--   master lists, students, requisitions     club patron profiles
--   approvals, signatures on documents       saved signatures and stamps
--   kitchen orders, Director suspensions     resources (set back to available)
--   notifications, email log                 academic term dates
--   returns, inventory logs
--   teacher booking contacts
--   club suspensions
-- …and restarts booking numbers at SBMS-YYYY-000001.
--
-- Only the server (service role) can run it; the API checks that the caller
-- is an admin and typed the confirmation phrase.
-- =====================================================================

create or replace function public.reset_test_data(p_admin uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bookings int := 0;
  v_teacher_bookings int := 0;
  v_notifications int := 0;
  v_teachers int := 0;
  v_logs int := 0;
  v_emails int := 0;
  v_returns int := 0;
  v_club_suspensions int := 0;
  v_signatures int := 0;
  v_resources int := 0;
begin
  select count(*), count(*) filter (where booking_type = 'teacher')
    into v_bookings, v_teacher_bookings
    from public.bookings;

  -- inventory_logs.booking_id has no cascade, so it goes first
  delete from public.inventory_logs where true;   get diagnostics v_logs = row_count;
  delete from public.notifications where true;    get diagnostics v_notifications = row_count;
  delete from public.emails where true;           get diagnostics v_emails = row_count;
  delete from public.returns where true;          get diagnostics v_returns = row_count;

  -- cascades to master lists, students, requisitions, approvals (and their
  -- signatures), kitchen orders and booking suspensions
  delete from public.bookings where true;

  -- signatures not tied to an approval (the kitchen's)
  delete from public.signatures where true;       get diagnostics v_signatures = row_count;

  delete from public.teachers where true;         get diagnostics v_teachers = row_count;

  if to_regclass('public.club_suspensions') is not null then
    delete from public.club_suspensions where true;
    get diagnostics v_club_suspensions = row_count;
  end if;

  update public.resources
     set status = 'available', current_holder = null, issue_date = null, returned_date = null
   where status is distinct from 'available' or current_holder is not null;
  get diagnostics v_resources = row_count;

  alter sequence public.booking_number_seq restart with 1;

  insert into public.audit_logs (user_id, action, table_name, description)
  values (
    p_admin,
    'reset_test_data',
    'bookings',
    format('Cleared %s bookings (%s teacher), %s notifications, %s inventory logs', v_bookings, v_teacher_bookings, v_notifications, v_logs)
  );

  return jsonb_build_object(
    'bookings', v_bookings,
    'teacherBookings', v_teacher_bookings,
    'notifications', v_notifications,
    'inventoryLogs', v_logs,
    'emails', v_emails,
    'returns', v_returns,
    'teachers', v_teachers,
    'clubSuspensions', v_club_suspensions,
    'extraSignatures', v_signatures,
    'resourcesReset', v_resources
  );
end;
$$;

revoke all on function public.reset_test_data(uuid) from public, anon, authenticated;
grant execute on function public.reset_test_data(uuid) to service_role;
