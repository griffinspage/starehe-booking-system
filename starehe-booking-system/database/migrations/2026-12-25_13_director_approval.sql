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
