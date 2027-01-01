import Link from "next/link";
import Form from "next/form";
import { Suspense } from "react";
import { cacheLife, cacheTag, io } from "next/cache";
import { FileDown } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { supabaseConfig } from "@/lib/supabase/config";
import { formatNairaFromMinorUnits } from "@/lib/money";
import {
  loadReportData,
  parseReportFilters,
  reportQueryString,
  reportTitles,
  reportTypes,
  type ReportData,
  type ReportFilters,
} from "@/lib/reports/data";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
type CycleOption = { id: string; name: string };
type ParticipantOption = { id: string; participant_code: string; full_name: string };

function isPaymentActivityReport(report: ReportFilters["report"]) {
  return report === "daily_collection" || report === "weekly_collection" || report === "monthly_collection" || report === "transaction_history";
}

function firstValues(params: Record<string, string | string[] | undefined>) {
  return Object.fromEntries(Object.entries(params).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]));
}

function reportNote(report: string) {
  if (report === "daily_collection" || report === "weekly_collection" || report === "monthly_collection" || report === "transaction_history") {
    return "Dates filter receipt and reversal activity in Africa/Lagos time.";
  }
  if (report === "participant_statement") {
    return "Dates filter contribution periods. Payment method narrows displayed history, not the underlying cycle balances.";
  }
  return "Dates filter contribution periods. Payment method is not applicable to obligation balances.";
}

function summaryMoney(value: string | null) {
  return value === null ? "—" : formatNairaFromMinorUnits(value);
}

function ReportResults({ data, query }: { data: ReportData; query: string }) {
  return <section className="panel report-results">
    <div className="report-results-heading">
      <div><p className="eyebrow">CONTRIBUTION REPORT</p><h2>{data.title}</h2></div>
      <div className="report-downloads">
        <Link className="button secondary compact-button" href={`/api/reports/export/xlsx?${query}`}><FileDown size={16} /> Excel</Link>
        <Link className="button secondary compact-button" href={`/api/reports/export/pdf?${query}`}><FileDown size={16} /> PDF</Link>
      </div>
    </div>
    <p className="report-note">{data.note}</p>
    <dl className="report-summary-grid">
      <div><dt>Expected</dt><dd>{summaryMoney(data.summary.expectedMinor)}</dd></div>
      <div><dt>Net received / adjustments</dt><dd>{formatNairaFromMinorUnits(data.summary.receivedMinor)}</dd></div>
      <div><dt>Outstanding</dt><dd>{summaryMoney(data.summary.balanceMinor)}</dd></div>
      <div><dt>Rows</dt><dd>{data.summary.recordCount}</dd></div>
    </dl>
    {data.rows.length === 0 ? <p className="empty-text">No records match these filters.</p> :
      <div className="report-entry-list">
        {data.rows.map((row, index) => <article className="report-entry" key={`${row.reference || row.date}-${index}`}>
          <div className="report-entry-heading">
            <div><strong>{row.participant || row.cycle || row.date}</strong><small>{row.cycle && row.participant ? row.cycle : row.details}</small></div>
            <span className="phase-pill">{row.status || "—"}</span>
          </div>
          <dl className="report-entry-grid">
            <div><dt>Date</dt><dd>{row.date || "—"}</dd></div>
            <div><dt>Cycle</dt><dd>{row.cycle || "—"}</dd></div>
            <div><dt>Expected</dt><dd>{row.expected || "—"}</dd></div>
            <div><dt>Received / adjustment</dt><dd>{row.received || "—"}</dd></div>
            <div><dt>Balance</dt><dd>{row.balance || "—"}</dd></div>
            <div><dt>Payment method</dt><dd>{row.method || "—"}</dd></div>
            <div className="report-entry-wide"><dt>Details / reference</dt><dd>{row.details}{row.reference ? ` · ${row.reference}` : ""}</dd></div>
          </dl>
        </article>)}
      </div>}
  </section>;
}

