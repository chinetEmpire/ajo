import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Suspense } from "react";
import { io } from "next/cache";
import { requireStaff } from "@/lib/auth/session";
import { calendarDateRange, formatIsoDate, getLagosDate, isIsoDate, shiftIsoDate, shiftIsoMonth } from "@/lib/dates";
import { formatNairaFromMinorUnits } from "@/lib/money";
import { supabaseConfig } from "@/lib/supabase/config";

type View = "daily" | "weekly" | "monthly";
type SearchParams = Promise<{ cycle?: string; date?: string; view?: string }>;
type Cycle = { id: string; name: string };
type CalendarDay = {
  contribution_date: string;
  obligation_count: number;
  participant_count: number;
  expected_minor: number | string;
  covered_minor: number | string;
  remaining_minor: number | string;
  paid_count: number;
  partial_count: number;
  unpaid_count: number;
  overdue_count: number;
};
type Obligation = {
  obligation_id: string;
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
  amount_minor: number | string;
  payment_method: string;
  received_at: string;
  recorded_at: string;
  is_reversed: boolean;
  reversal_reason: string | null;
};
type Proof = { id: string; payment_id: string; object_path: string; original_file_name: string };
type DailyActivity = { activity_date: string; net_amount_minor: number | string; transaction_count: number };

function paymentTime(value: string) {
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(new Date(value));
}

function sum(rows: Array<CalendarDay | Obligation>, key: "expected_minor" | "covered_minor" | "remaining_minor") {
  return rows.reduce((amount, row) => {
    const value = "expected_minor" in row
      ? row[key]
      : key === "expected_minor" ? row.expected_amount_minor : key === "covered_minor" ? row.net_paid_minor : row.remaining_minor;
    return amount + BigInt(value);
  }, BigInt(0)).toString();
}

