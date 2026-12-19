-- =====================================================================
-- 2026-12-19  Security hardening
-- Run once in Supabase → SQL Editor. Safe to re-run.
--
-- What it does:
--   1. Replaces every "Allow all" policy with per-role policies
--   2. Enables RLS on teachers and inventory_logs
--   3. Stops users from changing their own role (column-level grants)
--   4. Signup can no longer choose a role — everyone starts as club_patron
--   5. Makes the `documents` bucket private and removes open signature access
--   6. Allows the 'approval_processing_failed' notification type
--
-- Server routes that use the service-role key (SUPABASE_SERVICE_ROLE_KEY)
-- bypass RLS, so approvals, PDFs, emails, admin pages and teacher bookings
-- keep working. These policies only govern what a browser / logged-in user
-- can do with the public anon key.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Helper functions (SECURITY DEFINER so policies don't recurse into RLS)
-- ---------------------------------------------------------------------
create or replace function public.current_user_role()
returns text
language sql stable security definer set search_path = public
as $$
  select role from public.users where id = auth.uid()
$$;

create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    public.current_user_role() in ('admin','sm1','sm2','sm3','sm4','welfare_head'),
    false
  )
$$;

create or replace function public.owns_booking(p_booking_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.bookings
    where id = p_booking_id and club_patron_id = auth.uid()
  )
$$;

create or replace function public.owns_master_list(p_master_list_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.master_lists ml
    join public.bookings b on b.id = ml.booking_id
    where ml.id = p_master_list_id and b.club_patron_id = auth.uid()
  )
$$;

-- ---------------------------------------------------------------------
-- Drop every existing policy on public tables (including "Allow all")
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- RLS on for every table. Tables with no policy below are reachable
-- only through the service-role key (server routes).
-- ---------------------------------------------------------------------
alter table public.users                enable row level security;
alter table public.club_patrons         enable row level security;
alter table public.teachers             enable row level security;
alter table public.resources            enable row level security;
alter table public.inventory            enable row level security;
alter table public.bookings             enable row level security;
alter table public.master_lists         enable row level security;
alter table public.master_list_students enable row level security;
alter table public.requisitions         enable row level security;
alter table public.approvals            enable row level security;
alter table public.signatures           enable row level security;
alter table public.notifications        enable row level security;
alter table public.inventory_logs       enable row level security;
alter table public.returns              enable row level security;
alter table public.emails               enable row level security;
alter table public.audit_logs           enable row level security;

-- ---------------------------------------------------------------------
-- users: read own row (admins read all); update only harmless columns
-- ---------------------------------------------------------------------
create policy users_select on public.users
  for select to authenticated
  using (id = auth.uid() or public.current_user_role() = 'admin');

create policy users_update_own on public.users
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- Users may not change role, email or id — only these columns.
revoke update on public.users from anon, authenticated;
grant update (full_name, club_name, avatar_url, phone) on public.users to authenticated;

-- ---------------------------------------------------------------------
-- club_patrons
-- ---------------------------------------------------------------------
create policy club_patrons_select on public.club_patrons
  for select to authenticated
  using (id = auth.uid() or public.is_staff());

create policy club_patrons_insert_own on public.club_patrons
  for insert to authenticated
  with check (id = auth.uid());

create policy club_patrons_update_own on public.club_patrons
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- ---------------------------------------------------------------------
-- resources: any logged-in user can see availability
-- ---------------------------------------------------------------------
create policy resources_select on public.resources
  for select to authenticated
  using (true);

-- ---------------------------------------------------------------------
-- bookings: patrons see/create their own; staff see all.
-- No UPDATE/DELETE — status changes happen server-side only.
-- ---------------------------------------------------------------------
create policy bookings_select on public.bookings
  for select to authenticated
  using (club_patron_id = auth.uid() or public.is_staff());

create policy bookings_insert_own on public.bookings
  for insert to authenticated
  with check (
    club_patron_id = auth.uid()
    and booking_type = 'club_function'
    and status = 'pending'
    and pdf_path is null
    and teacher_id is null
  );

-- ---------------------------------------------------------------------
-- master_lists / master_list_students / requisitions
-- ---------------------------------------------------------------------
create policy master_lists_select on public.master_lists
  for select to authenticated
  using (public.owns_booking(booking_id) or public.is_staff());

