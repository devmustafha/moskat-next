# Moskat

Hospital & medical supplies storefront built with Next.js 16 (App Router), TypeScript and
Tailwind CSS, with online video-consultation booking and patient, doctor and admin accounts.
It runs on [Vercel](https://vercel.com) with [Neon](https://neon.tech) Postgres and sends email
through [Resend](https://resend.com).

## Requirements

- Node.js `>= 22.23.0` (see `.nvmrc`)

## Scripts

| Command             | Description                                  |
| ------------------- | -------------------------------------------- |
| `npm run dev`       | Start the local dev server (http://localhost:3000) |
| `npm run build`     | Production build                             |
| `npm run start`     | Serve the production build locally           |
| `npm run typecheck` | Type-check the project                       |
| `npm test`          | Unit tests (Vitest) for the pure modules in `lib/` |
| `npm run db:migrate`| Apply migrations in `drizzle/` to `DATABASE_URL` |
| `npm run db:seed`   | Load the departments (no sample doctors)     |
| `npm run db:studio` | Browse and edit data (Drizzle Studio)        |
| `npm run db:generate` | Generate a migration after changing `lib/db/schema.ts` |
| `npm run db:maintenance` | Run the daily booking clean-up job by hand |
| `npm run auth:create-admin` | Create an admin account (see Authentication) |
| `npm run auth:check` | Check access rules over HTTP (see Authentication) |

Deploys happen on Vercel from git: every push builds a preview, and the production branch
deploys production.

## Project structure

```
app/                     Routes (App Router)
  page.tsx               Home
  about/                 About the hospital
  departments/[slug]/    Department index and one page per department
  doctors/[slug]/        Doctor directory (search + filters) and profiles
  doctors/[slug]/book/   Choose a slot and book a video consultation
  bookings/[token]/      Private page to view or cancel a booking
  consultations/[id]/    The video call (lobby and call), for the booking's patient and doctor
  sign-in/ sign-up/      Accounts (Better Auth)
  account/               Profile; a patient's bookings and past consultations
  doctor/                A doctor's queue, past consultations and summaries, schedule and patients
  admin/                 Bookings, doctors, pricing and departments
  pricing/ contact/ faq/ privacy/ articles/   Content pages
  api/auth/              Better Auth endpoint
  api/webhooks/paystack/ Paystack webhook (payment confirmation)
  payments/paystack/     Where Paystack returns the patient after checkout
  api/consultations/     Video call tokens (Agora), for the booking's patient and doctor only
  api/cron/maintenance/  The daily job (Vercel Cron)
  api/health/            GET /api/health health check
  styleguide/            Design system reference (dev only)
components/
  ui/                    Design system primitives (Button, Card, PageHeader, …)
  layout/                Emergency bar, header, footer, navigation
  shared/                EmergencyNotice, OpeningHours, CtaBand
  auth/ account/ bookings/ doctor/ admin/   Area-specific components
  consultation/          The video call screen (Agora Web SDK, client-only)
  home/ doctors/ departments/ articles/     Page sections and cards
lib/
  site.ts                Navigation, booking, call and auth rules (settings that live in code)
  site-details*.ts       The hospital's name, contact details, address and hours (edited at /admin/site)
  db/                    Drizzle schema, queries, pooled server client, seed data, daily job
  auth/                  Better Auth config, session guards, password hashing, policy
  booking/               Slots, create/cancel, tokens, statuses, emails, rate limit
  payments/              Paystack client, webhook signature, checkout, settlement, refunds
  consultation/          Video call access rules, Agora tokens, channels, lifecycle, call screen messages
  account/ doctor/ admin/   Data access for each signed-in area
  email/resend.ts        Sends email through Resend
  data/                  Static content: pricing, FAQs, articles, trust signals
drizzle/                 SQL migrations (committed)
scripts/                 create-admin and the access check
proxy.ts                 Privacy headers for booking and signed-in pages
vercel.json              Cron schedule for the daily job
```

## Database

Doctors, departments, weekly video hours, time off, bookings and accounts live in **Neon
Postgres**. The schema is `lib/db/schema.ts` (plus `lib/db/auth-schema.ts`); migrations are in
`drizzle/`. Double-booking is prevented by an exclusion constraint in the database
(`drizzle/0001_booking_overlap.sql`), not just by application code.

The app connects through one `pg` pool per server instance (`lib/db/server.ts`). Scripts and
migrations open their own connection (`lib/db/client.ts`).

### Connection strings

| Where | `DATABASE_URL` | Role |
| --- | --- | --- |
| Vercel (runtime) | Neon **pooled** string (host contains `-pooler`) | `moskat_web` (limited) |
| `.env` (migrations, seed, scripts, `npm run dev`) | Neon **direct** string (no `-pooler`) | owner |

### One-time setup

1. **Neon.** Create a project and a branch per environment (for example `main` for production
   and `dev` for previews and local work).
2. **Migrate and seed each branch** with its *direct* owner connection string in `.env`:

   ```sh
   npm run db:migrate && npm run db:seed
   ```

   The migrations create the `moskat_app` group role and its grants.
3. **Create the website's database user** on each branch (Neon SQL editor), and keep the password
   out of git:

   ```sql
   CREATE ROLE moskat_web LOGIN PASSWORD '<strong password>';
   GRANT moskat_app TO moskat_web;  -- read catalogue; create/update bookings; no deletes
   ```

4. **Vercel.** Import the repository as a project, then set these environment variables, with
   separate values for Production and Preview:

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | Pooled connection string for that branch, as `moskat_web` |
   | `BETTER_AUTH_SECRET` | `openssl rand -base64 32`, one per environment |
   | `PASSWORD_PEPPER` | `openssl rand -base64 32`, one per environment; never change it once accounts exist |
   | `BETTER_AUTH_URL` | The site's public origin (Production); previews fall back to their own URL |
   | `RESEND_API_KEY` | Resend API key |
   | `CRON_SECRET` | Random string; Vercel Cron sends it to the daily job |
   | `PAYSTACK_SECRET_KEY` | `sk_test_…` for Preview, `sk_live_…` for Production (see Payments) |
   | `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE` | Agora project with App Certificate enabled (see Video consultations) |
   | `CONSULTATION_MEDIA_SECRET` | `openssl rand -base64 32`, one per environment: video call media encryption |

5. **Email.** Verify the sending domain in Resend and set the sender in `siteConfig.email.from`.
   Without `RESEND_API_KEY`, bookings still work and the confirmation page shows the manage link.
6. **Daily job.** `vercel.json` schedules `/api/cron/maintenance` at 03:15 UTC. It closes video
   calls past their hard stop, marks finished consultations completed (or missed), clears expired
   patient details, and deletes old sessions and rate-limit counters. It refuses requests without
   `Authorization: Bearer <CRON_SECRET>`.

### Local development

Copy `.env.example` to `.env` and fill it in. `npm run dev` connects straight to `DATABASE_URL`
(use a non-production branch). Booking emails are only sent if `RESEND_API_KEY` is set.

On slow connections Node gives up on each database address after 250 ms and fails with
`ETIMEDOUT`. `lib/db/connect-timeout.ts` raises that to 10 s for the app, scripts and drizzle-kit.

### Releasing

Migrations must be additive so the running site keeps working while a deploy finishes.

1. Migrate the preview branch (`.env` pointing at it), push, and test the Vercel preview.
2. `DATABASE_URL=$DATABASE_URL_MAIN npm run db:migrate`, then merge to the production branch.

### Authentication

Accounts use [Better Auth](https://better-auth.com) with email and password, stored in the same
database (`users`, `sessions`, `accounts`, `verifications`, `rate_limits`; config in `lib/auth/auth.ts`). Roles
are `patient` (public sign-up), `doctor` and `admin` (assigned by an admin).

- **Secrets, per environment:** `BETTER_AUTH_SECRET` (signs cookies) and `PASSWORD_PEPPER`
  (mixed into every password hash). Generate each with `openssl rand -base64 32`. Keep them in
  `.env` for local work and as Vercel environment variables for each environment. **Never change a
  pepper once accounts exist:** every password would stop working.
- **Origin:** Better Auth binds cookies to `BETTER_AUTH_URL` and only accepts sign-in requests from
  it (CSRF protection). Without it, a Vercel deployment uses its own URL, and local dev uses
  `http://localhost:3000`.
- **Pages:** `/sign-in`, `/sign-up` (patients only) and `/account` (any signed-in user: profile,
  change password, sign out). Signed-out visitors are sent to sign in; wrong roles get a 403 page.
- **Forgot password:** `/forgot-password` emails a link (`lib/auth/password-reset.ts`, through
  Resend) to `/reset-password#token=…`, where the person chooses a new password.
  - The token is in the URL fragment, so it never reaches the server's request logs. It's stored
    only as a SHA-256 hash (`verification.storeIdentifier: "hashed"`), works once, and expires
    after 30 minutes (`siteConfig.auth.passwordResetMinutes`).
  - The answer is the same whether or not the email has an account. The email is sent after the
    response, so timing doesn't tell either.
  - Limited to 10 requests a minute per visitor, and 3 emails an hour per account.
  - A reset signs out every session, and emails a "your password was changed" notice.
  - Nothing is ever sent to reserved test domains such as `example.test`
    (`lib/email/addresses.ts`).
- **Patients** see `/account/bookings` (upcoming, with cancel) and `/account/consultations` (past).
  Only bookings made while signed in are linked to the account (`patient_user_id`); guest bookings
  are never matched by email, since emails aren't verified. Another patient's booking is a 404.
- **Doctors** see `/doctor/queue` (today's and upcoming consultations), `/doctor/consultations`
  (past ones, with their summaries, see Consultation summaries), `/doctor` (weekly hours and
  time off) and `/doctor/patients/<id>`. They edit their own weekly hours on `/doctor/hours` (from
  today; existing bookings are kept and listed if the new hours don't cover them) and their bio,
  qualifications, languages, interests, experience and fee on `/doctor/profile`. Name,
  specialty, department, photo and time off stay with the hospital. A doctor account must be linked to an active
  doctor profile (`doctors.user_id`); until then it only sees a "not linked yet" page. A patient's
  page needs a non-cancelled booking with that doctor and shows only that doctor's bookings;
  anyone else is a 404.
- **Admins** use `/admin/bookings` (cancel on the hospital's behalf, mark as missed),
  `/admin/doctors` (add or edit a doctor profile, see below; create a doctor's account, linked to
  their profile, and email them an invite; block or unblock it, which also hides the doctor from
  the site and from booking while blocked; remove a doctor from the hospital or restore them,
  see below),
  `/admin/pricing` (fee) and `/admin/departments` (page text, listed or not). Admins
  can't impersonate, delete accounts or open the doctor and patient areas. Changing an account's
  role away from `doctor` unlinks its profile. Known limit: an admin could still create a doctor
  account for themselves, so the separation holds against an admin's session, not against an admin.
- **Sessions** end after 2 hours without activity, and always 12 hours after signing in
  (`siteConfig.auth`). Sign-in is limited to 10 attempts a minute per visitor, and booking to 5
  (counted in `rate_limits` by IP address, from Vercel's `x-forwarded-for`).
- **First admin:** `npm run auth:create-admin -- --email <email> --name "<name>"` against the
  branch in `DATABASE_URL`, with that environment's pepper. It asks for the password.
- **Doctor accounts (dev and staging):** `npm run auth:create-doctors` creates an account
  `<slug>@moskat.example` (`--domain` to change it) for every active doctor profile without one,
  links it, and gives them all the password it asks for. `--slug <slug>` limits it to one profile,
  and `--email <address>` (with `--slug`) picks that account's email. Refuses to run against
  `DATABASE_URL_MAIN`.
- **Password hashing** is scrypt N=16384, r=16, p=1 with a pepper (`lib/auth/password.ts`).
  Hashes carry their parameters, so they can be raised later without resetting passwords.
- **Access check:** `npm run auth:check -- --base-url http://localhost:3000` (or a preview URL)
  signs in as each role over HTTP and checks who can see what, plus sessions, cookies and abuse
  limits (`scripts/check-auth.ts`). It sets up its own users, links and bookings in the database in
  `DATABASE_URL` (which must be the one behind `--base-url`), deletes them afterwards, runs the
  daily job once, and ends by tripping the sign-in limit, so sign-in from your machine is blocked
  for a minute. It refuses to run against production (`DATABASE_URL_MAIN`, or `PRODUCTION_URL`
  if set). Run it after any auth or access change.

### Payments (Paystack)

Video consultations are paid online in NGN (amounts are integer kobo) through Paystack's redirect
checkout. Only signed-in patients can book.

1. **Book.** The booking is created as `pending_payment` and holds its slot for
   `siteConfig.booking.paymentHoldMinutes` (30). A `payments` row gets our random reference
   (`MSK-PAY-…`), Paystack's `/transaction/initialize` is called with the amount, the account email and
   only the booking id as metadata, and the patient is sent to Paystack.
2. **Confirm.** A booking becomes `confirmed` only from Paystack's `/transaction/verify` result, fetched
   by our server, when its status, amount, currency and reference match the payment row. Two paths
   lead there, and both are safe to repeat: the webhook (`/api/webhooks/paystack`, `charge.success`,
   checked against `x-paystack-signature`) and the page Paystack returns the patient to
   (`/payments/paystack/callback`). `settlePayment` locks the payment row and confirms the booking in one
   transaction (`lib/payments/settle.ts`).
3. **Unpaid holds** lapse after 30 minutes: the slot is released (status `cancelled`, by `system`)
   when someone books an overlapping time, or by the daily job. A payment that still arrives later is
   flagged for a refund.
4. **Refunds** are done by staff in the Paystack dashboard. A payment is flagged "Refund due" on
   `/admin/bookings` when a paid booking is cancelled (by the patient, until 2 hours before, or by the
   hospital), when the amount or currency doesn't match, or when it can't be used (the hold had lapsed,
   or the booking was already paid). After refunding in Paystack, click **Mark refunded**.

Setup, per environment: put the secret key in `PAYSTACK_SECRET_KEY`, and in the Paystack dashboard
(Settings → API Keys & Webhooks) set the webhook URL to `https://<host>/api/webhooks/paystack`, for
Test mode on Preview and Live mode on Production. The callback URL is sent with each transaction, so
it needs no dashboard setting. Locally, Paystack can't reach `localhost`: the callback page settles the
payment anyway, or use a tunnel to test the webhook.

Checks: `npx tsx scripts/check-payments.ts <doctor-slug>` settles payments concurrently against
`DATABASE_URL` with Paystack stubbed (idempotency, mismatches, refunds; dev databases only), and
`npx tsx scripts/check-double-booking.ts <doctor-slug>` races 20 bookings for one slot. Both need a
doctor with weekly hours.

### Video consultations (Agora)

Calls use Agora RTC with token authentication. Tokens are built only on the server
(`lib/consultation/agora.ts`, `agora-token`, Node.js runtime) by
`POST /api/consultations/<bookingId>/token`, which the call page asks for when joining and again
before each token expires. Every request is checked on the server:

- **Who:** a signed-in patient whose account made the booking, or the signed-in doctor whose linked
  profile it's with. Anyone else gets 404, as if the booking didn't exist; signed out gets 401.
  Cross-origin requests get 403. Limited to 10 requests a minute per user.
- **Paid:** the booking is `confirmed` (or `in_progress`) with a succeeded payment, and its call
  hasn't ended. Bookings from before online payment can't use video.
- **When:** from 10 minutes before the start; a first join until 30 minutes after the start;
  renewals and reconnects by someone who already joined until 15 minutes after the scheduled end
  (`siteConfig.consultation`).

Each booking's call gets a random 32-hex-character channel name (`consultation_calls`). The doctor
always joins as uid 1 and the patient as uid 2, baked into the token. Tokens last 10 minutes
(never past the hard stop), with privileges expiring at the same time. There's no recording.

Media is end-to-end encrypted with Agora's built-in encryption (`aes-256-gcm2`), so Agora's servers
only relay ciphertext. Each call's secret and salt are HMAC-SHA256 derivations of
`CONSULTATION_MEDIA_SECRET` and the channel name (`lib/consultation/media-key.ts`): the same for both
participants, different for every call, and never stored or logged. They come with each token, and
the call screen sets them before every join (the SDK turns encryption off on leave). The secret is
deliberately not derived from the App Certificate, which Agora also knows. Someone whose page has
other settings (an old copy open during a deploy) sees a "couldn't decode" notice; reloading fixes it.

Setup: create an Agora project with **App Certificate enabled** (one for Preview and one for
Production), and set `AGORA_APP_ID` and `AGORA_APP_CERTIFICATE`, plus `CONSULTATION_MEDIA_SECRET`
(`openssl rand -base64 32`, a different one per environment). Without any of them the endpoint
answers 503, so a call never starts unencrypted. Requests must come from the site's own origin (`BETTER_AUTH_URL`, or the deployment's URL).

The call screen is `/consultations/<bookingId>` (patient or doctor only; anyone else 404, admins
403). Patients reach it from their booking page, doctors from **Join call** in their queue. It runs
the Agora Web SDK (`agora-rtc-sdk-ng`) client-side only (`components/consultation/`, loaded with
`ssr: false`, so the SDK isn't in any other page's JavaScript):

- **Lobby:** camera preview, microphone level and device choice, open any time before the call so
  people can test their setup; **Join** unlocks when the window opens. Camera and microphone start
  separately, so a blocked camera still allows an audio call.
- **In the call:** full screen, mobile first; mute (`setMuted`), camera off (`setEnabled`, which
  turns the camera light off), front/back camera on phones, network bars, "reconnecting" and
  "connection dropped" notices, and a tap-for-sound button when the browser blocks autoplay.
- **Tokens:** renewed on `token-privilege-will-expire`; if one expires anyway the call rejoins with
  a fresh token. If the server refuses (call ended or closed), the call leaves.
- **Leaving:** the Leave button, closing the tab or leaving the page turns the camera and microphone
  off and leaves the channel. The call also leaves at the hard stop.

Agora's SDK log upload stays off, and in production the browser console shows Agora errors only.

**Lifecycle** (`lib/consultation/lifecycle.ts`, unit-tested). The call screen reports attendance and
polls the call's state; all three endpoints answer only the booking's own patient or doctor
(anyone else 404), are limited to 30 requests a minute per user (`siteConfig.consultation`), and
are never cached:

| Endpoint | What it does |
| --- | --- |
| `POST …/attendance` `{"event":"joined"\|"left"}` | "joined" once Agora let the participant in, "left" on Leave, closing the tab or a dropped call (`fetch` with `keepalive`; a beacon would send `Origin: null` under our no-referrer policy). When the second person joins while the first is there, the call has started (`started_at`) and the booking becomes `in_progress`. |
| `POST …/end` | The doctor's **End for both**, allowed once the patient has been in the call (409 `not_started` before, so an early click can't lock the patient out; 403 for the patient). Closes the call with its duration and completes the booking, in one transaction. Repeating it returns the same result. |
| `GET`/`POST …/messages` | The in-call chat (see below), on its own allowance of 60 requests a minute per user. `GET ?after=<ISO>` returns the messages (since shortly before `after`) and `canSend`; `POST {clientId, body}` sends one while the call is open, with the same rule as joining it (409 `ended`/`not_active`, or 403 `closed` after the hard stop, otherwise). |
| `GET …/status` | `{ status, started, ended, endedBy }`, polled every 20 s and at once when the other person leaves, so the patient's screen closes when the doctor ends it. No token is issued after the end. |

Getting a token doesn't count as joining any more: `doctor_joined_at`/`patient_joined_at` are
the first reported join, and a rejoin clears the participant's `*_left_at`, so "present" means
joined and not left since. The late-join rule (30 min after the start) uses the reported join.

At the hard stop the daily job closes any open call (by `system`, ending it when the last person
left, or at the hard stop if a browser never said so):

- A call that started → the booking is `completed`.
- The doctor joined and the patient never did → `no_show`.
- The doctor never joined, or the two were never in it at the same time → left as `confirmed`
  for staff. `/admin/bookings` shows each paid booking's attendance and flags these in red;
  cancelling one flags its payment for a refund.

The job runs daily, so a call nobody ended can show `in_progress` until the next run.

**Chat** (`components/consultation/use-consultation-chat.ts`, `lib/consultation/chat.ts`). In the
call, the **Chat** button opens a text chat. It's a bottom sheet on phones and a side panel on wider
screens, with an unread dot while it's closed. Messages go through our server rather than Agora:
the Web SDK's data-stream send isn't in its public API, and those messages would be lost on
reconnect.

- **Sending and receiving:** the screen polls every 3 s while in the call. A send shows at once and
  is retried with the same `clientId`, so it's saved once (`unique (booking_id, client_id)`).
- **Limits:** text only, up to 1,000 characters a message and 300 a consultation. Messages are
  rendered as plain text, with no links made clickable.
- **Keeping it:** messages are kept in `consultation_messages`. `moskat_app` can only add and read
  them, never change or delete them.
- **Reading afterwards:** only the booking's doctor (on `/doctor/consultations/<id>`, next to the
  summary form) and its patient (on `/account/bookings/<id>`) can read them. They're never logged,
  stored in the browser or shown to admins.

### Results and images

The patient and the doctor can share files with a consultation: test results, scans and photos
(`consultation_files`). The rules are in `lib/consultation/files.ts` and are unit-tested:

- **When:** from booking until 7 days after the consultation (`fileWindow`, the same window as the
  summary), on the patient's booking page, the doctor's consultation page, and from the paperclip
  in the call's chat (files show in the chat as they're shared). Both people can view them at any
  time.
- **What:** JPEG, PNG and WebP images and PDFs, up to 4 MB each (under Vercel's 4.5 MB request
  limit), and 20 per consultation.
  - The type is sniffed from the file's first bytes, never taken from the browser.
  - Photos are redrawn in the browser before upload (longest side 2,400 px, JPEG), which also
    drops camera metadata such as GPS location.
  - The browser also uploads a small preview of each photo (480 px, at most 150 KB, in
    `thumbnail`). Lists and the chat show previews (`…/files/<fileId>?size=preview`), so a page
    of photos, or a call, doesn't download every full image.
  - iPhones turn HEIC photos into JPEG for the picker.
- **Storage:** in Postgres (`bytea`), so no other service holds them and every download goes
  through the same access check as the call. This grows the Neon database, and preview branches
  made from `main` copy it.
- **API:** `GET`/`POST /api/consultations/<id>/files` and `GET`/`DELETE …/files/<fileId>`, for
  the booking's patient and doctor only (anyone else 404), on their own allowance of 120 requests
  a minute per user.
  - Downloads are sent with the stored type, `nosniff`, `no-store` and a sandboxing CSP.
  - Images open inline; PDFs always download.
  - The uploader can delete their own file while the window is open.
- **Privacy:** files are clinical, like the summary and chat. Names and contents are never logged,
  and admins never see them.

### Consultation summaries

Calls aren't recorded. Instead the doctor writes a short summary of each consultation, with two
fields: what was discussed, and the plan and next steps (`consultation_notes`, one per booking,
up to 4,000 characters each). The rules are in `lib/consultation/notes.ts` and are unit-tested:

- **Writing:** on `/doctor/consultations/<bookingId>`. Doctors reach it from **Past consultations**
  (`/doctor/consultations`), from their queue and patient pages, and from the call screen once the
  call is over. It opens when the booking is `in_progress` and stays open until 7 days after the
  scheduled end (`siteConfig.consultation.noteEditDays`). After that it's locked. Cancelled and
  missed consultations get none.
- **Reading:** only the booking's doctor (also on `/doctor/patients/<id>`) and its patient (on
  `/account/bookings/<id>`, with a "Summary" marker in their past consultations). Other doctors and
  admins can't read it; admin code never queries the table.
- **Email:** the first save emails the patient that a summary is there, never its text. Edits don't
  email again.
- **Keeping it:** it's the patient's medical record. The 90-day purge of names and contact details
  doesn't touch it, and `moskat_app` can't delete it. It's never logged.

### Day-to-day

- **Site details** on `/admin/site`:
  - **What admins edit:** the hospital's name, tagline and description, the main phone number,
    24-hour emergency line, public emergency number and email, the address, opening hours (up to
    5 rows for each of the three services), and the contact page's "Getting here" text
    (optional: empty items are left out, and with none the section is hidden).
  - **Where it shows:** the emergency bar, header, footer, home page, contact page, page titles
    and emails. Changes show on the next page load.
  - **Storage:** the single `site_settings` row (migration 0022). Migration 0023 seeds it with
    the placeholder details the site launched with, so **replace them before launch**.
    Migrations 0024 and 0026 set the real address and phone numbers, and 0025 clears the
    placeholder travel text. The email is still a placeholder.
  - **Links:** the map, directions, `tel:` and `mailto:` links are made from what's saved. Admins
    never type a URL.
  - **Rules:** in `lib/site-details.ts`, unit-tested. Booking rules, navigation and the email
    sender stay in `siteConfig`.
- **Remove a doctor** on `/admin/doctors`. It sets `doctors.is_active = false` and deletes
  nothing, so bookings and payments keep their history:
  - The doctor leaves the directory, and their profile and booking pages 404. Nobody can book
    them: booking re-checks `is_active` on the server.
  - Their upcoming bookings are cancelled on the hospital's behalf, each patient is emailed, and
    paid ones are flagged "refund due".
  - Their sign-in account is blocked.

  It's refused while one of their consultations is in progress. **Restore** puts them back and
  unblocks the account, if removal blocked it. The cancelled bookings stay cancelled.
- **Add a doctor** on `/admin/doctors/new`, and edit one on `/admin/doctors/<id>`:
  - **What the admin sets:** name, specialty, department, years of experience and fee, plus a
    starting point for the languages, qualifications, interests and biography. The doctor can edit
    those last four, and the fee, later themselves.
  - **Rules:** in `lib/admin/doctor-profile.ts`, unit-tested.
  - **Web address:** made from the name ("Dr. Ada Okafor" → `/doctors/ada-okafor`, or `-2` if
    that's taken). It never changes on a rename, so links and bookings keep working.
  - **On the site:** a new profile is listed straight away, with initials until a photo is added.
    Photos are still set in the database. Patients can book once the doctor has an account and
    weekly hours.
- **Invite a doctor:** on `/admin/doctors`, **Create account and invite** takes only the doctor's
  email.
  - The account is created with a random password nobody sees and linked to the profile.
  - The doctor gets an email with a link to `/set-password`, which works once for 3 days
    (`siteConfig.auth.inviteDays`).
  - The invite is a Better Auth password-reset token with a longer life, stored the same hashed
    way (`lib/auth/invite.ts`), so the same endpoint and password rules apply. `auth:check` checks
    this still holds.
  - **Resend invite** sends a new link and cancels the earlier ones.
- **Edit photos, hours and time off** with `npm run db:studio` (owner connection). Weekly hours
  (`doctor_availability`) are local wall-clock times in the doctor's `time_zone`; time off
  (`doctor_time_off`) is a UTC time range.
- **Consultation length:** every consultation is 30 minutes, for every doctor
  (`siteConfig.booking.consultationMinutes`). The database requires the same value
  (`doctors_minutes_check`), so changing it takes a new migration as well as the config.
- **Booking statuses:** `pending_payment` → `confirmed` (Paystack payment verified) or `cancelled`
  (patient, staff, or `system` when the 30-minute hold lapses). `confirmed` → `in_progress` (the
  doctor and the patient are in the video call together), `cancelled` (patient online until 2 h
  before, or staff; a paid booking is flagged for refund), `completed` (the daily job: 24 h after
  the end for bookings without online payment, or a started call) or `no_show` (staff, or the
  daily job when the doctor joined and the patient didn't). `in_progress` → `completed` (the
  doctor's **End for both**, or the daily job after the hard stop).
- **Patient data:** only name, email and optional phone are stored. The daily job clears them
  90 days after the appointment or cancellation (`siteConfig.booking.piiRetentionDays`).
