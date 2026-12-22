-- =====================================================================
-- 2026-12-23  Saved stamps
-- Run once in Supabase → SQL Editor, AFTER migration 05. Safe to re-run.
--
-- Approvers (and the Kitchen Department) can save their office stamp once
-- and apply it with one click when they sign. Like signatures, every signed
-- document keeps its OWN copy of the stamp (signatures.stamp_path), so
-- replacing or removing the saved stamp never changes signed documents.
-- Files live in the private "signatures" bucket.
-- =====================================================================

begin;

alter table public.users add column if not exists saved_stamp_path text;          -- server-written
alter table public.users add column if not exists saved_stamp_updated_at timestamptz;

alter table public.signatures add column if not exists stamp_path text;          -- stamp applied with this signature

-- (Users can only update full_name, club_name, avatar_url and phone themselves
-- — see migration 01 — so these columns stay server-written.)

commit;
