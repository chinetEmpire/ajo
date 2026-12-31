# PROJECT: DAILY CONTRIBUTION MANAGEMENT SYSTEM

## 1. PROJECT OVERVIEW

Build a modern, secure, mobile-first web application for managing and monitoring daily contributions among a group of people.

The application will allow an administrator to register participants, establish contribution schedules, record daily payments, upload payment evidence, monitor payment compliance and generate contribution reports.

Example scenario:

A group of 20 people decides to contribute ₦1,000 daily for 30 days.

The system should:
- Register all 20 participants.
- Establish a 30-day contribution schedule.
- Automatically calculate expected daily and total contributions.
- Track every participant's daily payment.
- Record payment dates and times.
- Store payment receipts and supporting evidence.
- Identify participants who have paid, partially paid or missed payments.
- Generate individual and group contribution reports.

The application must be designed primarily for mobile devices. Administrators should be able to perform all major operations using an Android phone or iPhone.

## 2. TECHNOLOGY STACK

Use the following technologies:

- Frontend: Next.js 15+ with App Router.
- Language: TypeScript.
- Styling: Tailwind CSS.
- UI Components: Shadcn/UI or an equivalent accessible component library.
- Backend: Supabase.
- Database: PostgreSQL through Supabase.
- Authentication: Supabase Auth.
- File Storage: Supabase Storage.
- Icons: Lucide React.
- Hosting: Vercel.
- PWA: Implement Progressive Web App functionality.

Use clean, modular and maintainable architecture.

## 3. DESIGN AND USER EXPERIENCE

The application must follow a mobile-first design approach.

Design priorities:
- Responsive layouts starting from mobile screen sizes.
- Clean and modern fintech-inspired interface.
- Simple navigation.
- Large touch-friendly buttons.
- Readable typography.
- Minimal unnecessary animations.
- Clear payment status indicators.
- Fast page loading.
- Easy-to-use forms.
- Consistent spacing and visual hierarchy.

Use a professional colour palette based on white, dark navy and green, with red and amber reserved for payment warnings and outstanding statuses.

### Mobile Navigation

Implement a fixed bottom navigation bar with five primary sections:

1. Home – Dashboard.
2. Members – Participant management.
3. Record – Record a contribution.
4. Calendar – Daily contribution tracking.
5. Reports – Financial and contribution reports.

On desktop and tablet, adapt the navigation to an appropriate sidebar or top navigation.

## 4. APPLICATION MODULES

### MODULE A: ADMIN DASHBOARD

Create a dashboard showing the overall status of the contribution exercise.

Display the following metrics:

- Total registered participants.
- Daily contribution amount.
- Expected daily collection.
- Total expected contribution.
- Total amount collected.
- Total outstanding amount.
- Number of participants who have paid today.
- Number of participants yet to pay today.
- Overall contribution completion percentage.

Include:

- Today's contribution summary.
- Recent payment activities.
- Payment progress chart.
- Participants with outstanding payments.
- Quick action to record a payment.
- Contribution period progress.

All figures must be calculated dynamically from database records, not hardcoded.

### MODULE B: PARTICIPANT MANAGEMENT

Create a participant management module.

Administrators should be able to:

- Add new participants.
- Edit participant information.
- View participant profiles.
- Activate or deactivate participants.
- Search participants.
- Filter participants.
- View individual contribution history.

Participant information:

- Unique participant ID.
- Full name.
- Phone number.
- Email address (optional).
- Profile picture (optional).
- Registration date.
- Account status.

Each participant should have a detailed profile containing:

- Total expected contribution.
- Total amount paid.
- Outstanding balance.
- Number of days paid.
- Number of missed days.
- Payment history.

### MODULE C: CONTRIBUTION CYCLE MANAGEMENT

Allow administrators to create and manage contribution exercises.

Each contribution cycle should have:

- Contribution name.
- Description.
- Daily/weekly/monthly contribution amount.
- Start date.
- End date.
- Contribution frequency.
- Registered participants.
- Payment deadline or cutoff time.
- Status: Draft, Active, Completed or Cancelled.

The system should automatically generate expected contribution records for every participant based on the contribution schedule.

For example:

Contribution: December Savings
Amount: ₦1,000 daily
Participants: 20
Duration: 30 days

Expected daily collection: ₦20,000
Expected total collection: ₦600,000

Support multiple contribution cycles without mixing their records.

### MODULE D: DAILY CONTRIBUTION RECORDING

This is one of the most important modules.

Create a simple payment recording interface optimised for mobile phones.

The administrator should be able to:

1. Select an active contribution cycle.
2. Select a participant.
3. Select the contribution date.
4. Enter the amount paid.
5. Select payment method.
6. Upload payment proof.
7. Add optional remarks.
8. Save the transaction.

Payment information should include:

