-- =====================================================================
-- 2026-12-19  Director portal
-- Run once in Supabase → SQL Editor, AFTER migrations 01 and 02.
-- Safe to re-run.
--
-- What it does:
--   1. Adds the 'director' role (sees everything, decides nothing in the chain)
--   2. booking_suspensions — the Director can suspend / lift a booking
--   3. club_suspensions    — the Director can suspend / reinstate a club
--   4. academic_terms      — term start/end dates, saved once, editable
--   5. Database-level safeguards (they hold even if the app is bypassed):
--        • a suspended club cannot create bookings or submit a requisition
--        • no approval decision can be recorded on a suspended booking
--   6. New notification types for suspensions / reinstatements
--
-- Both suspension tables keep history: a row is "active" while lifted_at
-- is NULL, and at most one active row may exist per booking / club.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Director role
-- ---------------------------------------------------------------------
alter table public.users drop constraint if exists users_role_check;
alter table public.users add constraint users_role_check check (role in (
  'teacher', 'club_patron', 'sm1', 'sm2', 'sm3', 'sm4', 'welfare_head', 'director', 'admin'
));

-- The Director may read bookings, master lists, requisitions, approvals …
-- through the same RLS policies as the other staff roles.
create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    public.current_user_role() in ('admin','director','sm1','sm2','sm3','sm4','welfare_head'),
    false
  )
$$;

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

-- ---------------------------------------------------------------------
-- 6. Notification types
-- ---------------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (
  type in (
    'approval', 'booking', 'return', 'system',
    'booking_approved', 'booking_rejected', 'pending_approval',
    'upcoming_event', 'resource_returned', 'email_sent',
    'approval_processing_failed',
    'booking_suspended', 'booking_reinstated',
    'club_suspended', 'club_reinstated'
  )
);

commit;

-- Check
select
  (select count(*) from information_schema.tables
    where table_schema = 'public'
      and table_name in ('booking_suspensions', 'club_suspensions', 'academic_terms')) as new_tables,   -- expect 3
  (select count(*) from pg_trigger
    where tgname in ('trg_bookings_club_suspended', 'trg_requisitions_club_suspended',
                     'trg_approvals_booking_suspended')) as new_triggers;                            -- expect 3
