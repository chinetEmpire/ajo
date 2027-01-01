# Tallyday Project Progress

Last updated: 2027-01-01

## Next task — Date-range contribution payments

Status: proposed plan saved for review; implementation has not started.

Allow one member payment to cover multiple scheduled contribution dates within one cycle. Example: one NGN 7,000 receipt covers seven days at NGN 1,000 per day.

### Proposed implementation

1. Add **Single contribution** and **Date range** payment options. For a range, staff select the member, cycle, start date and end date.
2. Preview each scheduled date, its outstanding balance and the proposed allocation before saving. Skip fully paid dates, allocate only the remaining balance for partially paid dates, and reject dates outside the cycle's schedule.
3. Recommended behavior: allocate the money immediately and label future contributions **Prepaid**. As each date arrives in Africa/Lagos time, show that contribution as covered using its existing allocation; no daily money-moving job is needed.
4. Store one payment receipt with multiple obligation allocations in a new allocation table. Keep the amount received, payment method, reference and proof on the receipt. Preserve compatibility with existing single-obligation payments and their history.
5. Save the receipt and all allocations in one database transaction. Recheck balances, enforce staff permissions, prevent concurrent over-allocation, and retain idempotency so retries cannot duplicate a payment.
6. Update payment history, participant statements, calendar views, dashboard totals and exports. Show the covered range with expandable daily allocations. Cash reports count the receipt once on its received date; contribution reports attribute coverage to each obligation date. Reversals undo the allocations while preserving the original receipt and audit trail. Invalidate affected browser caches after changes.
7. Test future dates and Africa/Lagos day boundaries, partially and fully paid dates, insufficient/excess amounts, concurrent payments, retries, reversals, and compatibility with existing records. Verify migrations and reconciliation on a test database and Vercel preview before production release.

### Recommended first-version amount rule

Require the payment amount to equal the selected dates' total outstanding balance. If it differs, display the difference and ask staff to adjust the range or amount. Do not silently redistribute money or leave excess funds unassigned.

### Decision required before implementation

Confirm whether future dates should show **Prepaid immediately** (recommended), or remain unpaid until funds are formally applied each day. The latter requires an advance balance, a reliable daily processing job, idempotent allocation, and catch-up handling for missed runs. The recommendation and amount rule are not yet approved.

## Current status

Phases 1–5 are implemented locally. The app includes the foundation, contribution management, payment recording, monitoring, reports, responsive navigation, PWA installation support, and participant/payment form usability fixes.

Phase 6 — release readiness is in progress. Local lint/build and browser checks have passed, but deployment, live Supabase migration verification, authenticated database workflows, financial reconciliation, and physical-device installation still remain pending.

## Completed locally

### Phase 1 — Foundation

- Supabase Auth/server-client integration and staff roles (`super_admin`, `admin`, `viewer`).
- Foundation schema, row-level security, least-privilege grants, staff access controls, and private payment-proof storage.

### Phase 2 — Core management

- Participant registration, editing, activation/deactivation, search, and cycle enrollment.
- Draft daily, weekly, and monthly cycles with membership management.
- Atomic cycle activation and obligation generation.
- Accepted schedule rules: inclusive dates; weekly periods every seven days from the start; monthly dates anchored to the start day and clamped at month end; Africa/Lagos timezone; membership frozen on activation.

### Phase 3 — Payment management

- Full and partial payments against a selected obligation; overpayments rejected; advances allowed only against an explicitly selected future obligation.
- Transactional, idempotent payment posting and immutable payment history.
- Optional private JPG/PNG/PDF evidence, limited to 10 MB, attached separately from posting.
- Super-administrator full reversals with a reason and confirmation; reversals preserve the original payment and history.
- Fixed the `payment_history` view SQL join after an alias error was reported.

### Phase 4 — Dashboard and monitoring

- Responsive mobile dashboard with cycle-specific metrics, outstanding participants, recent activity, and a seven-day receipt/reversal trend.
- Daily, Monday–Sunday weekly, and monthly calendar views.
- Participant statements grouped by cycle, with payment and reversal history and role-gated receipt links.
- Security-invoker monitoring views for cycle totals, daily receipt/reversal activity, calendar days, and participant-cycle summaries.

### Phase 5 — Reports and analytics

- Seven reports: daily, weekly, and monthly collection; participant statement; outstanding payments; cycle report; transaction history.
- Filters for cycle, participant, date range, status, and payment method where relevant. Each report uses one selected cycle to keep balances separate.
- Shared server-side report loader for the UI and exports. Coverage uses contribution dates; receipt and reversal activity uses Africa/Lagos event dates.
- Authenticated XLSX and PDF downloads with private, no-store responses. Results are paginated and capped at 1,000 rows; oversized reports return an explicit error.
- XLSX financial values are formatted text to preserve exact NGN/kobo values. PDF fonts support Naira and Unicode names.

### Phase 6 — Release readiness in progress

- Static PWA manifest and branded 192px, 512px, maskable, and Apple touch icons.
- Contextual install guidance and session dismissal on login and workspace pages.
- Connectivity feedback and standalone mobile styling with safe-area support.
- Responsive layouts, mobile form sizing, safe-area spacing, stacked actions, and narrow-screen overflow fixes.
- Local browser layout checks at 320, 360, 375, 390, 414, 768, and 1024px.

## Other fixes

- Improved the mobile home dashboard layout.
- Resolved Next.js prerender/instant-navigation issues by placing request-time data behind local Suspense boundaries and using `io()` where required.

## Local verification