- Participant ID.
- Participant name.
- Contribution cycle ID.
- Contribution date.
- Expected amount.
- Amount paid.
- Payment method.
- Payment reference (optional).
- Payment proof.
- Date and time payment was recorded.
- Payment status.
- Recorded by.
- Remarks.

Payment methods:

- Bank transfer.
- Cash.
- Other.

Automatically capture the transaction recording timestamp using server-side time.

Support partial payments.

Prevent accidental duplicate payments for the same participant and contribution date, while allowing legitimate multiple instalments when needed.

Maintain a proper payment transaction history.

### MODULE E: PAYMENT PROOF MANAGEMENT

Implement secure payment evidence uploads.

Requirements:

- Allow users to upload receipt screenshots and images.
- Allow camera capture directly from mobile devices.
- Support JPG, JPEG, PNG and PDF.
- Store files in private Supabase Storage buckets.
- Link every proof to its corresponding payment record.
- Allow administrators to preview uploaded evidence.
- Allow administrators to download evidence.
- Record who uploaded the evidence and when.

If participants are later allowed to submit payment evidence themselves, implement an approval workflow:

- Pending verification.
- Approved.
- Rejected.

Rejected evidence should have an explanation.

Do not expose private payment receipts through public storage URLs.

### MODULE F: CONTRIBUTION CALENDAR

Build an interactive contribution calendar.

The calendar should display daily payment progress.

Use the following status colours:

- Green: Fully paid.
- Amber: Partially paid.
- Red: Overdue or unpaid.
- Grey: Future contribution date.

When an administrator selects a date, display:

- All registered participants.
- Expected contribution per participant.
- Amount received.
- Payment status.
- Payment recording time.
- Payment proof.

Include daily collection totals.

Allow switching between daily, weekly and monthly views where appropriate.

### MODULE G: INDIVIDUAL CONTRIBUTION HISTORY

Each participant should have a detailed contribution statement.

Display a table or mobile-friendly list containing:

- Contribution date.
- Expected amount.
- Amount paid.
- Payment status.
- Payment method.
- Payment proof.
- Payment recording timestamp.

Provide a summary of:

- Total expected amount.
- Total paid.
- Outstanding amount.
- Number of completed payment days.
- Number of missed days.

### MODULE H: REPORTS AND ANALYTICS

Build a reporting module with filters.

Available reports:

1. Daily collection report.
2. Weekly collection report.
3. Monthly collection report.
4. Individual participant statement.
5. Outstanding payment report.
6. Complete contribution cycle report.
7. Payment transaction history.

Allow filtering by:

- Contribution cycle.
- Participant.
- Date range.
- Payment status.
- Payment method.

Support export to:

- Excel (.xlsx).
- PDF.

Reports should show actual figures obtained from the database.

## 5. PAYMENT STATUS LOGIC

Implement the following payment statuses:

- Paid: Full expected amount received.
- Partial: Some amount received, but less than expected.
- Pending: Payment has not yet been received and the deadline has not passed.
- Overdue: No full payment received after the contribution deadline.
- Future: Contribution date has not arrived.

Calculate statuses automatically based on expected amounts, received transactions and payment deadlines.

Do not mark a participant as paid merely because a payment record exists. Compare the sum of approved payments against the expected amount.

## 6. DATABASE ARCHITECTURE

Create the following database tables:

### users
- id
- full_name
- email
- role
- created_at
- updated_at

### participants
- id
- participant_code
- full_name
- phone
- email
- profile_image
- status
- created_at
- updated_at

### contribution_cycles
- id
- name
- description
- contribution_amount
- frequency
- start_date
- end_date
- payment_deadline
- status
- created_by
- created_at
- updated_at

### cycle_participants
- id
- cycle_id
- participant_id
- joined_at
- status

### contribution_obligations
- id
- cycle_id
- participant_id
- contribution_date
- expected_amount
- status
- created_at
- updated_at

### payments
- id
- obligation_id
- participant_id
- cycle_id
- amount_paid
- payment_method
- payment_reference
- payment_status
- payment_date
- recorded_at
- recorded_by
- remarks
- created_at
- updated_at

### payment_proofs
- id
- payment_id
- file_name
- file_path
- file_type
- uploaded_by
- uploaded_at

### audit_logs
- id
- user_id
- action
- entity_type
- entity_id
- previous_values
- new_values
- created_at

Establish appropriate foreign keys, indexes, constraints and database relationships.

Use appropriate numeric types for financial amounts. Store currency values in a consistent format and use NGN as the default currency.

Implement Supabase Row Level Security policies to protect financial records and uploaded payment evidence.

Use database transactions or secure RPC functions where necessary to prevent inconsistent payment updates.

## 7. USER ROLES AND ACCESS CONTROL

For the initial version, implement:

