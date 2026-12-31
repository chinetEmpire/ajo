import "server-only";
import { z } from "zod";
import { calendarDateRange, formatIsoDate, getLagosDate, isIsoDate, shiftIsoDate, shiftIsoMonth } from "@/lib/dates";
import { formatNairaFromMinorUnits } from "@/lib/money";
import type { requireStaff } from "@/lib/auth/session";

type StaffSupabase = Awaited<ReturnType<typeof requireStaff>>["supabase"];

export const reportTypes = [
  "daily_collection",
  "weekly_collection",
  "monthly_collection",
  "participant_statement",
  "outstanding_payments",
  "cycle_report",
  "transaction_history",
] as const;

export type ReportType = (typeof reportTypes)[number];
export type ReportStatus = "paid" | "partial" | "unpaid" | "due" | "overdue" | "future" | "received" | "reversed";

export const reportTitles: Record<ReportType, string> = {
  daily_collection: "Daily collection report",
  weekly_collection: "Weekly collection report",
  monthly_collection: "Monthly collection report",
  participant_statement: "Individual participant statement",
  outstanding_payments: "Outstanding payment report",
  cycle_report: "Contribution cycle report",
  transaction_history: "Payment transaction history",
};

export type ReportFilters = {
  report: ReportType;
  cycleId?: string;
  participantId?: string;
  from?: string;
  to?: string;
  status?: ReportStatus;
  method?: "bank_transfer" | "cash" | "other";
};

export type ReportRow = {
  date: string;
  cycle: string;
  participant: string;
  details: string;
  expected: string;
  received: string;
  balance: string;
  status: string;
  method: string;
  reference: string;
};

export type ReportData = {
  title: string;
  rows: ReportRow[];
  summary: {
    expectedMinor: string | null;
    receivedMinor: string;
    balanceMinor: string | null;
    recordCount: number;
  };
  note: string;
};

export class ReportRequestError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = "ReportRequestError";
  }
}

const PAGE_SIZE = 250;
const MAX_REPORT_ROWS = 1000;

const filtersSchema = z.object({
  report: z.enum(reportTypes).default("daily_collection"),
  cycle: z.string().optional(),
  participant: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  status: z.enum(["paid", "partial", "unpaid", "due", "overdue", "future", "received", "reversed"]).optional(),
  method: z.enum(["bank_transfer", "cash", "other"]).optional(),
});

export function parseReportFilters(input: URLSearchParams | Record<string, string | undefined>): ReportFilters {
  const values = input instanceof URLSearchParams
    ? Object.fromEntries(input.entries())
    : input;
  const parsed = filtersSchema.safeParse(values);
  if (!parsed.success) throw new ReportRequestError("One or more report filters are invalid.");

  const filters: ReportFilters = {
    report: parsed.data.report,
    cycleId: parsed.data.cycle,
    participantId: parsed.data.participant,
    from: parsed.data.from,
    to: parsed.data.to,
    status: parsed.data.status,
    method: parsed.data.method,
  };
  if (filters.cycleId && !z.uuid().safeParse(filters.cycleId).success) {
    throw new ReportRequestError("Select a valid contribution cycle.");
  }
  if (filters.participantId && !z.uuid().safeParse(filters.participantId).success) {
    throw new ReportRequestError("Select a valid participant.");
  }
  for (const date of [filters.from, filters.to]) {
    if (date && !isIsoDate(date)) throw new ReportRequestError("Dates must use the YYYY-MM-DD format.");
  }
  if (filters.from && filters.to && filters.from > filters.to) {
    throw new ReportRequestError("The start date must be on or before the end date.");
  }

  if (!filters.from && !filters.to) {
    const today = getLagosDate();
    if (filters.report === "daily_collection") {
      filters.from = today;
      filters.to = today;
    } else if (filters.report === "weekly_collection") {
      const range = calendarDateRange(today, "weekly");
      filters.from = range.start;
      filters.to = range.end;
    } else if (filters.report === "monthly_collection") {
      const range = calendarDateRange(today, "monthly");
      filters.from = range.start;
      filters.to = range.end;
    }
  }

  return filters;
}

