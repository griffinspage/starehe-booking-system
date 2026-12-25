# Starehe Booking Management System

A Next.js 14 (App Router, JavaScript) + Supabase app that digitizes booking of
projectors, school buses and computer laboratories, and runs the club-function
approval workflow for the Student Welfare Office.

## Users and roles

| Role | Access | What they do |
|---|---|---|
| Teacher | No account | Quick-book a projector or computer lab (`/teacher-booking`) |
| `club_patron` | Self sign-up | Book club functions, fill Master List + Requisition, track status, download the approved PDF |
| `sm1`–`sm4`, `welfare_head` | Created by admin | Review, flag students, sign and approve/reject |
| `principal` | Created by admin | Signs the master list only on functions where the patron asked for the Principal's approval (same level as Welfare); portal `/approvals/principal` |
| `director` | Created by admin | Oversees every booking, signs last on functions where the patron asked for the Director's approval (`/director/approvals`), suspends/lifts bookings, suspends/reinstates clubs, booking reports by week/month/term/year |
| `kitchen` | Created by admin | Kitchen Department: receives each approved requisition with the function details it needs (no student list), prepares, then clears and signs it |
| `admin` | Created by admin | Users & roles, clubs, resources, returns/maintenance, inventory logs, reports |

## Workflows

**Teacher booking** — form → `api/bookings/teacher` picks the first available
resource of that type, creates an auto-approved booking, marks the resource
`booked`, and logs `issued` in `inventory_logs`.

**Club function**
1. *Book Resource* — enforces the three-day rule (client and server). Creates
   the booking (`pending`, auto-numbered `SBMS-YYYY-NNNNNN`), a draft Master
   List, and five approval rows: SM1, SM2, SM3, SM4 and the Welfare Head.
2. *Master List* — header (incl. Departure Time) and a Handsontable grid of
   attending students. Patrons can rename, add, reorder and delete columns
   (Admission No. and Student Name are required); the layout is stored in
   `master_lists.column_config`, custom values in `master_list_students.extra`.
   **Form templates** decide how the list prints: the *Starehe movement form*
   (crest + school header, club/venue/event/dates, name · file no. · house ·
   class · signature — the default for new lists), the *Kenya Music Festival
   form* (region and school details, participants with boys/girls totals,
   teachers in charge, classes, buses, certification), the *Simple list*
   (older lists keep it), or a patron's own template. **Add a template**
   takes a photo of a paper form: the patron marks the header, it is cleaned
   on their device (`lib/cleanDocumentImage.js`: straightened, shadows and
   paper tint removed, colours kept) and only that header picture is uploaded
   (private `templates` bucket); fields and columns are then confirmed with
   a live preview. With `ANTHROPIC_API_KEY` set, "Read the form for me" fills
   them in from the photo (filled-in student details are ignored; the photo
   is not stored). Templates are defined in `utils/masterListTemplates.js`;
   each list keeps a copy of its layout (`master_lists.template`, server-
   written) plus what was typed into it (`template_data`), and
   `pdf/MasterListPage.js` prints it with the approval signatures.
3. *Requisition* — resource checkboxes, requirements, return time, notes.
   Number of students and departure time are filled in from the master list
   (server-side). Submitting enters the approval chain and notifies all four
   Senior Masters at once.
4. *Approvals* — **SM1–SM4 sign in any order, at the same time**; the Head of
   Student Welfare can sign only after all four have. The rule lives in one
   place, `APPROVAL_MODE` in `utils/approvalStages.js` (`'parallel'`, or
   `'sequential'` for the old SM1 → SM2 → SM3 → SM4 → Welfare queue); the
   queue, the server checks, notifications and every progress display follow
   it. After each signature the patron and the approvers still to sign are
   notified who signed; the patron dashboard updates itself every 15 s while
   a request is in approval (`components/nav/LiveRefresh.js`).
   **Principal (optional).** When booking, the patron answers "Does this
   function need the Principal's approval?" (`bookings.needs_principal`).
   If yes, a sixth approval row is created and the Principal receives the
   master list at the same time as the Head of Student Welfare (after all
   four Senior Masters), signing in either order with Welfare. When Welfare
   signs, the requisition goes to the Kitchen Department straight away; the
   signed master list goes to the patron only once **both** Welfare and the
   Principal have signed (whichever signs last completes it — a conditional
   update makes sure only one completes it). The Principal's stage is
   sign-only (no rejection), and Welfare and the Principal follow no order
   between them. A kitchen-signed requisition reaches the patron even while
   the Principal is still to sign.
   **Director (optional).** The patron also answers "Does this function need
   the Director's approval?" (`bookings.needs_director`). If yes, a Director
   approval row is added; the Director signs after every other approver on
   the booking (SM1–SM4, Welfare and, if asked for, the Principal), signing
   both the master list and the requisition (`requisitions.director_signature_id`,
   server-written) with an optional stamp. Until then nothing goes to the
   patron or the kitchen — Welfare's signature does not send the requisition
   on. Once the Director signs, the master list goes to the patron and the
   requisition to the kitchen. The Director signs from the Director portal
   (Approvals, Signature & Stamp, Notifications) and may reject.
   Each approver has a portal (`/approvals/<stage>`): dashboard,
   queue, history, saved signature and notifications. The queue shows only
   submitted bookings this approver may sign now, as collapsed
   cards that expand into the full review. Approvers can flag students and
   sign with a saved signature or by hand, and press **Stamp** to add their
   saved office stamp (Signature & Stamp page; each document keeps its own
   copy in `signatures.stamp_path`, drawn over the signature on the PDF). A rejection at any stage rejects
   the booking.