### Super Administrator
- Full application access.
- Create and manage contribution cycles.
- Register and manage participants.
- Record and modify payments.
- View all reports.
- Manage administrator accounts.
- Access audit logs.

### Administrator
- Manage participants.
- Record payments.
- Upload payment evidence.
- View contribution history.
- View reports.

### Viewer
- Read-only access to permitted records and reports.

Design the architecture to support participant login in a future version.

## 8. PWA AND MOBILE FUNCTIONALITY

The application must be installable on Android and iOS devices where supported.

Implement:

- Web app manifest.
- Application icons.
- Installable home-screen experience.
- Mobile-responsive layouts.
- Appropriate theme colours.
- Standalone display mode.
- Optimised image uploads.
- Fast navigation.

Make sure the interface works well on smaller screens.

Do not make critical payment recording dependent on offline operation. If offline support is introduced, clearly indicate unsynchronised transactions and prevent duplicate submissions when reconnecting.

## 9. SECURITY AND DATA INTEGRITY

Security is important because the application manages financial records.

Implement:

- Secure authentication.
- Role-based access control.
- Supabase RLS.
- Private file storage.
- Input validation.
- Server-side validation.
- Protection against duplicate payments.
- Audit logging.
- Secure session management.
- Database backups and recovery considerations.

Financial transactions should not be silently deleted.

If a payment is incorrect, implement a correction or reversal process that preserves the original transaction and records who made the change.

## 10. APPLICATION SETTINGS

Create an application settings section where administrators can manage:

- Application name.
- Organisation/group name.
- Currency.
- Default payment method.
- Contribution reminders.
- Payment cutoff time.
- User accounts.
- General preferences.

Default currency: Nigerian Naira (NGN).

Display amounts using the ₦ symbol and appropriate formatting.

## 11. DEVELOPMENT REQUIREMENTS

Do not build only a static frontend or demonstration dashboard.

Build a functional application with:

- Working authentication.
- Connected Supabase database.
- Functional CRUD operations.
- Real-time or appropriately refreshed payment data.
- Working file uploads.
- Functional filters and search.
- Accurate financial calculations.
- Working report generation.
- Responsive mobile interfaces.

Use reusable components and modular architecture.

Organise the project into clear folders for:

- App routes.
- Components.
- Features/modules.
- Database services.
- Authentication.
- Validation schemas.
- Utility functions.
- Types.
- Hooks.

Create appropriate loading, empty, success and error states.

## 12. IMPLEMENTATION PHASES

Develop the application in the following order:

PHASE 1: Foundation
- Project setup.
- Design system.
- Supabase integration.
- Authentication.
- Database schema.
- Role management.

PHASE 2: Core Management
- Participant management.
- Contribution cycle management.
- Automatic obligation generation.

PHASE 3: Payment Management
- Payment recording.
- Payment proof upload.
- Payment verification.
- Payment status calculation.

PHASE 4: Dashboard and Monitoring
- Dashboard metrics.
- Daily payment monitoring.
- Contribution calendar.
- Participant statements.

PHASE 5: Reports
- Financial summaries.
- Excel export.
- PDF export.

PHASE 6: Mobile Optimisation
- PWA configuration.
- Home-screen installation.
- Responsive testing.
- Mobile performance optimisation.

PHASE 7: Testing and Deployment
- Functional testing.
- Authentication testing.
- Security testing.
- Financial calculation testing.
- Duplicate payment testing.
- Mobile browser testing.
- Production deployment.

## 13. TESTING REQUIREMENTS

Test the following scenarios:

1. Register 20 participants.
2. Create a 30-day contribution cycle.
3. Set daily contribution to ₦1,000.
4. Confirm expected daily collection is ₦20,000.
5. Confirm expected total collection is ₦600,000.
6. Record a full payment for one participant.
7. Record a partial payment for another participant.
8. Leave another participant unpaid.
9. Upload payment evidence.
10. Verify that dashboard figures update correctly.
11. Confirm that overdue payments are identified correctly.
12. Generate individual and group reports.
13. Verify that users cannot access records outside their permissions.

## 14. IMPORTANT DEVELOPMENT INSTRUCTIONS

Before coding:

1. Review the complete requirements.
2. Propose the project architecture.
3. Design the database relationships.
4. Define the payment calculation logic.
5. Create the implementation roadmap.
6. Identify security considerations.

Then proceed with implementation phase by phase.

Maintain a PROJECT.md file documenting:
- Project overview.
- Technology stack.
- Architecture.
- Database structure.
- Features.
- Development progress.
- Outstanding tasks.

Also maintain a DATABASE.md and AGENT.md containing database conventions and instructions for future AI coding agents.

Do not invent unnecessary features or overcomplicate the first version.

Prioritise simplicity, reliability, data accuracy and mobile usability.

**FINAL OBJECTIVE:**

