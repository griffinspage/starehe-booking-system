-- =====================================================================
-- STAREHE BOOKING MANAGEMENT SYSTEM — SUPABASE SCHEMA
--
-- Full schema for a FRESH Supabase project. Run top to bottom, once, in
-- Supabase → SQL Editor.
--
-- This file mirrors the live database as of 2026-12-19 (exported via the
-- SQL Editor) with the files in database/migrations/ (2026-12-19_01, _02)
-- applied. For an EXISTING database, run the migration files instead.
--
-- Access model:
--   * Browser / logged-in users use the public anon key → limited by RLS.
--   * Server routes use SUPABASE_SERVICE_ROLE_KEY → bypass RLS. All
--     approvals, PDFs, emails, admin actions and teacher bookings go
--     through these routes.
-- =====================================================================

create extension if not exists "uuid-ossp";

-- ---------------------------------------------------------------------
-- USERS — one row per auth account (patrons, senior masters, welfare
-- head, admin). Created automatically by the handle_new_user trigger.
-- ---------------------------------------------------------------------
create table public.users (
  id uuid primary key default uuid_generate_v4(),
  email text unique not null,
  full_name text not null,
  role text not null check (role in (
    'teacher', 'club_patron', 'sm1', 'sm2', 'sm3', 'sm4', 'welfare_head', 'director', 'kitchen', 'admin'
  )),
  club_name text,
  phone text,
  avatar_url text,
  saved_signature_path text,         -- approver saved signature (signatures bucket), server-written
  saved_signature_updated_at timestamptz,
  created_at timestamptz default now(),
  constraint fk_users_auth foreign key (id) references auth.users(id) on delete cascade
);

-- ---------------------------------------------------------------------
-- CLUB PATRONS — extra profile info for club_patron users
-- ---------------------------------------------------------------------
create table public.club_patrons (
  id uuid primary key references public.users(id) on delete cascade,
  club_name text not null,
  patron_name text,
  phone_number text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- TEACHERS — teachers book without an account; one row per booking form
-- ---------------------------------------------------------------------
create table public.teachers (
  id uuid primary key default uuid_generate_v4(),
  full_name text not null,
  department text not null,
  email text not null,
  phone_number text not null,
  created_at timestamptz default now()
);

-- ---------------------------------------------------------------------
-- RESOURCES — projectors, buses, computer labs.
-- The app reads/writes resource_type ('projector' | 'bus' | 'computer_lab')
-- and identifier. The other descriptive columns are optional.
-- ---------------------------------------------------------------------
create table public.resources (
  id uuid primary key default uuid_generate_v4(),
  resource_type text,
  identifier text,                 -- e.g. "Projector-04", "Bus KAA 123X", "Lab B"
  resource_name text,
  category text check (category in ('projector', 'bus', 'laboratory')),
  description text,
  manufacturer text,
  model text,
  serial_number text,
  purchase_date date,
  quantity integer default 1,
  status text default 'available'
    check (status in ('available', 'booked', 'in_use', 'maintenance', 'returned')),
  location text,
  condition text default 'good',
  current_holder text,
  issue_date date,
  returned_date date,
  created_at timestamptz default now()
);

-- ---------------------------------------------------------------------
-- INVENTORY — per-item stock records. Present in the live DB but not
-- currently used by the app (resources + inventory_logs are used instead).
-- ---------------------------------------------------------------------
create table public.inventory (
  id uuid primary key default uuid_generate_v4(),
  resource_id uuid not null references public.resources(id) on delete cascade,
  serial_number text,
  status text default 'available'
    check (status in ('available', 'issued', 'returned', 'maintenance')),
  condition text default 'Good'
    check (condition in ('Excellent', 'Good', 'Fair', 'Damaged')),
  location text,
  current_holder uuid references public.users(id),
  issue_date timestamptz,
  expected_return_date timestamptz,
  actual_return_date timestamptz,
  remarks text,
  created_at timestamptz default now()
);

-- ---------------------------------------------------------------------
-- BOOKINGS — teacher bookings and club functions
-- ---------------------------------------------------------------------
create sequence if not exists booking_number_seq start 1;

create table public.bookings (
  id uuid primary key default uuid_generate_v4(),
  booking_number text unique,      -- filled by trg_set_booking_number
  booking_type text check (booking_type in ('teacher', 'club_function')),

  -- teacher booking
  teacher_id uuid references public.teachers(id),

  -- club function
  club_patron_id uuid references public.users(id),
  function_name text,
  venue text,
  expected_students integer,
  special_requirements text,

  -- shared
  resource_id uuid references public.resources(id),
  resource_type text,
  quantity integer default 1,
  booking_date date,
  booking_time time,
  purpose text,
  duration text,
  status text default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'completed', 'cancelled')),
  return_status text default 'not_returned'
    check (return_status in ('not_returned', 'returned')),
  pdf_path text,                   -- path in the private "documents" bucket

  -- present in the live DB, not currently used by the app
  requester_id uuid references public.users(id),
  requester_type text check (requester_type in ('teacher', 'club_patron')),
  event_date date,
  start_time time,
  end_time time,

  created_at timestamptz default now()
);

