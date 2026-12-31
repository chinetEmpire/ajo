# Development Agent Guide

## Purpose and current state

Build the Daily Contribution Management System described in `project.md`, using `DATABASE.md` for the proposed data model and financial conventions.

Current state:

- Next.js 16.5.3 starter with React 19.3.1, TypeScript, Tailwind CSS and ESLint is installed.
- Package manager: npm; preserve `package-lock.json`.
- The initial starter passed lint and a production build. The starter's Google Fonts require network access during an uncached build.
- Supabase configuration, the phase 1 foundation migration, authentication shell and role-management UI are implemented.
- The foundation migration has not been confirmed against a live database, and the live project must match `.env.local` before role restrictions are considered verified.
- Phase 2 participant/cycle management and a follow-on migration are implemented locally; live database application remains unverified.
- Phase 3 payment recording, optional receipt evidence and super-administrator reversals are implemented locally. The third migration and all database-backed payment/RLS behavior remain unverified against the intended Supabase project.
- Phase 4 live dashboard, daily calendar, participant statements and monitoring views are implemented locally. The fourth migration and aggregate reconciliation remain unverified against the intended Supabase project.

This file is named `AGENT.md` as requested. Some coding agents automatically discover `AGENTS.md` instead; explicitly reference this file when using agents that do not discover the singular name.

## Instruction and scope rules

1. Follow the user's current authorised task. A request to review or document does not authorise application implementation, provisioning or deployment.
2. Read `project.md`, this guide and relevant sections of `DATABASE.md` before changes.
3. Treat unresolved database/product decisions as proposals, not approved requirements. Clarify material financial or access-control ambiguity before implementing dependent behaviour.
4. Do not silently expand scope into payment gateways, payouts, rotating beneficiaries, multiple independent organisations, participant login or offline payment synchronisation.
5. Preserve existing user work. Make focused changes and report what changed, what was verified and what remains incomplete.
6. Do not claim features, integrations or tests exist unless they have actually been implemented or run.

## Architecture

- Keep one modular Next.js application backed by Supabase Auth, PostgreSQL and private Storage.
- Use App Router and TypeScript. Use Tailwind, accessible shadcn/ui components or an agreed equivalent, and Lucide icons.
- Prefer Server Components for initial data reads; use Client Components for interactions requiring browser state.
- Use Server Actions for application mutations and route handlers where HTTP endpoints or downloads are needed.
- Keep database access and authorisation in server-only modules. Every server mutation must independently validate its caller and input.
- Use database functions for atomic financial operations; do not scatter balance writes across client requests.
- Keep display formatting in the application and authoritative financial aggregation in shared database queries/functions.
- Refresh affected data after successful writes. Do not introduce realtime subscriptions unless a concrete workflow needs them.
- Do not cache private financial data across users. Review caching behaviour explicitly before introducing it.

Suggested structure, created only as needed:

```text
app/                    Routes and layouts; loading/error boundaries
components/ui/          Reusable accessible UI primitives
features/auth/          Authentication and role-aware flows
features/participants/  Participant management
features/cycles/        Cycle setup and membership
features/payments/      Recording, evidence and corrections
features/dashboard/     Summaries and calendar
features/reports/       Statements and exports
lib/supabase/           Server/browser clients and generated database types
lib/auth/               Session and permission helpers
lib/validation/         Input schemas
lib/money/              Exact parsing and currency formatting
lib/dates/              Business dates and timezone helpers
supabase/migrations/    Versioned SQL migrations
supabase/tests/         Database integrity and RLS tests
```

Avoid creating empty abstraction layers or a separate backend merely to wrap Supabase.

## Financial invariants

- Obligations and payments are separate entities.
- One membership/date obligation may receive multiple instalments.
- Use integer minor units for money; never use floating-point arithmetic for financial calculations.
- Count only approved, unreversed amounts toward settlement.
- Keep settlement state separate from overdue timing.
- Distinguish remaining future contributions, overdue debt, cash received and obligation coverage.
- Preserve contribution date, receipt time and server recording time independently.
- Duplicate protection requires a database-enforced idempotency key and atomic validation, not only disabled submit buttons.
- Serialize concurrent balance-changing operations against the same obligation.
- Correct posted payments through an authorised, audited reversal/replacement workflow.
- Never silently delete or overwrite financial history.
- Database status rules must remain correct as time advances without depending on a midnight job.
- Use `DATABASE.md` as the detailed calculation and schema contract.

## Security expectations

- Use Supabase Auth; do not build custom password storage.
- Start with invite-only staff accounts and trusted role assignment.
- Enforce permissions on the server, in database functions and with RLS. Hidden UI controls are not access control.
- Keep secrets and service-role credentials out of browser bundles, logs, exports and version control.
- Document required environment variable names in `.env.example` using placeholders only when integration is implemented.
- Keep receipt buckets private. Generate authorised, short-lived preview/download access.
- Validate receipt size (maximum 10 MB), JPG/PNG/PDF signatures, content type and ownership; handle incomplete uploads without duplicating payments. Receipts are optional and viewers cannot access them.
- Reject overpayments. Advances require selecting a specific future obligation in an active cycle.
- Audit financial and privileged administrative changes with trusted actor/time values.
- Do not include private pages, reports or receipts in offline service-worker caches.
- Verify account deactivation, privilege changes and session behaviour in permission tests.