- `npm run lint` — passed.
- `npm run build` — passed.
- Report fixture smoke check verified receipt/reversal date grouping and net totals.
- XLSX smoke check verified package structure, Unicode, and XML escaping.
- PDF smoke check generated a valid PDF header with Unicode financial data.
- `npm audit --omit=dev` — 0 production vulnerabilities.

## Pending before production use

- Confirm the intended Supabase project; the previously configured project did not match the intended one.
- Apply and verify migrations against the confirmed project. No migration has been confirmed as applied to the intended live project.
- Run role/RLS checks and reconcile cycles, obligations, payments, reversals, dashboard totals, statements, and exports against database records.
- Complete mobile-device testing and Phase 6 release readiness, including installation behaviour, performance, monitoring, and database/Storage recovery verification.

## Moodboard redesign - 31 December 2026

- Applied white surfaces, charcoal cards, lime accents, soft shadows, rounded controls and responsive navigation across the shared interface.
- Added a circular cycle-coverage visual using the existing calculated collection percentage; retained financial content and workflows.
- Replaced development phase labels and technical setup instructions with user-facing copy across workspace pages and sign-in. Sample financial data remains labelled.
- Corrected the sample dashboard participant count to match its sample cycle.
- Verification: ESLint passed; production build compiled, type-checked and generated all routes successfully.
- Browser visual review and authenticated live-data workflows were not verified in this pass.

- Set Manrope as the default application font through next/font, including inherited form typography. ESLint and production build passed (font download required network access).

## Mobile responsiveness

- Fixed shrinking and wrapping for forms, long names/references, financial amounts, header controls, mobile navigation, reports and staff settings.
- Added safe-area spacing, mobile 16px form text and narrow-screen stacked actions.
- Browser layout checks passed at 320, 360, 375, 390, 414, 768 and 1024px for the rendered dashboard and long-content form fixtures, including bundled font styles. No document horizontal overflow detected; reviewed mobile screenshots.
- ESLint and production build passed before the final mobile header-height correction; browser checks passed again after it. Authenticated live workflows were not exercised.

## Participant creation fix

- Fixed new-participant validation: the create form omits status, so the server now assigns active status on creation and still requires a valid status on edits.
- Participant codes are generated server-side as PT- plus 12 uppercase hexadecimal characters. Existing database uniqueness rejects collisions; creation retries twice with fresh codes. No schema migration is needed for the existing foundation schema.
- Removed manual code entry and made existing codes read-only; update payloads cannot change codes.
- Added field-specific validation messages, trimmed optional email addresses, and refreshed dashboard/member details after saving.
- Verified with mocked server-action regression checks for creation, validation, collision retries/limits, edit code preservation and viewer denial. Application lint (excluding temporary browser tooling) and production build passed. Live database creation was not exercised.

## Installation and launch responsiveness

- Added a static web app manifest with standalone launch mode, branded 192/512px icons, a maskable icon and Apple touch icon.
- Added contextual installation UI on login and workspace pages: supported-browser install events, iPhone/iPad home-screen instructions, session dismissal and suppression after installation. Added connectivity feedback; no financial records or private routes are cached offline.
- Added mobile safe-area metadata and standalone styling, plus a branded workspace loading skeleton.
- Deduplicated staff authentication/profile reads within each React server render using React cache. Access checks remain per request; no cross-user or persistent authentication cache was introduced.
- Excluded the public manifest and installation icons from authentication proxy work.
- Public production login timing from this machine: first HTTPS connection took roughly 21-24 seconds, dominated by TLS setup; a reused connection completed in 0.46 seconds. This does not establish a Vercel cold start or measure authenticated dashboard queries. Hosting region/Fluid settings remain unverified.
- Production build passed. Local production-browser checks passed for manifest/icons, simulated native install acceptance, iPhone guidance, 320px overflow, dismissal and offline status. Actual home-screen installation on physical devices remains to be checked after deployment.
- Changes are local and require redeployment to appear at ajo-two.vercel.app.
- Final application ESLint check passed (temporary browser tooling excluded).

## Payment participant selection and date-field width

- Replaced the combined obligation dropdown with one names-only entry per participant, keyed by unique participant code.
- With user authorization to choose the best method, the form targets the participant's oldest unpaid contribution in the selected cycle. Its date and balance remain visible in the summary. Future contributions require explicit date confirmation; payment posting remains one obligation at a time.
- Received-at now spans the full form width, with native date/time intrinsic sizing constrained to its container.
- Component checks passed for deduplication, oldest-date allocation, remaining amount, participant/cycle switching and future confirmation. Browser width checks passed at 320/360/390/414px. Production build and application lint passed; live payment posting was not exercised.

## Active-cycle enrolment

- Admins and super admins can add active participants to a cycle through its start date, inclusive, in Africa/Lagos time. Adding a participant to an active cycle creates obligations for the full saved schedule in the same database transaction.
- The add-member form closes after the start date; the database independently enforces the cutoff and preserves the existing ban on removing active-cycle members.
- Cycle UI/action ESLint and the production build passed. `npm run lint` still reports pre-existing errors in `.tmp/install-check.cjs` and `.tmp/mobile-check.cjs`. Applying the new migration and exercising its role, date-boundary and obligation-generation behavior against Supabase remain pending.

## Unauthenticated first load

- Requests to the home page without a Supabase session now redirect directly to sign-in before rendering the protected workspace. Requests with a session cookie retain the existing claims verification and refresh.
- Local configured-dev verification returned `307` to `/login`; mobile-device and live production timing checks remain unverified.
