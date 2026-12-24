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
