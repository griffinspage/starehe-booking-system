-- =====================================================================
-- 2026-12-19 (02)  Approver portal, saved signatures, custom master-list
--                  columns, requisition auto-fill
-- Run AFTER 2026-12-19_01_security_hardening.sql. Safe to re-run.
-- =====================================================================

begin;

-- Master list: which columns the patron kept / renamed / added.
-- Shape: [{ "key": "admission_number", "label": "Admission No.", "builtin": true }, ...]
-- NULL = the default column set.
alter table public.master_lists
  add column if not exists column_config jsonb;

-- Values for patron-added (custom) columns, keyed by column key.
alter table public.master_list_students
  add column if not exists extra jsonb not null default '{}'::jsonb;

-- When the patron submitted the requisition (shown to approvers as the
-- submission date). Backfilled from updated_at for existing submissions.
alter table public.requisitions
  add column if not exists submitted_at timestamptz;

update public.requisitions
set submitted_at = coalesce(updated_at, created_at)
where status = 'submitted' and submitted_at is null;

-- The master list "Time" field is now the Departure Time (the requisition
-- reads it from here). Carry existing values across.
update public.master_lists
set departure_time = function_time
where departure_time is null and function_time is not null;

-- Approver's saved signature (file in the private "signatures" bucket).
-- Written only by the server: NOT added to the users column grants, so a
-- user cannot point it at someone else's file.
alter table public.users
  add column if not exists saved_signature_path text,
  add column if not exists saved_signature_updated_at timestamptz;

commit;