async function CalendarWorkspace({ searchParams }: { searchParams: SearchParams }) {
  await io();
  const { supabase, profile } = await requireStaff();
  const params = await searchParams;
  const view: View = params.view === "weekly" || params.view === "monthly" ? params.view : "daily";
  const { data: cycleData, error: cycleError } = await supabase.from("contribution_cycles")
    .select("id, name")
    .in("status", ["active", "completed", "cancelled"])
    .order("name");
  if (cycleError) throw new Error("Unable to load contribution cycles.");
  const cycles = (cycleData ?? []) as Cycle[];
  const cycle = cycles.find(item => item.id === params.cycle) ?? cycles[0];
  const selectedDate = params.date && isIsoDate(params.date) ? params.date : getLagosDate();

  if (!cycle) {
    return <section className="panel empty-state"><span className="empty-icon"><CalendarDays size={30} /></span><h2>No cycle history yet</h2><p>Activate a contribution cycle before monitoring daily obligations.</p><Link className="button primary" href="/cycles">Manage cycles</Link></section>;
  }

  const range = calendarDateRange(selectedDate, view);
  const [{ data: dayData, error: dayError }, { data: activityData, error: activityError }] = await Promise.all([
    supabase.from("cycle_calendar_days")
      .select("contribution_date, obligation_count, participant_count, expected_minor, covered_minor, remaining_minor, paid_count, partial_count, unpaid_count, overdue_count")
      .eq("cycle_id", cycle.id)
      .gte("contribution_date", range.start)
      .lte("contribution_date", range.end)
      .order("contribution_date"),
    supabase.from("cycle_daily_collections")
      .select("activity_date, net_amount_minor, transaction_count")
      .eq("cycle_id", cycle.id)
      .gte("activity_date", range.start)
      .lte("activity_date", range.end)
      .order("activity_date"),
  ]);
  if (dayError || activityError) throw new Error("Unable to load calendar totals.");
  const days = (dayData ?? []) as CalendarDay[];
  const activity = (activityData ?? []) as DailyActivity[];

  let obligations: Obligation[] = [];
  let payments: Payment[] = [];
  let proofs: Array<Proof & { signed_url: string }> = [];
  if (view === "daily") {
    const { data, error } = await supabase.from("obligation_balances")
      .select("obligation_id, participant_id, participant_name, participant_code, contribution_date, expected_amount_minor, net_paid_minor, remaining_minor, settlement_status, timing_status")
      .eq("cycle_id", cycle.id)
      .eq("contribution_date", selectedDate)
      .order("participant_name");
    if (error) throw new Error("Unable to load daily obligations.");
    obligations = (data ?? []) as Obligation[];
    const obligationIds = obligations.map(item => item.obligation_id);
    if (obligationIds.length > 0) {
      const { data: paymentData, error: paymentError } = await supabase.from("payment_history")
        .select("id, obligation_id, amount_minor, payment_method, received_at, recorded_at, is_reversed, reversal_reason")
        .in("obligation_id", obligationIds)
        .order("received_at", { ascending: false })
        .limit(2000);
      if (paymentError) throw new Error("Unable to load payment history for this date.");
      payments = (paymentData ?? []) as Payment[];
    }

    if (profile.role !== "viewer" && payments.length > 0) {
      const { data: proofData, error: proofError } = await supabase.from("payment_proofs")
        .select("id, payment_id, object_path, original_file_name")
        .in("payment_id", payments.map(payment => payment.id));
      if (proofError) throw new Error("Unable to load payment evidence.");
      proofs = await Promise.all(((proofData ?? []) as Proof[]).map(async proof => {
        const { data: signed, error: signedError } = await supabase.storage.from("payment-proofs")
          .createSignedUrl(proof.object_path, 120);
        if (signedError || !signed?.signedUrl) throw new Error("Unable to create a secure receipt link.");
        return { ...proof, signed_url: signed.signedUrl };
      }));
    }
  }

  const totalActivity = activity.reduce((amount, item) => amount + BigInt(item.net_amount_minor), BigInt(0)).toString();
  const activityCount = activity.reduce((count, item) => count + item.transaction_count, 0);
  const previousDate = view === "weekly" ? shiftIsoDate(selectedDate, -7) : view === "monthly" ? shiftIsoMonth(range.start, -1) : shiftIsoDate(selectedDate, -1);
  const nextDate = view === "weekly" ? shiftIsoDate(selectedDate, 7) : view === "monthly" ? shiftIsoMonth(range.start, 1) : shiftIsoDate(selectedDate, 1);
  const rangeLabel = range.start === range.end ? formatIsoDate(range.start) : `${formatIsoDate(range.start)} – ${formatIsoDate(range.end)}`;

  return <>
    <section className="panel">
      <form className="monitoring-filters" action="/calendar" method="get">
        <label>Contribution cycle<select name="cycle" defaultValue={cycle.id}>{cycles.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
        <label>View<select name="view" defaultValue={view}><option value="daily">Daily</option><option value="weekly">Weekly (Monday–Sunday)</option><option value="monthly">Monthly</option></select></label>
        <label>Anchor date<input type="date" name="date" defaultValue={selectedDate} required /></label>
        <button className="button primary" type="submit">View period</button>
      </form>
      <div className="section-heading"><h2>{cycle.name}</h2><span className="phase-pill">{rangeLabel}</span></div>
      <div className="monitoring-summary">
        <span>Expected <strong>{formatNairaFromMinorUnits(sum(days, "expected_minor"))}</strong></span>
        <span>Credited to obligations <strong>{formatNairaFromMinorUnits(sum(days, "covered_minor"))}</strong></span>
        <span>Remaining <strong>{formatNairaFromMinorUnits(sum(days, "remaining_minor"))}</strong></span>
        <span>Net receipts / adjustments <strong>{formatNairaFromMinorUnits(totalActivity)}</strong> · {activityCount} entries</span>
      </div>
      <div className="monitoring-day-nav">
        <Link className="button secondary compact-button" href={`/calendar?cycle=${cycle.id}&date=${previousDate}&view=${view}`}><ChevronLeft size={17} /> Previous {view === "daily" ? "day" : view === "weekly" ? "week" : "month"}</Link>
        <Link className="button secondary compact-button" href={`/calendar?cycle=${cycle.id}&date=${nextDate}&view=${view}`}>Next {view === "daily" ? "day" : view === "weekly" ? "week" : "month"} <ChevronRight size={17} /></Link>
      </div>
      {view !== "daily" ? days.length === 0 ? <p className="empty-text">No obligations are scheduled in this {view}.</p> :
        <div className="calendar-days">
          {days.map(day => <Link className="calendar-day-row" href={`/calendar?cycle=${cycle.id}&date=${day.contribution_date}&view=daily`} key={day.contribution_date}>
            <strong>{formatIsoDate(day.contribution_date)}</strong>
            <span>Expected <b>{formatNairaFromMinorUnits(day.expected_minor)}</b></span>
            <span>Covered <b>{formatNairaFromMinorUnits(day.covered_minor)}</b></span>
            <span>Remaining <b>{formatNairaFromMinorUnits(day.remaining_minor)}</b></span>
            <small>{day.paid_count} paid · {day.partial_count} partial · {day.unpaid_count} unpaid · {day.overdue_count} overdue</small>
          </Link>)}
        </div> : obligations.length === 0 ? <p className="empty-text">No obligations are scheduled for this cycle date.</p> :
        obligations.map(obligation => {
          const obligationPayments = payments.filter(payment => payment.obligation_id === obligation.obligation_id);
          const status = obligation.settlement_status === "paid" ? "Paid" : obligation.settlement_status === "partial" ? "Partial" : "Unpaid";
          const statusClass = obligation.timing_status === "overdue" ? "status-overdue" : `status-${obligation.settlement_status}`;
          return <article className="monitoring-obligation" key={obligation.obligation_id}>
            <div className="monitoring-row">
              <div><strong>{obligation.participant_name}</strong><small>{obligation.participant_code}</small></div>
              <dl><dt>Expected</dt><dd>{formatNairaFromMinorUnits(obligation.expected_amount_minor)}</dd></dl>
              <dl><dt>Received</dt><dd>{formatNairaFromMinorUnits(obligation.net_paid_minor)}</dd></dl>
              <dl><dt>Balance</dt><dd>{formatNairaFromMinorUnits(obligation.remaining_minor)}</dd></dl>
              <dl><dt>Status</dt><dd><span className={`phase-pill ${statusClass}`}>{status} · {obligation.timing_status}</span></dd></dl>
            </div>
            {obligationPayments.length > 0 && <div className="monitoring-payments">{obligationPayments.map(payment => <div className="monitoring-payment" key={payment.id}>
              <span>{formatNairaFromMinorUnits(payment.amount_minor)} · {payment.payment_method.replace("_", " ")} · received {paymentTime(payment.received_at)}</span>
              {payment.is_reversed && <strong className="form-error">Reversed · {payment.reversal_reason}</strong>}
              <small>Recorded {paymentTime(payment.recorded_at)}{proofs.filter(proof => proof.payment_id === payment.id).map(proof => <span key={proof.id}> · <a className="receipt-inline-link" href={proof.signed_url} target="_blank" rel="noreferrer">View receipt: {proof.original_file_name}</a></span>)}</small>
            </div>)}</div>}
            {obligationPayments.length === 0 && <p className="small muted monitoring-no-payment">No payment recorded for this obligation.</p>}
          </article>;
        })}
    </section>
  </>;
}

export default function CalendarPage({ searchParams }: { searchParams: SearchParams }) {
  if (!supabaseConfig()) {
    return <>
      <div className="page-heading"><p className="eyebrow">YOUR SCHEDULE</p><h1>Contribution calendar</h1><p>Review obligations, receipts, and payment status by cycle date.</p></div>
      <section className="panel empty-state"><span className="empty-icon"><CalendarDays size={30} /></span><h2>Connect your workspace</h2><p>Your workspace is not available yet. Contact your administrator to view contribution activity.</p><Link className="button primary" href="/login">Go to sign in</Link></section>
    </>;
  }
  return <>
    <div className="page-heading"><p className="eyebrow">YOUR SCHEDULE</p><h1>Contribution calendar</h1><p>Review obligation coverage and receipt activity by cycle and date.</p></div>
    <Suspense fallback={<section className="panel loading-panel" role="status">Loading contribution calendar…</section>}>
      <CalendarWorkspace searchParams={searchParams} />
    </Suspense>
  </>;
}