Deliver a fully functional, secure and mobile-first Daily Contribution Management System that allows an administrator to manage an entire contribution exercise from a smartphone, from participant registration through daily payment recording to final financial reporting.
:::My additional recommendation
I would make one architectural decision before handing this to an AI agent: separate contribution obligations from actual payment transactions.

For example, John owes ₦1,000 for Monday. He pays ₦500 on Monday and ₦500 on Tuesday.

The system should retain two payment transactions against Monday's obligation and mark Monday as fully paid once the total reaches ₦1,000. This will make your financial records much more reliable.

## Implementation progress

### Phase 1: Foundation

Implemented:
- Next.js application shell and mobile navigation
- Supabase Auth server/client integration
- Phase 1 foundation migration
- Staff profile and role model
- Least-privilege grants and row-level security policies
- Private payment-proofs storage bucket
- Staff access management for super administrators

Verification completed:
- `npm run lint`
- `npm run build`

Remaining:
- Confirm the intended live Supabase project and apply the foundation migration
- Run direct anonymous, inactive, viewer, admin and super-administrator role checks
- Create and verify the first active super-administrator account

### Phase 2: Core management

Implemented locally:
- Participant registration, editing, activation/deactivation and duplicate-code handling
- Draft cycle creation and editing for daily, weekly and monthly schedules
- Draft membership management; only active participants can be added
- Atomic cycle activation with obligation generation and an audit record
- Inclusive cycle dates, seven-day weekly anchoring, and monthly start-day anchoring clamped to each month's final day
- Membership freezes when activated; late enrolment and withdrawal are not included

Verified locally:
- `npm run lint`
- `npm run build`

Not yet verified:
- Apply the phase 2 migration to the intended Supabase project
- Run the 20 participants × 30 daily obligations × NGN 1,000 acceptance gate and direct role/RLS tests

### Phase 3: Payment management

Implemented locally:
- Record full or partial payments against a selected obligation in an active cycle; reject overpayments and permit advances only against a specifically selected future obligation
- Serialize balance-sensitive payment writes in PostgreSQL and make identical retries idempotent
- Capture receipt time in Africa/Lagos while retaining a server-generated recording timestamp
- Attach optional JPG/PNG/PDF evidence separately from payment posting, with a 10 MB limit and private short-lived preview links for admins
- Preserve corrections through super-administrator-only full reversals, with a reason and confirmation; retain the original payment and require replacement as a separate entry
- Derive settlement and timing status from obligation balances and unreversed approved receipts

Verified locally:
- `npm run lint`
- `npm run build`

Not yet verified:
- The phase 3 migration has not been applied to the intended live Supabase project
- Database concurrency, idempotency, RLS, upload cleanup/access, reversal authorization and payment reconciliation tests
- The configured Supabase project must be confirmed before any migrations are applied

### Phase 4: Dashboard and monitoring

Implemented locally:
- Cycle-specific dashboard metrics for expected, net collected, remaining and overdue balances, registered/enrolled participants, today's obligation status and net receipt activity
- Seven-day collection activity chart with reversals recorded on their reversal date rather than erasing past receipts
- Daily, Monday–Sunday weekly, and monthly calendar filtered by cycle and contribution date, with expected/covered/remaining totals, payment timestamps, reversal history and authorized receipt links
- Participant statements grouped by cycle, with obligation summaries, partial/full payment history, overdue balances and role-gated receipt links
- Security-invoker database views for cycle monitoring, daily receipt/reversal activity and participant-cycle aggregates

Verified locally:
- `npm run lint`
- `npm run build`

Not yet verified:
- The monitoring migration has not been applied to the intended live Supabase project
- Dashboard, calendar and participant statement aggregates have not been reconciled against live obligations, payments and reversals
- The configured Supabase project must be confirmed before any migrations are applied

### Phase 5: Reports and analytics

Implemented locally:
- Daily, weekly and monthly collection activity reports; individual participant statements; outstanding obligations; cycle summaries; and transaction history
- Shared server-side report data for on-screen results and exports, with filters for cycle, participant, date range, status and payment method where applicable
- Explicit single-cycle scope, Africa/Lagos receipt/reversal dates, contribution-date coverage filters, and a 1,000-row result limit with a clear size error
- Authenticated XLSX and PDF downloads with private no-store headers; embedded Roboto font support for Naira and Unicode names
- Responsive report filters and results with exact NGN values preserved in workbook text cells

Verified locally:
- `npm run lint`
- `npm run build`
- XLSX structure/escaping/Unicode and PDF generation smoke checks
- Production dependency audit (`npm audit --omit=dev`) reports no vulnerabilities

Not yet verified:
- The live Supabase project and migrations remain unconfirmed/unapplied
- Report totals and RLS permissions have not been reconciled against live obligations, receipts and reversals