5. *Final approval* (Head of Student Welfare) — they sign **both** the master
   list and the requisition form, and can leave a note for the patron on the
   requisition (`requisitions.welfare_note`, migration 09; only the server can
   set it). The patron receives the **master list** now and the
   **requisition once**, from the Kitchen Department after it signs — until
   then My Bookings and a notification say "Waiting for the requisition form
   from the Kitchen Dept" (the notification is removed when it arrives). The booking becomes `approved` and the
   request returns immediately; `lib/documents.js` then, in the background
   (`waitUntil`), at the same time:
   - sends the requisition and function details to the Kitchen Department
     (`kitchen_orders`), and
   - builds the PDF (cover, master list with all five signatures, requisition
     signed by Welfare) into the private `documents` bucket and emails it.
   The outcome is recorded in `bookings.documents_status`
   (`processing` → `ready` / `email_failed` / `failed`) with a plain-words
   reason. The approver's screen follows it and reports the real result, with
   Retry (also on History). A failure never undoes the approval.
6. *Kitchen* (`/kitchen`) — sees students going, departure/return times,
   venue, resources, special notes and the patron's contact, never the
   student list. *Clear & sign* adds the kitchen's signature to the
   requisition; the kitchen-signed copy is built and emailed to the patron in
   the background and appears in their My Bookings.

**Director** (`/director`) — sees every club function and where it is in the
chain. *Suspending a booking* pauses it at once: it leaves every approver's
queue for a "Suspended by Director" list, nobody can sign or reject it
(API + database trigger), and all approvers and the patron are notified.
Lifting resumes it where it stopped. *Suspending a club* shows the Director's
note on the patron's dashboard; the patron can still sign in but cannot create
bookings or submit requisitions (API + database triggers). Term dates are saved
once in `academic_terms` and reused by the reports.

**Clear test data** (Admin → System) — removes every booking and everything
attached to it (documents, approvals, kitchen orders, notifications, logs,
suspensions, stored PDFs) in one transaction (`reset_test_data()`, migration
07), keeps all accounts, saved signatures/stamps, clubs, resources and term
dates, and restarts booking numbers. Requires typing CLEAR TEST DATA.

**Returns** — the patron records the return and its condition. `damaged` puts
the resource into `maintenance` until an admin clears it.

## Setup

1. `npm install`
2. Create a Supabase project and run **`database/schema.sql`** in the SQL
   Editor (fresh project only — for an existing database run the files in
   `database/migrations/` in date order instead).
3. Create `.env.local` with:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only, never expose to the browser)
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`
   - `NEXT_PUBLIC_SCHOOL_NAME` (optional)
   - `ANTHROPIC_API_KEY` (optional, server-only) — switches on "Read the form
     for me" when adding a master list template from a picture
4. `npm run dev` → http://localhost:3000
5. Sign up once, then in the SQL Editor promote that account to admin:
   `update public.users set role = 'admin' where email = '<your email>';`
   From then on create staff accounts from **Admin → Users**.

## Security model

- The browser uses the public anon key, so **Row Level Security is the real
  access control**. Patrons can read/write only their own bookings, master
  lists and requisitions; staff can read them; nobody can change their own
  role (column-level grants) and sign-up always creates a `club_patron`.
- Everything privileged — approval decisions, signatures, PDF/email, admin
  actions, teacher bookings, returns — runs in API routes with the
  service-role client (`lib/supabase/admin.js`) after checking the caller.
- `documents` and `signatures` buckets are private; PDFs are served through
  short-lived signed URLs from `api/pdf/download`.
- `api/pdf/generate` and `api/documents/retry` only accept
  `welfare_head`/`admin` (or `kitchen` for the kitchen copy). Document work
  runs in-process (`lib/documents.js`), never by calling our own API over HTTP.
- The kitchen has no RLS read access to bookings or master lists;
  `kitchen_orders` is service-role only and `api/kitchen/*` returns just the
  function details.
- Browser protections (`next.config.js`): a Content-Security-Policy, HSTS,
  no framing (click-jacking), `nosniff`, a strict referrer policy, and image
  resizing limited to this project's avatars.
- `middleware.js` rejects data-changing API requests sent from other websites
  (cross-site request forgery).
- The public teacher form (`api/bookings/teacher`) is rate limited per
  address, per email and overall, has a spam trap, strict input limits, and
  claims resources atomically (`lib/rateLimit.js`).
- API errors and document problems reach the browser only as short, plain
  messages (`lib/publicMessages.js`); technical reasons stay in the server log
  and `documents_error` / `pdf_error`, which are never sent to the browser.
  Email-setting failures alert admins once a day in plain words.

## Code map

- `lib/supabase/client.js` — browser client · `server.js` — cookie-aware server
  client · `admin.js` — service-role client (server only)
- `lib/auth.js` — `requireRole()` helper for API routes
- `middleware.js` — session refresh + role-based page protection
- `utils/validation.js` — Zod schemas and `validateThreeDayRule()`
- `app/api/**` — route handlers (see header comment in each file)
- `pdf/` — PDF layouts (approved bundle, requisition) · `emails/` — SMTP
  transport and templates
- `lib/documents.js` — signed-document pipeline (kitchen hand-off, PDF, email,
  status) · `lib/signatures.js` — storing signatures · `lib/kitchen.js` —
  kitchen views
- `components/approvals/` — approver portal UI · `lib/approvals.js` — queue logic
- `utils/time.js` — 12-hour time helpers · `utils/masterListColumns.js` — column model
- `utils/masterListTemplates.js` — form templates · `components/forms/templates/` — picker, builder, preview
- `lib/suspensions.js`, `lib/director.js`, `lib/directorBookings.js` — Director portal · `utils/periods.js` — report periods
- `database/schema.sql` — full schema · `database/migrations/` — changes to
  apply to an existing database
