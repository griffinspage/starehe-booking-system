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