-- ---------------------------------------------------------------------
-- MASTER LISTS — one per club function
-- ---------------------------------------------------------------------
create table public.master_lists (
  id uuid primary key default uuid_generate_v4(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  function_name text not null,
  club_name text not null,
  venue text,
  function_date date not null,
  function_time time,
  departure_time time,
  return_time time,
  teacher_in_charge text,
  purpose text,
  expected_students integer default 0,
  column_config jsonb,               -- student-list columns kept/renamed/added; NULL = defaults
  status text default 'draft'
    check (status in ('draft', 'submitted', 'locked', 'approved', 'rejected')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table public.master_list_students (
  id uuid primary key default uuid_generate_v4(),
  master_list_id uuid not null references public.master_lists(id) on delete cascade,
  row_number integer,
  admission_number text not null,
  student_name text not null,
  class text,
  stream text,
  phone_number text,
  parent_contact text,
  remarks text,
  attendance_status text default 'pending'
    check (attendance_status in ('pending', 'approved', 'rejected', 'expected', 'present', 'absent')),

  -- set by approvers via /api/master-list/students/flag
  flag_type text check (flag_type in ('academic', 'discipline')),
  flag_comment text,
  flagged_by uuid references public.users(id),
  flagged_by_role text,
  flagged_at timestamptz,

  extra jsonb not null default '{}'::jsonb,  -- values for patron-added columns

  created_at timestamptz default now()
);

-- ---------------------------------------------------------------------
-- REQUISITIONS — one per club function
-- ---------------------------------------------------------------------
create table public.requisitions (
  id uuid primary key default uuid_generate_v4(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  master_list_id uuid references public.master_lists(id) on delete cascade,
  needs_bus boolean default false,
  needs_food boolean default false,
  needs_water boolean default false,
  needs_projector boolean default false,
  needs_computer_lab boolean default false,
  needs_sound_system boolean default false,
  needs_microphone boolean default false,
  needs_other boolean default false,
  other_description text,
  requirements_description text,
  estimated_students integer,
  departure_time time,
  return_time time,
  special_notes text,
  status text default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'draft', 'submitted', 'locked')),
  submitted_at timestamptz,          -- when the patron submitted it for approval
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ---------------------------------------------------------------------
-- APPROVALS — 5 rows per club function: sm1 → sm2 → sm3 → sm4 → welfare_head
-- ---------------------------------------------------------------------
create table public.approvals (
  id uuid primary key default uuid_generate_v4(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  approver_role text not null
    check (approver_role in ('sm1', 'sm2', 'sm3', 'sm4', 'welfare_head')),
  approver_id uuid references public.users(id),
  sequence_order integer not null,   -- 1 = SM1 … 5 = Welfare Head
  decision text default 'pending' check (decision in ('pending', 'approved', 'rejected')),
  comment text,
  signature_id uuid,                 -- FK added below
  decided_at timestamptz,
  created_at timestamptz default now()
);

create table public.signatures (
  id uuid primary key default uuid_generate_v4(),
  approval_id uuid references public.approvals(id) on delete cascade,
  signer_id uuid references public.users(id),
  signer_role text not null,
  storage_path text not null,        -- path in the private "signatures" bucket
  signed_at timestamptz default now()
);

alter table public.approvals
  add constraint fk_approvals_signature
  foreign key (signature_id) references public.signatures(id);

-- ---------------------------------------------------------------------
-- NOTIFICATIONS
-- ---------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references public.users(id) on delete cascade,
  booking_id uuid references public.bookings(id) on delete cascade,
  type text default 'system' check (type in (
    'approval', 'booking', 'return', 'system',
    'booking_approved', 'booking_rejected', 'pending_approval',
    'upcoming_event', 'resource_returned', 'email_sent',
    'approval_processing_failed',
    'booking_suspended', 'booking_reinstated',
    'club_suspended', 'club_reinstated'
  )),
  title text,
  message text not null,
  is_read boolean default false,
  created_at timestamptz default now()
);

-- ---------------------------------------------------------------------
-- INVENTORY LOGS — audit trail of issue / return / maintenance
-- ---------------------------------------------------------------------
create table public.inventory_logs (
  id uuid primary key default uuid_generate_v4(),
  resource_id uuid not null references public.resources(id) on delete cascade,
  booking_id uuid references public.bookings(id),
  action text not null
    check (action in ('issued', 'returned', 'maintenance_flagged', 'maintenance_cleared')),
  actor_id uuid references public.users(id),
  notes text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- RETURNS
-- ---------------------------------------------------------------------
create table public.returns (
  id uuid primary key default uuid_generate_v4(),
  booking_id uuid references public.bookings(id) on delete cascade,
  resource_id uuid references public.resources(id) on delete cascade,
  returned_by uuid references public.users(id),
  condition text,
  comments text,
  created_at timestamptz default now()
);

-- ---------------------------------------------------------------------
-- EMAILS — log of approval emails
-- ---------------------------------------------------------------------
create table public.emails (
  id uuid primary key default uuid_generate_v4(),
  booking_id uuid references public.bookings(id) on delete cascade,
  recipient_email text not null,
  subject text not null,
  body text,
  attachment_url text,
  status text default 'pending' check (status in ('pending', 'sent', 'failed')),
  sent_at timestamptz,
  created_at timestamptz default now()
);

-- ---------------------------------------------------------------------
-- AUDIT LOGS — present in the live DB, not currently used by the app
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references public.users(id),
  action text not null,
  table_name text,
  record_id uuid,
  description text,
  created_at timestamptz default now()
);

-- =====================================================================
-- FUNCTIONS & TRIGGERS
-- =====================================================================

-- Booking number, format SBMS-2026-000123
create or replace function public.generate_booking_number()
returns text
language plpgsql
as $$
declare next_val int;
begin
  next_val := nextval('booking_number_seq');
  return 'SBMS-' || to_char(current_date, 'YYYY') || '-' || lpad(next_val::text, 6, '0');
end;
$$;

create or replace function public.set_booking_number()
returns trigger
language plpgsql
as $$
begin
  if new.booking_number is null then
    new.booking_number := public.generate_booking_number();
  end if;
  return new;
end;
$$;

create trigger trg_set_booking_number
  before insert on public.bookings
  for each row execute function public.set_booking_number();

create or replace function public.update_updated_at_column()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger update_master_lists_updated_at
  before update on public.master_lists
  for each row execute function public.update_updated_at_column();

create trigger update_requisitions_updated_at
  before update on public.requisitions
  for each row execute function public.update_updated_at_column();

-- New auth account → public.users row (+ club_patrons row if a club name
-- was given). Role is ALWAYS club_patron here; staff roles are set by an
-- admin through /api/admin/users.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  insert into public.users (id, full_name, email, role, club_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'club_name', 'User'),
    new.email,
    'club_patron',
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
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =====================================================================
-- ROW LEVEL SECURITY
-- =====================================================================

-- Helpers (SECURITY DEFINER so policies don't recurse into RLS)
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
    public.current_user_role() in ('admin','director','sm1','sm2','sm3','sm4','welfare_head'),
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

-- users
create policy users_select on public.users
  for select to authenticated
  using (id = auth.uid() or public.current_user_role() = 'admin');
create policy users_update_own on public.users
  for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.users from anon, authenticated;
grant update (full_name, club_name, avatar_url, phone) on public.users to authenticated;

-- club_patrons
create policy club_patrons_select on public.club_patrons
  for select to authenticated using (id = auth.uid() or public.is_staff());
create policy club_patrons_insert_own on public.club_patrons
  for insert to authenticated with check (id = auth.uid());
create policy club_patrons_update_own on public.club_patrons
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- resources
create policy resources_select on public.resources
  for select to authenticated using (true);

-- bookings (no UPDATE/DELETE for users — server-side only)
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

-- master lists, students, requisitions
create policy master_lists_select on public.master_lists
  for select to authenticated using (public.owns_booking(booking_id) or public.is_staff());
create policy master_lists_insert_own on public.master_lists
  for insert to authenticated with check (public.owns_booking(booking_id));
create policy master_lists_update_own on public.master_lists
  for update to authenticated
  using (public.owns_booking(booking_id)) with check (public.owns_booking(booking_id));

create policy mls_select on public.master_list_students
  for select to authenticated using (public.owns_master_list(master_list_id) or public.is_staff());
create policy mls_insert_own on public.master_list_students
  for insert to authenticated with check (public.owns_master_list(master_list_id));
create policy mls_update_own on public.master_list_students
  for update to authenticated
  using (public.owns_master_list(master_list_id)) with check (public.owns_master_list(master_list_id));
create policy mls_delete_own on public.master_list_students
  for delete to authenticated using (public.owns_master_list(master_list_id));

create policy requisitions_select on public.requisitions
  for select to authenticated using (public.owns_booking(booking_id) or public.is_staff());
create policy requisitions_insert_own on public.requisitions
  for insert to authenticated with check (public.owns_booking(booking_id));
create policy requisitions_update_own on public.requisitions
  for update to authenticated
  using (public.owns_booking(booking_id)) with check (public.owns_booking(booking_id));

-- approvals (read-only; decisions written server-side)
create policy approvals_select on public.approvals
  for select to authenticated using (public.owns_booking(booking_id) or public.is_staff());

-- notifications
create policy notifications_select_own on public.notifications
  for select to authenticated using (user_id = auth.uid());
create policy notifications_update_own on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- emails
create policy emails_select on public.emails
  for select to authenticated
  using (public.owns_booking(booking_id) or public.current_user_role() = 'admin');

-- signatures, teachers, returns, inventory, inventory_logs, audit_logs:
-- no policies → service-role only.

-- =====================================================================
-- STORAGE
-- =====================================================================
insert into storage.buckets (id, name, public) values
  ('avatars',    'avatars',    true),   -- profile pictures
  ('documents',  'documents',  false),  -- approved PDFs (student data) — signed URLs only
  ('signatures', 'signatures', false)   -- approver signatures — server only
on conflict (id) do update set public = excluded.public;

create policy "Authenticated users can view avatars" on storage.objects
  for select to authenticated using (bucket_id = 'avatars');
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

-- =====================================================================
-- Director portal (same as migrations/2026-12-19_03_director_portal.sql)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 2. Booking suspensions
-- ---------------------------------------------------------------------
create table if not exists public.booking_suspensions (
  id uuid primary key default uuid_generate_v4(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 1000),
  suspended_by uuid references public.users(id) on delete set null,
  suspended_at timestamptz not null default now(),
  lifted_at timestamptz,
  lifted_by uuid references public.users(id) on delete set null,
  lift_note text check (lift_note is null or char_length(lift_note) <= 1000)
);

create unique index if not exists booking_suspensions_one_active
  on public.booking_suspensions (booking_id) where lifted_at is null;
create index if not exists booking_suspensions_booking_idx
  on public.booking_suspensions (booking_id);

-- ---------------------------------------------------------------------
-- 3. Club suspensions (a club = its patron's account)
-- ---------------------------------------------------------------------
create table if not exists public.club_suspensions (
  id uuid primary key default uuid_generate_v4(),
  patron_id uuid not null references public.users(id) on delete cascade,
  note text not null check (char_length(btrim(note)) between 3 and 1000),
  suspended_by uuid references public.users(id) on delete set null,
  suspended_at timestamptz not null default now(),
  lifted_at timestamptz,
  lifted_by uuid references public.users(id) on delete set null,
  lift_note text check (lift_note is null or char_length(lift_note) <= 1000)
);

create unique index if not exists club_suspensions_one_active
  on public.club_suspensions (patron_id) where lifted_at is null;
create index if not exists club_suspensions_patron_idx
  on public.club_suspensions (patron_id);

-- ---------------------------------------------------------------------
-- 4. Academic terms
-- ---------------------------------------------------------------------
create table if not exists public.academic_terms (
  id uuid primary key default uuid_generate_v4(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  start_date date not null,
  end_date date not null,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint academic_terms_dates check (end_date >= start_date)
);
create index if not exists academic_terms_start_idx on public.academic_terms (start_date);

-- ---------------------------------------------------------------------
-- RLS: read-only from the browser; all writes go through server routes
-- (service-role key) after the Director's role has been checked.
-- ---------------------------------------------------------------------
alter table public.booking_suspensions enable row level security;
alter table public.club_suspensions    enable row level security;
alter table public.academic_terms      enable row level security;

drop policy if exists booking_suspensions_select on public.booking_suspensions;
create policy booking_suspensions_select on public.booking_suspensions
  for select to authenticated
  using (public.owns_booking(booking_id) or public.is_staff());

drop policy if exists club_suspensions_select on public.club_suspensions;
create policy club_suspensions_select on public.club_suspensions
  for select to authenticated
  using (patron_id = auth.uid() or public.is_staff());

drop policy if exists academic_terms_select on public.academic_terms;
create policy academic_terms_select on public.academic_terms
  for select to authenticated
  using (public.is_staff());

-- ---------------------------------------------------------------------
-- 5. Safeguards
-- ---------------------------------------------------------------------
create or replace function public.club_is_suspended(p_patron_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.club_suspensions
    where patron_id = p_patron_id and lifted_at is null
  )
$$;

create or replace function public.booking_is_suspended(p_booking_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.booking_suspensions
    where booking_id = p_booking_id and lifted_at is null
  )
$$;

-- A suspended club cannot create a club-function booking.
create or replace function public.guard_booking_club_suspended()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.booking_type = 'club_function'
     and new.club_patron_id is not null
     and public.club_is_suspended(new.club_patron_id) then
    raise exception 'CLUB_SUSPENDED: this club has been suspended by the Director and cannot make bookings'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_bookings_club_suspended on public.bookings;
create trigger trg_bookings_club_suspended
  before insert on public.bookings
  for each row execute function public.guard_booking_club_suspended();

-- A suspended club cannot submit a requisition (i.e. send a booking into
-- the approval chain). Saving drafts is still allowed.
create or replace function public.guard_requisition_club_suspended()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_patron uuid;
begin
  if new.status = 'submitted'
     and (tg_op = 'INSERT' or old.status is distinct from 'submitted') then
    select club_patron_id into v_patron from public.bookings where id = new.booking_id;
    if v_patron is not null and public.club_is_suspended(v_patron) then
      raise exception 'CLUB_SUSPENDED: this club has been suspended by the Director and cannot submit requisitions'
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_requisitions_club_suspended on public.requisitions;
create trigger trg_requisitions_club_suspended
  before insert or update on public.requisitions
  for each row execute function public.guard_requisition_club_suspended();

-- No approval decision may be recorded while a booking is suspended.
create or replace function public.guard_approval_booking_suspended()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.decision is distinct from old.decision
     and new.decision in ('approved', 'rejected')
     and public.booking_is_suspended(new.booking_id) then
    raise exception 'BOOKING_SUSPENDED: this booking has been suspended by the Director'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_approvals_booking_suspended on public.approvals;
create trigger trg_approvals_booking_suspended
  before update on public.approvals
  for each row execute function public.guard_approval_booking_suspended();

-- =====================================================================
-- Performance indexes (same as migrations/2026-12-19_04_performance_indexes.sql)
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

-- =====================================================================
-- SIGNED DOCUMENTS + KITCHEN DEPARTMENT (migration 2026-12-23_05)
-- =====================================================================

-- bookings: where the signed documents stand (lib/documents.js)
alter table public.bookings add column if not exists documents_status text;
alter table public.bookings add column if not exists documents_error text;
alter table public.bookings add column if not exists documents_updated_at timestamptz;
alter table public.bookings add column if not exists kitchen_pdf_path text;   -- requisition signed by the kitchen
alter table public.bookings drop constraint if exists bookings_documents_status_check;
alter table public.bookings add constraint bookings_documents_status_check
  check (documents_status is null or documents_status in ('processing', 'ready', 'email_failed', 'failed'));

-- the Head of Student Welfare signs the requisition separately from the master list
alter table public.requisitions
  add column if not exists welfare_signature_id uuid references public.signatures(id) on delete set null;

-- one per approved booking: requisition + function details sent to the kitchen
create table if not exists public.kitchen_orders (
  id uuid primary key default uuid_generate_v4(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'cleared')),
  sent_at timestamptz not null default now(),
  cleared_at timestamptz,
  cleared_by uuid references public.users(id) on delete set null,
  signature_id uuid references public.signatures(id) on delete set null,
  kitchen_note text check (kitchen_note is null or char_length(kitchen_note) <= 1000),
  pdf_status text check (pdf_status is null or pdf_status in ('processing', 'ready', 'email_failed', 'failed')),
  pdf_error text
);
create index if not exists kitchen_orders_status_idx on public.kitchen_orders (status, sent_at desc);
alter table public.kitchen_orders enable row level security;   -- server (service role) only

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'approval', 'booking', 'return', 'system',
  'booking_approved', 'booking_rejected', 'pending_approval',
  'upcoming_event', 'resource_returned', 'email_sent',
  'approval_processing_failed',
  'booking_suspended', 'booking_reinstated',
  'club_suspended', 'club_reinstated',
  'kitchen_order', 'kitchen_cleared'
));

-- =====================================================================
-- SAVED STAMPS (migration 2026-12-23_06)
-- =====================================================================
alter table public.users add column if not exists saved_stamp_path text;          -- server-written
alter table public.users add column if not exists saved_stamp_updated_at timestamptz;
alter table public.signatures add column if not exists stamp_path text;          -- stamp copy applied with this signature

-- =====================================================================
-- CLEAR TEST DATA (migration 2026-12-23_07) — see that file for details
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

-- =====================================================================
-- Migration 09 — Head of Student Welfare's note on the requisition
-- Safe to run more than once. Changes no existing data.
--
-- When the Head of Student Welfare signs, they can leave a short note for
-- the club patron on the requisition form (for example "The bus drivers
-- have been told to be on standby from 8:00 am"). It is printed on the
-- requisition the patron receives from the Kitchen Department, and shown
-- to the kitchen.
-- =====================================================================

alter table public.requisitions
  add column if not exists welfare_note text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'requisitions_welfare_note_length'
  ) then
    alter table public.requisitions
      add constraint requisitions_welfare_note_length check (welfare_note is null or char_length(welfare_note) <= 500);
  end if;
end
$$;

-- Only the server may set Welfare's note and signature. Patrons can update
-- their own requisition (RLS), so for browser users (anon/authenticated)
-- these two columns are kept as they were. The server (service role) and
-- the SQL editor are unaffected.
create or replace function public.protect_requisition_server_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.welfare_note := null;
      new.welfare_signature_id := null;
    else
      new.welfare_note := old.welfare_note;
      new.welfare_signature_id := old.welfare_signature_id;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists requisitions_protect_server_fields on public.requisitions;
create trigger requisitions_protect_server_fields
  before insert or update on public.requisitions
  for each row execute function public.protect_requisition_server_fields();


-- =====================================================================
-- Migration 10 — Master list form templates
-- Safe to run more than once. Changes no existing data.
--
-- Patrons choose how their master list looks when printed: the Starehe
-- movement form (school header with the crest), the Kenya Music Festival
-- participants' form, the simple list, or a template they added from a
-- picture of a paper form.
--
--   master_lists.template_key   which template the list uses
--   master_lists.template       copy of the template's layout at the time
--                               (later edits never change a submitted list)
--   master_lists.template_data  what the patron typed into the template's
--                               own fields and tables
--   master_list_templates       templates patrons added from a picture
--   storage bucket "templates"  the cleaned header pictures (private)
-- =====================================================================

alter table public.master_lists add column if not exists template_key text;
alter table public.master_lists add column if not exists template jsonb;
alter table public.master_lists add column if not exists template_data jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'master_lists_template_key_length') then
    alter table public.master_lists
      add constraint master_lists_template_key_length check (template_key is null or char_length(template_key) <= 64);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'master_lists_template_data_size') then
    alter table public.master_lists
      add constraint master_lists_template_data_size check (template_data is null or pg_column_size(template_data) <= 65536);
  end if;
end
$$;

-- Only the server picks the template layout (it checks the patron may use
-- it). Browser users (anon/authenticated) keep the stored values.
create or replace function public.protect_master_list_template()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.template_key := null;
      new.template := null;
    else
      new.template_key := old.template_key;
      new.template := old.template;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists master_lists_protect_template on public.master_lists;
create trigger master_lists_protect_template
  before insert or update on public.master_lists
  for each row execute function public.protect_master_list_template();

-- Templates added by patrons. Written only by the server (service role);
-- a patron can read their own, staff can read all.
create table if not exists public.master_list_templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  layout jsonb not null check (pg_column_size(layout) <= 65536),
  image_path text,                      -- path in the private "templates" bucket
  created_at timestamptz not null default now(),
  deleted_at timestamptz                -- hidden from the picker; kept for lists that used it
);

