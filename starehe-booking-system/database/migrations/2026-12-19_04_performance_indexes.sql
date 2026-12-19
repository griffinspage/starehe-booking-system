-- =====================================================================
-- 2026-12-19  Performance indexes
-- Run once in Supabase → SQL Editor (after 01–03). Safe to re-run.
--
-- The live database had only primary keys, so every lookup by booking,
-- patron, role or user scanned the whole table — and the Row Level Security
-- checks run some of these lookups for every row a page reads. These
-- indexes match the queries the app actually makes. They change no data.
-- =====================================================================

-- bookings
create index if not exists bookings_club_patron_idx   on public.bookings (club_patron_id);
create index if not exists bookings_created_at_idx    on public.bookings (created_at desc);
create index if not exists bookings_type_date_idx     on public.bookings (booking_type, booking_date);
create index if not exists bookings_status_idx        on public.bookings (status);

-- approval chain (queue, dashboard, review, history)
create index if not exists approvals_booking_idx      on public.approvals (booking_id, sequence_order);
create index if not exists approvals_role_decision_idx on public.approvals (approver_role, decision);
create index if not exists approvals_decided_at_idx   on public.approvals (approver_role, decided_at desc) where decided_at is not null;

-- master lists / students / requisitions
create index if not exists master_lists_booking_idx        on public.master_lists (booking_id);
create index if not exists master_list_students_list_idx   on public.master_list_students (master_list_id, row_number);
create index if not exists requisitions_booking_idx        on public.requisitions (booking_id);

-- people
create index if not exists users_role_idx                  on public.users (role);
create index if not exists notifications_user_unread_idx   on public.notifications (user_id, is_read, created_at desc);

-- the rest of the foreign keys the app follows
create index if not exists signatures_approval_idx         on public.signatures (approval_id);
create index if not exists emails_booking_idx              on public.emails (booking_id);
create index if not exists inventory_logs_booking_idx      on public.inventory_logs (booking_id);
create index if not exists inventory_logs_resource_idx     on public.inventory_logs (resource_id, created_at desc);
create index if not exists returns_booking_idx             on public.returns (booking_id);
create index if not exists inventory_resource_idx          on public.inventory (resource_id);
create index if not exists resources_type_status_idx       on public.resources (resource_type, status);

-- refresh the planner's statistics so it starts using them straight away
analyze public.bookings, public.approvals, public.master_lists, public.master_list_students,
        public.requisitions, public.users, public.notifications;

-- Check: should list the new indexes
select tablename, indexname from pg_indexes
where schemaname = 'public' and indexname like any (array['%\_idx'])
order by tablename, indexname;
