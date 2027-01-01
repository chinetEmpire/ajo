# Tallyday

A mobile-first daily contribution management application built with Next.js, Supabase Auth, PostgreSQL and private Supabase Storage.

## Phase 1 foundation

The foundation migration defines:

- Staff profiles and active roles
- Participant and contribution-cycle tables
- Private payment evidence storage
- Least-privilege table grants and row-level security
- Protected super-administrator staff access
- A private, closed evidence bucket

Phase 2 participant/cycle management, Phase 3 payment recording, and Phase 4 monitoring are implemented locally with their migrations. Payment posting uses a transactional RPC, rejects overpayments, supports explicitly selected advances and idempotent retries, and preserves corrections through super-administrator reversals. Optional JPG/PNG/PDF receipt evidence is stored privately (10 MB maximum) and linked separately from payment posting. The dashboard, daily calendar, and participant statements read security-invoker rollups and keep cycle context separate.

Phase 5 reporting is implemented locally: daily/weekly/monthly collection, participant statements, outstanding balances, cycle summaries, and transaction history share the same authorised data loader for the screen and private, no-store XLSX/PDF downloads. Reports require one selected cycle, use contribution dates for coverage and Africa/Lagos receipt/reversal dates for activity, and cap results at 1,000 rows. Export totals remain unverified against a live database until the intended Supabase project and migrations are confirmed.

These database changes have not been applied to or verified against a live Supabase project. Do not use financial write operations or treat monitoring totals as live until the intended project is confirmed, all migrations have been applied in order, and the database verification gates below pass.

## Local setup

1. Copy the environment template:

```sh
copy .env.example .env.local
```

2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the intended Supabase project.
3. After confirming the intended Supabase project, apply the migrations in order from `supabase/migrations/`.
4. Create the first staff user with the Supabase Auth dashboard or CLI.
5. In the Supabase SQL editor, perform a one-time trusted bootstrap by setting that user's profile to `role = 'super_admin'` and `is_active = true`. Afterward, use the app's Staff access settings and `public.set_staff_access` for all staff changes.

`set_staff_access` prevents an authenticated user from changing their own access and protects the last active super administrator.

## Development

```sh
npm run dev
npm run lint
npm run build
```

Open `http://localhost:3000`.

## Payment entry and loading

After saving a payment, attach an optional receipt or select **Record another payment**. The next entry uses refreshed balances, clears the previous reference and remarks, and gets a new submission key. Leaving the received time blank uses the current Africa/Lagos time. A failed request keeps its original key and timestamp for a safe retry.

The public login page skips session refresh. Workspace navigation renders while account details load; payment entry and recent history load independently. Receipt links on payments, calendars and participant statements authorize access and create a short-lived private link only when opened.

Visited workspace pages stay in the browser's private navigation cache for up to five minutes. Main navigation links prefetch page content, and calendar, report and statement filters use client-side navigation. Successful payment, receipt, participant, cycle and staff changes invalidate workspace data so subsequent views include those changes. The header's **Refresh data** button fetches the latest data immediately, including changes made by other staff; reloading or signing out also clears the browser cache. No financial data is stored in a shared production server cache or local storage. Actions and receipt/report downloads still authorize each request independently.

These changes require a new Vercel deployment from this source; no database migration or environment-variable change is required. After deployment, verify sign-in, two consecutive payments (including a partial payment), receipt upload/retry, and opening a receipt after leaving its page open for several minutes. Validate financial writes with a designated test account and test cycle.

## Foundation verification

Before production use, verify:

- The migration applies cleanly to a new database.
- Anonymous users receive no application table access.
- Inactive users cannot read staff data or change roles.
- An admin cannot change staff access.
- A super administrator can activate another staff account.
- A user cannot change their own role or deactivation state.
- The last active super administrator cannot be deactivated or demoted.

Phase 2 schedule rules: daily dates include both cycle endpoints; weekly dates repeat every seven days from the start date; monthly dates use the start date’s day-of-month, clamped to the last day of shorter months. Membership freezes on activation. Activate a draft only after adding all intended active participants.

Phase 3 payment rules: record against a selected obligation (including a future obligation in an active cycle); reject amounts above its remaining balance; allow partial instalments and same-key retries; capture received time in Africa/Lagos. Receipt upload is optional and separate. Only a super administrator can reverse a payment, with a reason and explicit confirmation; the original entry remains in history.

Before enabling financial workflows, also verify payment idempotency/concurrency, overpayment rejection, selected advances, reversal authorization and balance reconciliation; verify receipt upload retry, private access, and viewer denial. These database and RLS checks are pending until the correct project is confirmed.

Phase 4 monitoring uses a selected active cycle on the dashboard, displays dated receipts and reversal adjustments in the seven-day trend, provides daily/weekly/monthly obligation views and daily receipt history, and links participant records to cycle-by-cycle statements. Weeks run Monday through Sunday. Calendar access includes active and historical cycles. Verify dashboard, calendar, and statement totals against the underlying obligations and payments after applying migration `202612310004_monitoring.sql`.

## Mobile installation

Tallyday includes a standalone web app manifest and branded installation icons. Deploy over HTTPS. Supported Chromium browsers expose an Install app suggestion when browser eligibility requirements are met. On iPhone/iPad, use Safari > Share > Add to Home Screen (enable Open as Web App if offered). Installation does not enable offline payments or cache private financial data.

For slow Vercel launches, compare fresh and reused connections and inspect Vercel function timing before assigning a cause. Check that the function region is close to the Supabase database and review Fluid compute settings. Staff lookups are deduplicated only within a server render. Do not persistently cache role checks or private financial responses.