create index if not exists master_list_templates_owner_idx
  on public.master_list_templates (owner_id, created_at desc)
  where deleted_at is null;

alter table public.master_list_templates enable row level security;

drop policy if exists master_list_templates_select on public.master_list_templates;
create policy master_list_templates_select on public.master_list_templates
  for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_staff()));

-- Private bucket for the cleaned header pictures (server access only).
insert into storage.buckets (id, name, public)
values ('templates', 'templates', false)
on conflict (id) do update set public = false;


-- =====================================================================
-- Migration 11 — Optional Principal approval
-- Safe to run more than once. Changes no existing data.
--
-- When booking a function the patron chooses whether it also needs the
-- Principal's approval. If so, the master list reaches the Principal at
-- the same time as the Head of Student Welfare (after SM1–SM4 have all
-- signed). The requisition still goes to the Kitchen Department as soon as
-- Welfare signs; the signed master list reaches the patron only once both
-- Welfare and the Principal have signed.
--
--   users.role               new role 'principal'
--   approvals.approver_role  new stage 'principal' (only on bookings that ask for it)
--   bookings.needs_principal the patron's choice when booking
--   is_staff()               the Principal can read bookings like other approvers
-- =====================================================================

alter table public.users drop constraint if exists users_role_check;
alter table public.users add constraint users_role_check check (role in (
  'teacher', 'club_patron', 'sm1', 'sm2', 'sm3', 'sm4', 'welfare_head', 'principal', 'director', 'kitchen', 'admin'
));