create policy master_lists_insert_own on public.master_lists
  for insert to authenticated
  with check (public.owns_booking(booking_id));

create policy master_lists_update_own on public.master_lists
  for update to authenticated
  using (public.owns_booking(booking_id))
  with check (public.owns_booking(booking_id));

create policy mls_select on public.master_list_students
  for select to authenticated
  using (public.owns_master_list(master_list_id) or public.is_staff());

create policy mls_insert_own on public.master_list_students
  for insert to authenticated
  with check (public.owns_master_list(master_list_id));

create policy mls_update_own on public.master_list_students
  for update to authenticated
  using (public.owns_master_list(master_list_id))
  with check (public.owns_master_list(master_list_id));

create policy mls_delete_own on public.master_list_students
  for delete to authenticated
  using (public.owns_master_list(master_list_id));

create policy requisitions_select on public.requisitions
  for select to authenticated
  using (public.owns_booking(booking_id) or public.is_staff());

create policy requisitions_insert_own on public.requisitions
  for insert to authenticated
  with check (public.owns_booking(booking_id));

create policy requisitions_update_own on public.requisitions
  for update to authenticated
  using (public.owns_booking(booking_id))
  with check (public.owns_booking(booking_id));

-- ---------------------------------------------------------------------
-- approvals: read-only for patrons (own) and staff (all).
-- Decisions are written by /api/approvals/decide with the service key.
-- ---------------------------------------------------------------------
create policy approvals_select on public.approvals
  for select to authenticated
  using (public.owns_booking(booking_id) or public.is_staff());

-- ---------------------------------------------------------------------
-- notifications: own only; may mark as read
-- ---------------------------------------------------------------------
create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- emails: patron sees emails about own bookings; admin sees all
-- ---------------------------------------------------------------------
create policy emails_select on public.emails
  for select to authenticated
  using (public.owns_booking(booking_id) or public.current_user_role() = 'admin');

-- signatures, teachers, returns, inventory, inventory_logs, audit_logs:
-- intentionally NO policies → service-role only.

-- ---------------------------------------------------------------------
-- Signup can no longer pick its own role
-- (admin-created staff get their role set by /api/admin/users afterwards)
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  insert into public.users (id, full_name, email, role, club_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'club_name', 'User'),
    new.email,
    'club_patron',   -- never trust a role sent from the browser
    new.raw_user_meta_data->>'club_name'
  );

  if new.raw_user_meta_data->>'club_name' is not null then
    insert into public.club_patrons (id, club_name, patron_name)
    values (
      new.id,
      new.raw_user_meta_data->>'club_name',
      coalesce(new.raw_user_meta_data->>'full_name', '')
    );
  end if;

  return new;
end;
$function$;

-- ---------------------------------------------------------------------
-- Notification types: allow the background-failure notice
-- ---------------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (
  type in (
    'approval', 'booking', 'return', 'system',
    'booking_approved', 'booking_rejected', 'pending_approval',
    'upcoming_event', 'resource_returned', 'email_sent',
    'approval_processing_failed'
  )
);

-- ---------------------------------------------------------------------
-- Storage
-- ---------------------------------------------------------------------
-- Approved PDFs contain student data: private, served via signed URLs only.
update storage.buckets set public = false where id = 'documents';

-- Signatures are uploaded/read by the server with the service key only.
drop policy if exists "Authenticated users can upload signatures" on storage.objects;
drop policy if exists "Authenticated users can view signatures"   on storage.objects;

-- Avatars: anyone logged in may view; users may only write inside their own
-- folder (the profile page uploads to "<user id>/avatar.<ext>").
drop policy if exists "Authenticated users can upload avatars" on storage.objects;
drop policy if exists "Authenticated users can update avatars" on storage.objects;
drop policy if exists "Authenticated users can delete avatars" on storage.objects;
drop policy if exists "Users can upload own avatar" on storage.objects;
drop policy if exists "Users can update own avatar" on storage.objects;
drop policy if exists "Users can delete own avatar" on storage.objects;

create policy "Users can upload own avatar" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users can update own avatar" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users can delete own avatar" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

commit;

-- ---------------------------------------------------------------------
-- Check: should list the new policies and no "Allow all" rows
-- ---------------------------------------------------------------------
select schemaname, tablename, policyname, cmd
from pg_policies
where schemaname in ('public', 'storage')
order by schemaname, tablename, policyname;
