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