export function reportQueryString(filters: ReportFilters) {
  const params = new URLSearchParams({ report: filters.report });
  if (filters.cycleId) params.set("cycle", filters.cycleId);
  if (filters.participantId) params.set("participant", filters.participantId);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.status) params.set("status", filters.status);
  if (filters.method) params.set("method", filters.method);
  return params.toString();
}

type PageResult<T> = { data: T[] | null; error: { message: string } | null };

async function readPages<T>(
  loadPage: (start: number, end: number) => PromiseLike<PageResult<T>>,
  label: string,
) {
  const rows: T[] = [];
  for (let start = 0; ; start += PAGE_SIZE) {
    const { data, error } = await loadPage(start, start + PAGE_SIZE - 1);
    if (error) throw new Error(label);
    const page = data ?? [];
    if (rows.length + page.length > MAX_REPORT_ROWS) {
      throw new ReportRequestError("This report exceeds the 1,000-row export limit. Narrow the date range or filters.", 413);
    }
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

type Obligation = {
  obligation_id: string;
  cycle_id: string;
  cycle_name: string;
  participant_id: string;
  participant_name: string;
  participant_code: string;
  contribution_date: string;
  expected_amount_minor: number | string;
  net_paid_minor: number | string;
  remaining_minor: number | string;
  settlement_status: string;
  timing_status: string;
};

type Payment = {
  id: string;
  obligation_id: string;
  cycle_id: string;
  cycle_name: string;
  participant_id: string;
  participant_name: string;
  participant_code: string;
  contribution_date: string;
  expected_amount_minor: number | string;
  amount_minor: number | string;
  payment_method: string;
  payment_reference: string | null;
  received_at: string;
  recorded_at: string;
  verification_status: string;
  is_reversed: boolean;
  reversal_reason: string | null;
  reversed_at: string | null;
};

type PaymentEvent = {
  payment: Payment;
  date: string;
  timestamp: string;
  amountMinor: bigint;
  kind: "Receipt" | "Reversal";
};

const obligationColumns = "obligation_id, cycle_id, cycle_name, participant_id, participant_name, participant_code, contribution_date, expected_amount_minor, net_paid_minor, remaining_minor, settlement_status, timing_status";
const paymentColumns = "id, obligation_id, cycle_id, cycle_name, participant_id, participant_name, participant_code, contribution_date, expected_amount_minor, amount_minor, payment_method, payment_reference, received_at, recorded_at, verification_status, is_reversed, reversal_reason, reversed_at";

function isPaymentReport(report: ReportType) {
  return report === "daily_collection" || report === "weekly_collection" || report === "monthly_collection" || report === "transaction_history";
}

function localDate(value: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function localDateTime(value: string) {
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(new Date(value));
}

function dateInRange(value: string, filters: ReportFilters) {
  const date = localDate(value);
  return (!filters.from || date >= filters.from) && (!filters.to || date <= filters.to);
}

function paymentLabel(value: string) {
  return value.replaceAll("_", " ");
}

function settlementLabel(obligation: Obligation) {
  const settlement = obligation.settlement_status[0].toUpperCase() + obligation.settlement_status.slice(1);
  return obligation.timing_status === "overdue" && BigInt(obligation.remaining_minor) > BigInt(0)
    ? `${settlement} · Overdue`
    : `${settlement} · ${obligation.timing_status}`;
}

async function loadObligations(supabase: StaffSupabase, filters: ReportFilters, outstandingOnly = false) {
  if (!filters.cycleId) throw new ReportRequestError("Select a contribution cycle before viewing this report.");
  let base = supabase.from("obligation_balances").select(obligationColumns)
    .eq("cycle_id", filters.cycleId)
    .order("contribution_date", { ascending: false })
    .order("participant_name")
    .order("obligation_id");
  if (filters.participantId) base = base.eq("participant_id", filters.participantId);
  if (filters.from) base = base.gte("contribution_date", filters.from);
  if (filters.to) base = base.lte("contribution_date", filters.to);
  if (outstandingOnly) base = base.gt("remaining_minor", 0);
  if (filters.status === "paid" || filters.status === "partial" || filters.status === "unpaid") {
    base = base.eq("settlement_status", filters.status);
  } else if (filters.status === "due" || filters.status === "overdue" || filters.status === "future") {
    base = base.eq("timing_status", filters.status);
  }
  return readPages<Obligation>(
    (start, end) => base.range(start, end) as PromiseLike<PageResult<Obligation>>,
    "Unable to load contribution obligations.",
  );
}

function paymentDateBound(date: string, exclusive = false) {
  return `${exclusive ? shiftIsoDate(date, 1) : date}T00:00:00+01:00`;
}

async function loadPayments(supabase: StaffSupabase, filters: ReportFilters) {
  if (!filters.cycleId) throw new ReportRequestError("Select a contribution cycle before viewing this report.");
  let base = supabase.from("payment_history").select(paymentColumns)
    .eq("cycle_id", filters.cycleId)
    .eq("verification_status", "approved")
    .order("received_at", { ascending: false })
    .order("id");
  if (filters.participantId) base = base.eq("participant_id", filters.participantId);
  if (filters.method) base = base.eq("payment_method", filters.method);
  if (filters.status === "reversed") base = base.eq("is_reversed", true);
  if (filters.from || filters.to) {
    const range = (column: "received_at" | "reversed_at") => {
      const parts: string[] = [];
      if (filters.from) parts.push(`${column}.gte.${paymentDateBound(filters.from)}`);
      if (filters.to) parts.push(`${column}.lt.${paymentDateBound(filters.to, true)}`);
      return `and(${parts.join(",")})`;
    };
    base = base.or(`${range("received_at")},${range("reversed_at")}`);
  }
  return readPages<Payment>(
    (start, end) => base.range(start, end) as PromiseLike<PageResult<Payment>>,
    "Unable to load payment transactions.",
  );
}

function paymentEvents(payments: Payment[], filters: ReportFilters): PaymentEvent[] {
  const events: PaymentEvent[] = [];
  for (const payment of payments) {
    if (filters.status !== "reversed" && dateInRange(payment.received_at, filters)) {
      events.push({
        payment,
        date: localDate(payment.received_at),
        timestamp: payment.received_at,
        amountMinor: BigInt(payment.amount_minor),
        kind: "Receipt",
      });
    }
    if (filters.status !== "received" && payment.is_reversed && payment.reversed_at && dateInRange(payment.reversed_at, filters)) {
      events.push({
        payment,
        date: localDate(payment.reversed_at),
        timestamp: payment.reversed_at,
        amountMinor: -BigInt(payment.amount_minor),
        kind: "Reversal",
      });
    }
  }
  return events.sort((left, right) => right.timestamp.localeCompare(left.timestamp));
}

function emptySummary() {
  return { expectedMinor: BigInt(0), receivedMinor: BigInt(0), balanceMinor: BigInt(0), recordCount: 0 };
}

function finishReport(title: string, rows: ReportRow[], totals: ReturnType<typeof emptySummary>, note: string, includeObligationTotals = true): ReportData {
  if (rows.length > MAX_REPORT_ROWS) {
    throw new ReportRequestError("This report exceeds the 1,000-row export limit. Narrow the date range or filters.", 413);
  }
  return {
    title,
    rows,
    summary: {
      expectedMinor: includeObligationTotals ? totals.expectedMinor.toString() : null,
      receivedMinor: totals.receivedMinor.toString(),
      balanceMinor: includeObligationTotals ? totals.balanceMinor.toString() : null,
      recordCount: rows.length,
    },
    note,
  };
}

function eventRow(event: PaymentEvent): ReportRow {
  const payment = event.payment;
  return {
    date: localDateTime(event.timestamp),
    cycle: payment.cycle_name,
    participant: `${payment.participant_name} (${payment.participant_code})`,
    details: `${event.kind} for contribution ${payment.contribution_date} · received ${localDateTime(payment.received_at)} · recorded ${localDateTime(payment.recorded_at)}${event.kind === "Reversal" && payment.reversal_reason ? ` · ${payment.reversal_reason}` : ""}`,
    expected: formatNairaFromMinorUnits(payment.expected_amount_minor),
    received: formatNairaFromMinorUnits(event.amountMinor.toString()),
    balance: "",
    status: event.kind,
    method: paymentLabel(payment.payment_method),
    reference: payment.payment_reference ?? "",
  };
}

function paymentReportRows(events: PaymentEvent[], filters: ReportFilters, cycleName: string) {
  const totals = emptySummary();
  totals.receivedMinor = events.reduce((sum, event) => sum + event.amountMinor, BigInt(0));
  if (filters.report === "transaction_history") {
    const rows = events.map(eventRow);
    return { rows, totals };
  }

  type Period = { date: string; cycle: string; amount: bigint; count: number };
  const periods = new Map<string, Period>();
  const view = filters.report === "daily_collection" ? "daily" : filters.report === "weekly_collection" ? "weekly" : "monthly";
  for (const event of events) {
    const range = calendarDateRange(event.date, view);
    const bucket = view === "monthly" ? event.date.slice(0, 7) : range.start;
    const key = `${event.payment.cycle_id}|${bucket}`;
    const period = periods.get(key) ?? { date: bucket, cycle: cycleName, amount: BigInt(0), count: 0 };
    period.amount += event.amountMinor;
    period.count += 1;
    periods.set(key, period);
  }
  if (filters.from && filters.to) {
    let bucket: string;
    let finalBucket: string;
    let increment: (value: string) => string;
    if (view === "daily") {
      bucket = filters.from;
      finalBucket = filters.to;
      increment = value => shiftIsoDate(value, 1);
    } else if (view === "weekly") {
      bucket = calendarDateRange(filters.from, "weekly").start;
      finalBucket = calendarDateRange(filters.to, "weekly").start;
      increment = value => shiftIsoDate(value, 7);
    } else {
      const start = calendarDateRange(filters.from, "monthly").start;
      const end = calendarDateRange(filters.to, "monthly").start;
      bucket = start;
      finalBucket = end;
      increment = value => shiftIsoMonth(value, 1);
    }
    let periodCount = 0;
    while (bucket <= finalBucket) {
      const keyBucket = view === "monthly" ? bucket.slice(0, 7) : bucket;
      const key = `${filters.cycleId}|${keyBucket}`;
      if (!periods.has(key)) periods.set(key, { date: keyBucket, cycle: cycleName, amount: BigInt(0), count: 0 });
      bucket = increment(bucket);
      periodCount += 1;
      if (periodCount > MAX_REPORT_ROWS) {
        throw new ReportRequestError("This date range contains more than 1,000 reporting periods. Narrow the date range.", 413);
      }
    }
  }
  const rows = [...periods.values()]
    .sort((left, right) => right.date.localeCompare(left.date))
    .map(period => {
      const date = view === "weekly"
        ? `${formatIsoDate(period.date)} – ${formatIsoDate(calendarDateRange(period.date, "weekly").end)}`
        : view === "monthly"
          ? period.date
          : formatIsoDate(period.date);
      return {
        date,
        cycle: period.cycle,
        participant: filters.participantId ? events.find(event => event.payment.participant_id === filters.participantId)?.payment.participant_name ?? "Selected participant" : "All participants",
        details: `${period.count} receipt / reversal events`,
        expected: "",
        received: formatNairaFromMinorUnits(period.amount.toString()),
        balance: "",
        status: "Net activity",
        method: filters.method ? paymentLabel(filters.method) : "All methods",
        reference: "",
      };
    });
  return { rows, totals };
}

function obligationStatusForReport(obligation: Obligation) {
  return settlementLabel(obligation);
}

function outstandingRows(obligations: Obligation[]) {
  const totals = emptySummary();
  totals.expectedMinor = obligations.reduce((sum, item) => sum + BigInt(item.expected_amount_minor), BigInt(0));
  totals.receivedMinor = obligations.reduce((sum, item) => sum + BigInt(item.net_paid_minor), BigInt(0));
  totals.balanceMinor = obligations.reduce((sum, item) => sum + BigInt(item.remaining_minor), BigInt(0));
  const rows = obligations.map(item => ({
    date: item.contribution_date,
    cycle: item.cycle_name,
    participant: `${item.participant_name} (${item.participant_code})`,
    details: `Expected ${formatNairaFromMinorUnits(item.expected_amount_minor)}`,
    expected: formatNairaFromMinorUnits(item.expected_amount_minor),
    received: formatNairaFromMinorUnits(item.net_paid_minor),
    balance: formatNairaFromMinorUnits(item.remaining_minor),
    status: obligationStatusForReport(item),
    method: "",
    reference: item.obligation_id,
  }));
  return { rows, totals };
}

async function participantStatement(supabase: StaffSupabase, filters: ReportFilters) {
  if (!filters.participantId) throw new ReportRequestError("Select a participant for an individual statement.");
  if (!filters.cycleId) throw new ReportRequestError("Select a contribution cycle before viewing this report.");
  const obligations = await loadObligations(supabase, filters);
  const totals = emptySummary();
  totals.expectedMinor = obligations.reduce((sum, item) => sum + BigInt(item.expected_amount_minor), BigInt(0));
  totals.receivedMinor = obligations.reduce((sum, item) => sum + BigInt(item.net_paid_minor), BigInt(0));
  totals.balanceMinor = obligations.reduce((sum, item) => sum + BigInt(item.remaining_minor), BigInt(0));

  let payments: Payment[] = [];
  if (obligations.length > 0) {
    const base = supabase.from("payment_history").select(paymentColumns)
      .eq("cycle_id", filters.cycleId)
      .eq("participant_id", filters.participantId)
      .eq("verification_status", "approved")
      .order("received_at", { ascending: false })
      .order("id");
    const methodQuery = filters.method ? base.eq("payment_method", filters.method) : base;
    payments = await readPages<Payment>(
      (start, end) => methodQuery.range(start, end) as PromiseLike<PageResult<Payment>>,
      "Unable to load participant payment history.",
    );
  }
  const obligationIds = new Set(obligations.map(item => item.obligation_id));
  const eventsByObligation = new Map<string, PaymentEvent[]>();
  for (const event of paymentEvents(payments, { ...filters, from: undefined, to: undefined })) {
    if (!obligationIds.has(event.payment.obligation_id)) continue;
    const events = eventsByObligation.get(event.payment.obligation_id) ?? [];
    events.push(event);
    eventsByObligation.set(event.payment.obligation_id, events);
  }

  const rows: ReportRow[] = [];
  for (const obligation of obligations) {
    const events = eventsByObligation.get(obligation.obligation_id) ?? [];
    if (events.length === 0) {
      rows.push({
        date: obligation.contribution_date,
        cycle: obligation.cycle_name,
        participant: `${obligation.participant_name} (${obligation.participant_code})`,
        details: filters.method ? `No ${paymentLabel(filters.method)} payment found` : "No payment recorded",
        expected: formatNairaFromMinorUnits(obligation.expected_amount_minor),
        received: formatNairaFromMinorUnits(filters.method ? 0 : obligation.net_paid_minor),
        balance: formatNairaFromMinorUnits(obligation.remaining_minor),
        status: obligationStatusForReport(obligation),
        method: "",
        reference: "",
      });
      continue;
    }
    for (const event of events) {
      rows.push({
        ...eventRow(event),
        balance: formatNairaFromMinorUnits(obligation.remaining_minor),
        status: `${event.kind} · ${obligationStatusForReport(obligation)}`,
      });
    }
  }
  return finishReport(reportTitles.participant_statement, rows, { ...totals, recordCount: rows.length }, filters.method
    ? "Balances reflect all approved payment methods; the method filter narrows the displayed payment history."
    : "Contribution coverage is filtered by contribution date. Reversals remain separate dated history entries.");
}

async function cycleSummary(supabase: StaffSupabase, filters: ReportFilters) {
  const obligations = await loadObligations(supabase, filters);
  const totals = emptySummary();
  const groups = new Map<string, { firstDate: string; lastDate: string; cycle: string; name: string; code: string; expected: bigint; received: bigint; balance: bigint; paid: number; partial: number; unpaid: number; overdue: number }>();
  for (const item of obligations) {
    totals.expectedMinor += BigInt(item.expected_amount_minor);
    totals.receivedMinor += BigInt(item.net_paid_minor);
    totals.balanceMinor += BigInt(item.remaining_minor);
    const group = groups.get(item.participant_id) ?? {
      firstDate: item.contribution_date,
      lastDate: item.contribution_date,
      cycle: item.cycle_name,
      name: item.participant_name,
      code: item.participant_code,
      expected: BigInt(0),
      received: BigInt(0),
      balance: BigInt(0),
      paid: 0,
      partial: 0,
      unpaid: 0,
      overdue: 0,
    };
    group.firstDate = item.contribution_date < group.firstDate ? item.contribution_date : group.firstDate;
    group.lastDate = item.contribution_date > group.lastDate ? item.contribution_date : group.lastDate;
    group.expected += BigInt(item.expected_amount_minor);
    group.received += BigInt(item.net_paid_minor);
    group.balance += BigInt(item.remaining_minor);
    if (item.settlement_status === "paid") group.paid += 1;
    if (item.settlement_status === "partial") group.partial += 1;
    if (item.settlement_status === "unpaid") group.unpaid += 1;
    if (item.timing_status === "overdue") group.overdue += 1;
    groups.set(item.participant_id, group);
  }
  const rows = [...groups.values()].sort((left, right) => left.name.localeCompare(right.name)).map(group => ({
    date: group.firstDate === group.lastDate ? group.firstDate : `${group.firstDate} – ${group.lastDate}`,
    cycle: group.cycle,
    participant: `${group.name} (${group.code})`,
    details: `${group.paid} paid · ${group.partial} partial · ${group.unpaid} unpaid · ${group.overdue} overdue periods`,
    expected: formatNairaFromMinorUnits(group.expected.toString()),
    received: formatNairaFromMinorUnits(group.received.toString()),
    balance: formatNairaFromMinorUnits(group.balance.toString()),
    status: group.balance === BigInt(0) ? "Settled" : group.overdue > 0 ? "Overdue balance" : "Outstanding",
    method: "",
    reference: "",
  }));
  return finishReport(reportTitles.cycle_report, rows, totals, "Totals are grouped by participant for the selected cycle and contribution-date range.");
}

export async function loadReportData(supabase: StaffSupabase, filters: ReportFilters): Promise<ReportData> {
  if (!filters.cycleId) throw new ReportRequestError("Select a contribution cycle before viewing this report.");
  if (filters.method && !isPaymentReport(filters.report) && filters.report !== "participant_statement") {
    throw new ReportRequestError("Payment method filtering is available for payment activity and participant statements.");
  }
  const { data: cycle, error: cycleError } = await supabase.from("contribution_cycles").select("id, name")
    .eq("id", filters.cycleId)
    .in("status", ["active", "completed", "cancelled"])
    .maybeSingle();
  if (cycleError) throw new Error("Unable to load the selected contribution cycle.");
  if (!cycle) throw new ReportRequestError("The selected cycle is unavailable. Choose an active or historical cycle.", 404);
  if (isPaymentReport(filters.report)) {
    if (filters.status && filters.status !== "received" && filters.status !== "reversed") {
      throw new ReportRequestError("Choose Received or Reversed for the payment status filter.");
    }
    const events = paymentEvents(await loadPayments(supabase, filters), filters);
    const { rows, totals } = paymentReportRows(events, filters, cycle.name);
    return finishReport(reportTitles[filters.report], rows, totals, "Collection dates use received-at and reversal timestamps in Africa/Lagos time.", false);
  }
  if (filters.status && filters.status !== "paid" && filters.status !== "partial" && filters.status !== "unpaid" && filters.status !== "due" && filters.status !== "overdue" && filters.status !== "future") {
    throw new ReportRequestError("Choose a contribution status for this report.");
  }
  if (filters.report === "participant_statement") {
    return participantStatement(supabase, filters);
  }
  if (filters.report === "outstanding_payments") {
    const rows = await loadObligations(supabase, filters, true);
    const result = outstandingRows(rows);
    return finishReport(reportTitles.outstanding_payments, result.rows, result.totals, "Outstanding balances are based on contribution dates and current obligation balances.");
  }
  if (filters.report === "cycle_report") return cycleSummary(supabase, filters);
  throw new ReportRequestError("This report type is not supported.");
}