async function ReportsWorkspace({ searchParams }: { searchParams: SearchParams }) {
  "use cache: private";
  cacheLife({ stale: 300 });
  cacheTag("workspace");
  await io();
  const { supabase } = await requireStaff();
  const [{ data: cycleData, error: cycleError }, { data: participantData, error: participantError }, params] = await Promise.all([
    supabase.from("contribution_cycles").select("id, name")
      .in("status", ["active", "completed", "cancelled"])
      .order("name")
      .order("id")
      .limit(1001),
    supabase.from("participants").select("id, participant_code, full_name")
      .order("full_name")
      .order("id")
      .limit(5001),
    searchParams,
  ]);
  if (cycleError || participantError) throw new Error("Unable to load report filters.");
  if ((cycleData ?? []).length > 1000) throw new Error("Too many contribution cycles to display in report filters.");
  if ((participantData ?? []).length > 5000) throw new Error("Too many participants to display in report filters. Narrow the participant list first.");
  const cycles = (cycleData ?? []) as CycleOption[];
  const participants = (participantData ?? []) as ParticipantOption[];
  if (cycles.length === 0) {
    return <section className="panel empty-state"><h2>No activated cycles yet</h2><p>Create and activate a contribution cycle before generating reports.</p><Link className="button primary" href="/cycles">Manage cycles</Link></section>;
  }

  let filters: ReportFilters | null = null;
  let filterError: string | null = null;
  const filterNotices: string[] = [];
  try {
    const parsedFilters = parseReportFilters(firstValues(params));
    if (!parsedFilters.cycleId) parsedFilters.cycleId = cycles[0].id;
    if (isPaymentActivityReport(parsedFilters.report)) {
      if (parsedFilters.status && parsedFilters.status !== "received" && parsedFilters.status !== "reversed") {
        parsedFilters.status = undefined;
        filterNotices.push("The contribution status filter was cleared because it does not apply to payment activity.");
      }
    } else if (parsedFilters.status === "received" || parsedFilters.status === "reversed") {
      parsedFilters.status = undefined;
      filterNotices.push("The receipt status filter was cleared because this report uses contribution status.");
    }
    if (parsedFilters.method && !isPaymentActivityReport(parsedFilters.report) && parsedFilters.report !== "participant_statement") {
      parsedFilters.method = undefined;
      filterNotices.push("The payment method filter was cleared because it does not apply to obligation balances.");
    }
    filters = parsedFilters;
    const selectedCycleId = parsedFilters.cycleId;
    if (!cycles.some(cycle => cycle.id === selectedCycleId)) {
      filterError = "Choose an active or historical cycle from the report filters.";
    }
  } catch (error) {
    filterError = error instanceof Error ? error.message : "The report filters are invalid.";
  }
  if (filterError || !filters) return <section className="panel report-error" role="alert">{filterError ?? "The report filters are invalid."} <Link href="/reports">Reset filters</Link></section>;

  let data: ReportData | null = null;
  let reportError: string | null = null;
  try {
    data = await loadReportData(supabase, filters);
  } catch (error) {
    reportError = error instanceof Error ? error.message : "Unable to generate this report.";
  }
  const query = reportQueryString(filters);
  const methodSupported = isPaymentActivityReport(filters.report) || filters.report === "participant_statement";
  const statusOptions = isPaymentActivityReport(filters.report)
    ? [["received", "Received"], ["reversed", "Reversed"]]
    : filters.report === "outstanding_payments"
      ? [["partial", "Partial"], ["unpaid", "Unpaid"], ["due", "Due"], ["overdue", "Overdue"], ["future", "Future"]]
      : [["paid", "Paid"], ["partial", "Partial"], ["unpaid", "Unpaid"], ["due", "Due"], ["overdue", "Overdue"], ["future", "Future"]];

  return <div className="management-stack report-workspace">
    <section className="panel">
      <Form className="report-filters" action="/reports">
        <label>Report
          <select name="report" defaultValue={filters.report}>
            {reportTypes.map(type => <option value={type} key={type}>{reportTitles[type]}</option>)}
          </select>
        </label>
        <label>Contribution cycle
          <select name="cycle" defaultValue={filters.cycleId} required>
            {cycles.map(cycle => <option value={cycle.id} key={cycle.id}>{cycle.name}</option>)}
          </select>
        </label>
        <label>Participant
          <select name="participant" defaultValue={filters.participantId ?? ""}>
            <option value="">All participants</option>
            {participants.map(participant => <option value={participant.id} key={participant.id}>{participant.full_name} · {participant.participant_code}</option>)}
          </select>
        </label>
        <label>From contribution / activity date<input type="date" name="from" defaultValue={filters.from ?? ""} /></label>
        <label>To contribution / activity date<input type="date" name="to" defaultValue={filters.to ?? ""} /></label>
        <label>Status
          <select name="status" defaultValue={filters.status ?? ""}>
            <option value="">All statuses</option>
            {statusOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </label>
        <label>Payment method
          <select name="method" defaultValue={filters.method ?? ""} disabled={!methodSupported}>
            <option value="">All methods</option>
            <option value="bank_transfer">Bank transfer</option>
            <option value="cash">Cash</option>
            <option value="other">Other</option>
          </select>
        </label>
        <button className="button primary" type="submit">Run report</button>
      </Form>
      <p className="report-filter-note">{reportNote(filters.report)}</p>
      {filterNotices.length > 0 && <p className="report-filter-note" role="status">{filterNotices.join(" ")}</p>}
      {filters.report === "participant_statement" && !filters.participantId && <p className="report-error" role="status">Select a participant to run an individual statement.</p>}
      {reportError && <p className="report-error" role="alert">{reportError}</p>}
    </section>
    {data && <ReportResults data={data} query={query} />}
  </div>;
}

export default function ReportsPage({ searchParams }: { searchParams: SearchParams }) {
  if (!supabaseConfig()) {
    return <>
      <div className="page-heading"><p className="eyebrow">YOUR INSIGHTS</p><h1>Reports & insights</h1><p>Filter contribution and payment activity, then export consistent financial reports.</p></div>
      <section className="panel empty-state"><h2>Connect your workspace</h2><p>Your workspace is not available yet. Contact your administrator to access reports.</p><Link className="button primary" href="/login">Go to sign in</Link></section>
    </>;
  }
  return <>
    <div className="page-heading"><p className="eyebrow">YOUR INSIGHTS</p><h1>Reports & insights</h1><p>Filter contribution and payment activity, then export consistent financial reports.</p></div>
    <Suspense fallback={<section className="panel loading-panel" role="status">Loading report data…</section>}>
      <ReportsWorkspace searchParams={searchParams} />
    </Suspense>
  </>;
}
