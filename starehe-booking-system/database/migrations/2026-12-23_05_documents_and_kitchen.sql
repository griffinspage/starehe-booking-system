-- =====================================================================
-- 2026-12-23  Signed documents in the background + Kitchen Department
-- Run once in Supabase → SQL Editor, AFTER migrations 01–04.
-- Safe to re-run.
--
-- What it does:
--   1. Adds the 'kitchen' role (Kitchen Department accounts, created by admin)
--   2. Tracks the signed documents for each booking:
--        bookings.documents_status  processing | ready | email_failed | failed
--        bookings.documents_error   what went wrong, in plain words
--        bookings.kitchen_pdf_path  requisition signed by the kitchen
--   3. requisitions.welfare_signature_id — the Head of Student Welfare signs
--      the requisition form separately from the master list
--   4. kitchen_orders — one per approved booking: the requisition and the
--      function details sent to the kitchen, and the kitchen's sign-off
--   5. New notification types
--
-- The kitchen never reads master lists or student rows: its pages use
-- server routes that return only the function details it needs.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Kitchen role
-- ---------------------------------------------------------------------
alter table public.users drop constraint if exists users_role_check;
alter table public.users add constraint users_role_check check (role in (
  'teacher', 'club_patron', 'sm1', 'sm2', 'sm3', 'sm4', 'welfare_head', 'director', 'kitchen', 'admin'
));

-- ---------------------------------------------------------------------
-- 2. Document status on bookings
-- ---------------------------------------------------------------------
alter table public.bookings add column if not exists documents_status text;
alter table public.bookings add column if not exists documents_error text;
alter table public.bookings add column if not exists documents_updated_at timestamptz;
alter table public.bookings add column if not exists kitchen_pdf_path text;

alter table public.bookings drop constraint if exists bookings_documents_status_check;
alter table public.bookings add constraint bookings_documents_status_check
  check (documents_status is null or documents_status in ('processing', 'ready', 'email_failed', 'failed'));

-- ---------------------------------------------------------------------
-- 3. Welfare signature on the requisition form
-- ---------------------------------------------------------------------
alter table public.requisitions
  add column if not exists welfare_signature_id uuid references public.signatures(id) on delete set null;

-- ---------------------------------------------------------------------
-- 4. Kitchen orders
-- ---------------------------------------------------------------------
create table if not exists public.kitchen_orders (
  id uuid primary key default uuid_generate_v4(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'cleared')),
  sent_at timestamptz not null default now(),
  cleared_at timestamptz,
  cleared_by uuid references public.users(id) on delete set null,
  signature_id uuid references public.signatures(id) on delete set null,
  kitchen_note text check (kitchen_note is null or char_length(kitchen_note) <= 1000),
  -- the kitchen-signed requisition sent back to the patron
  pdf_status text check (pdf_status is null or pdf_status in ('processing', 'ready', 'email_failed', 'failed')),
  pdf_error text
);

create index if not exists kitchen_orders_status_idx on public.kitchen_orders (status, sent_at desc);

-- Only the server (service role) reads or writes kitchen orders.
alter table public.kitchen_orders enable row level security;

-- ---------------------------------------------------------------------
-- 5. Notification types
-- ---------------------------------------------------------------------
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

commit;