## Mobile product conventions

- Design for small phone screens from the first feature.
- Use white, dark navy and green; reserve amber/red for partial or overdue warnings.
- Pair colour indicators with text/icons; colour alone must not carry status.
- Use accessible labels, keyboard focus, large touch targets and clear validation feedback.
- Primary mobile navigation: Home, Members, Record, Calendar, Reports. Adapt to a sidebar/top navigation on larger screens.
- Keep a clear selected-cycle context so administrators cannot accidentally mix cycles.
- Optimise the record-payment flow for one-handed use, explicit confirmation and visible success/failure states.
- Provide loading, empty, error and permission-denied states for every data-driven screen.
- Build a working application using database records; do not present hardcoded dashboard totals as implemented functionality.
- Initial PWA scope is installation and responsive navigation. Payment submission requires connectivity.

## Implementation roadmap and gates

### 1. Foundation

Agree unresolved business rules; add Supabase configuration, migrations, authentication, roles, RLS and the mobile application shell.

Gate: reproducible schema and verified role restrictions before financial UI development.

### 2. Participants and cycles

Implement participant management, membership, cycle drafts, activation and idempotent obligation generation.

Accepted schedule rules: daily inclusive dates; weekly every seven days from cycle start; monthly on the start day clamped at month end; Africa/Lagos cutoff; draft membership is editable; active cycles accept additions through the start date, inclusive, then freeze membership.

Gate: migration and role restrictions verified against the intended Supabase project; 20 participants over 30 daily periods at NGN 1,000 generate exactly 600 obligations totalling NGN 600,000. Verify active-cycle enrolment through the start date creates the full schedule atomically and that enrolment is denied after that date.

### 3. Payments and evidence

Implemented locally: transactional payment recording, instalments, idempotent retries, optional evidence attachment and super-administrator full reversals. Overpayments are rejected; advances apply only to a specifically selected future obligation.

Gate: apply the migration to the confirmed project and verify concurrent submissions, retries, balances, RLS, reversals and upload failures. A local build is not database-integrity verification.

### 4. Monitoring

Implemented locally: cycle-specific live dashboard, seven-day net receipt/reversal activity, daily/weekly/monthly obligation calendar, and participant cycle statements using the shared balance views. Weeks run Monday through Sunday.

Gate: apply the monitoring migration to the confirmed project; verify dashboard, calendar and participant totals against obligations, payments and reversal dates for every role. Local builds do not validate database views or RLS.

### 5. Reports

Phase 5 reporting is implemented locally. Keep report filters and the shared data loader consistent across the screen and XLSX/PDF exports. Reports require a selected cycle, preserve Africa/Lagos receipt and reversal dates, enforce a 1,000-row cap, and return private no-store downloads.

Gate: apply the existing migrations to the confirmed Supabase project, then verify exported totals/dates against the selected scope and confirm role permissions. The production database and live report reconciliation are not yet verified.

### 6. Mobile release readiness

Complete manifest/icons, installation behaviour, device testing, performance, monitoring and database/Storage recovery verification.

Gate: the complete administrator workflow works on Android and iPhone; deployment occurs only within the user's authorised scope.

Testing is part of every milestone, not deferred until the last phase.

## Verification

Existing commands:

```sh
npm run dev
npm run lint
npm run build
```

Add focused test tooling when implementation needs it. Do not claim a test command exists before configuring it.

Required coverage as relevant features are implemented:

- Schedule boundaries, month ends, enrolment periods and idempotent generation.
- Full/partial/late/advance payments and exact currency parsing.
- Duplicate retries, conflicting submission keys and concurrent record attempts.
- Reversals, replacement entries and historical report cutoffs.
- Direct API/RLS permission checks for all roles, anonymous and inactive users.
- Evidence upload failure/retry and private-file access denial.
- Dashboard/statement/export reconciliation.
- Cycle-specific monitoring totals, receipt-date versus contribution-date boundaries, reversal-date adjustments and empty calendar days.
- Mobile form interaction, accessibility and offline failure messaging.

Use synthetic data in tests. Run lint/build for relevant application changes and appropriate database tests for schema/policy changes. For documentation-only changes, review file content and diff; application tests are not required.

## Documentation maintenance

- Preserve `project.md` as the requirements source; update progress only to reflect completed work.
- Update `DATABASE.md` with actual schema, migration conventions, accepted decisions and remaining questions as implementation progresses.
- Keep this guide aligned with implemented commands, architecture and workflow.
- Do not create a second `PROJECT.md` beside `project.md` on Windows; they are the same path on typical case-insensitive filesystems.
- Record new environment requirements and setup steps without credentials.
- In completion messages, state delivered changes, checks performed and any remaining blockers or unverified behaviour.