alter table public.approvals drop constraint if exists approvals_approver_role_check;
alter table public.approvals add constraint approvals_approver_role_check check (
  approver_role in ('sm1', 'sm2', 'sm3', 'sm4', 'welfare_head', 'principal')
);

alter table public.bookings add column if not exists needs_principal boolean not null default false;

create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    public.current_user_role() in ('admin','director','sm1','sm2','sm3','sm4','welfare_head','principal'),
    false
  )
$$;


-- =====================================================================
-- Migration 12 — Return date on club function bookings
-- Safe to run more than once. Changes no existing data.
--
-- When booking, the patron gives the day the students come back. The
-- master list forms use it for "TO" and "NO. OF DAYS" (a function that
-- returns the same day lasts 1 day). Older bookings keep no return date
-- and count as one-day functions.
-- =====================================================================

alter table public.bookings add column if not exists return_date date;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'bookings_return_date_after_start') then
    alter table public.bookings
      add constraint bookings_return_date_after_start
      check (return_date is null or booking_date is null or return_date >= booking_date);
  end if;
end
$$;


-- =====================================================================
-- Migration 13 — Optional Director approval
-- Safe to run more than once. Changes no existing data.
--
-- When booking a function the patron chooses whether it also needs the
-- Director's approval. If so, once every other approver has signed (the
-- four Senior Masters, the Head of Student Welfare and, when asked for,
-- the Principal) the master list AND the requisition go to the Director.
-- Only after the Director signs both does the master list go to the patron
-- and the requisition to the Kitchen Department. Without it, nothing
-- changes.
--
--   approvals.approver_role        new stage 'director' (only on bookings that ask for it)
--   bookings.needs_director        the patron's choice when booking
--   requisitions.director_signature_id   the Director's signature on the requisition
-- =====================================================================

alter table public.approvals drop constraint if exists approvals_approver_role_check;
alter table public.approvals add constraint approvals_approver_role_check check (
  approver_role in ('sm1', 'sm2', 'sm3', 'sm4', 'welfare_head', 'principal', 'director')
);

alter table public.bookings add column if not exists needs_director boolean not null default false;

alter table public.requisitions
  add column if not exists director_signature_id uuid references public.signatures(id) on delete set null;

-- Only the server may set the signatures on a requisition (and Welfare's
-- note). Browser users (anon/authenticated) keep the stored values.
create or replace function public.protect_requisition_server_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.welfare_note := null;
      new.welfare_signature_id := null;
      new.director_signature_id := null;
    else
      new.welfare_note := old.welfare_note;
      new.welfare_signature_id := old.welfare_signature_id;
      new.director_signature_id := old.director_signature_id;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists requisitions_protect_server_fields on public.requisitions;
create trigger requisitions_protect_server_fields
  before insert or update on public.requisitions
  for each row execute function public.protect_requisition_server_fields();
