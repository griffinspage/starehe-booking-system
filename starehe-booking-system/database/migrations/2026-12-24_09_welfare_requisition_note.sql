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
