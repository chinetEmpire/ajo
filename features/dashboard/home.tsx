import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, ChartNoAxesCombined, Check, CircleHelp, Minus, Plus, UsersRound, X } from "lucide-react";
import { formatNairaFromMinorUnits } from "@/lib/money";

type Amount = number | string;
export type DashboardCycle = {
  cycle_id: string;
  cycle_name: string;
  frequency: "daily" | "weekly" | "monthly";
  start_date: string;
  end_date: string;
  contribution_amount_minor: Amount;
  participant_count: number;
  expected_total_minor: Amount;
  net_collected_minor: Amount;
  remaining_minor: Amount;
  overdue_minor: Amount;
  today_expected_minor: Amount;
  today_net_received_minor: Amount;
  today_paid_count: number;
  today_partial_count: number;
  today_unpaid_count: number;
};
type RecentPayment = {
  id: string;
  participant_name: string;
  amount_minor: Amount;
  received_at: string;
  is_reversed: boolean;
};
type TrendPoint = { activity_date: string; net_amount_minor: Amount };
type OutstandingParticipant = {
  participant_id: string;
  participant_name: string;
  participant_code: string;
  overdue_minor: Amount;
};

const previewCycle = {
  cycle_id: "preview",
  cycle_name: "August contribution",
  frequency: "daily" as const,
  start_date: "2026-08-01",
  end_date: "2026-08-30",
  contribution_amount_minor: 100000,
  participant_count: 20,
  expected_total_minor: 60000000,
  net_collected_minor: 21450000,
  remaining_minor: 38550000,
  overdue_minor: 9000000,
  today_expected_minor: 2000000,
  today_net_received_minor: 1650000,
  today_paid_count: 16,
  today_partial_count: 1,
  today_unpaid_count: 3,
};
const previewTrend: TrendPoint[] = [17000, 19000, 18000, 20000, 17000, 19000, 16500].map((amount, index) => ({
  activity_date: `2026-08-${String(index + 6).padStart(2, "0")}`,
  net_amount_minor: amount * 100,
}));
const previewPayments: RecentPayment[] = [
  { id: "1", participant_name: "Amaka Okafor", amount_minor: 100000, received_at: "2026-08-12T09:42:00+01:00", is_reversed: false },
  { id: "2", participant_name: "Tunde Bakare", amount_minor: 100000, received_at: "2026-08-12T09:36:00+01:00", is_reversed: false },
  { id: "3", participant_name: "Chidinma Eze", amount_minor: 50000, received_at: "2026-08-12T09:21:00+01:00", is_reversed: false },
];

function money(value: Amount) {
  return formatNairaFromMinorUnits(value);
}

function percent(numerator: Amount, denominator: Amount) {
  const total = BigInt(denominator);
  if (total <= BigInt(0)) return 0;
  const value = Number(BigInt(numerator) * BigInt(10000) / total) / 100;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function chartHeight(value: Amount, maximum: bigint) {
  const amount = BigInt(value);
  const absolute = amount < BigInt(0) ? -amount : amount;
  return maximum === BigInt(0) ? 0 : Math.min(48, Number(absolute * BigInt(4800) / maximum) / 100);
}

function displayTime(value: string) {
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(new Date(value));
}

export function HomeDashboard({
  preview,
  today,
  cycles,
  selectedCycleId,
  registeredParticipants,
  recentPayments,
  trend,
  outstanding,
}: {
  preview: boolean;
  today: string;
  cycles: DashboardCycle[];
  selectedCycleId: string;
  registeredParticipants: number;
  recentPayments: RecentPayment[];
  trend: TrendPoint[];
  outstanding: OutstandingParticipant[];
}) {
  const cycle = preview ? previewCycle : cycles.find(item => item.cycle_id === selectedCycleId);
  const payments = preview ? previewPayments : recentPayments;
  const trendPoints = preview ? previewTrend : trend;
  const progress = cycle ? percent(cycle.net_collected_minor, cycle.expected_total_minor) : 0;
  const maxTrend = trendPoints.reduce((maximum, item) => {
    const amount = BigInt(item.net_amount_minor);
    const absolute = amount < BigInt(0) ? -amount : amount;
    return absolute > maximum ? absolute : maximum;
  }, BigInt(0));
  const trendLabel = trendPoints.map(item => `${item.activity_date}: ${money(item.net_amount_minor)}`).join("; ");

  return <>
    {preview && <div className="preview-notice"><span><span className="status-dot" /> Sample workspace <span className="notice-detail">· Sample data, not live financial records</span></span><Link href="/login">Sign in <ArrowUpRight size={14} /></Link></div>}
    <div className="page-heading"><p className="eyebrow"><span className="status-dot" />{preview ? "SAMPLE CONTRIBUTION DATA" : today}</p><h1>Contribution overview</h1><p>Every contribution. One clear view.</p></div>
    {!preview && cycles.length > 0 && <form className="dashboard-cycle-filter" action="/" method="get">
      <label>Active cycle<select name="cycle" defaultValue={selectedCycleId}>{cycles.map(item => <option value={item.cycle_id} key={item.cycle_id}>{item.cycle_name}</option>)}</select></label>
      <button className="button secondary" type="submit">View cycle</button>
    </form>}
    {!preview && !cycle ? <section className="panel empty-state">
      <span className="empty-icon"><CircleHelp size={30} /></span><h2>No active cycle yet</h2>
      <p>Activate a contribution cycle to see live collection totals, daily monitoring, and participant balances here.</p>
      <Link href="/cycles" className="button primary">Manage cycles</Link>
    </section> : cycle && <>
      <div className="dashboard-grid"><div className="main-column">
        <section className="cycle-card" aria-labelledby="cycle-title"><div className="rings" aria-hidden="true" /><div className="cycle-top"><h2 id="cycle-title">{cycle.cycle_name.toUpperCase()}</h2><span className="day-pill">{cycle.frequency} · {cycle.start_date}–{cycle.end_date}</span></div>
          <p className="hero-amount">{money(cycle.net_collected_minor)}</p><p className="hero-caption">net collected of {money(cycle.expected_total_minor)} expected</p>
          <div className="progress-caption"><span>Cycle coverage</span><strong>{progress}%</strong></div><div className="progress-track" role="progressbar" aria-label="Cycle coverage" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }} /></div>
          <dl className="cycle-stats"><div><dt>Participants in cycle</dt><dd>{cycle.participant_count}</dd></div><div><dt>Per contribution</dt><dd>{money(cycle.contribution_amount_minor)}</dd></div><div><dt>Schedule</dt><dd>{cycle.start_date}–{cycle.end_date}</dd></div></dl>
        </section>
        <div className="quick-actions"><Link href="/record" className="button primary"><Plus size={23} /> Record payment</Link><Link href="/reports" className="button secondary"><ChartNoAxesCombined size={23} /> Reports</Link></div>
        <section className="panel today-card"><div className="section-heading"><h2>Today’s obligations</h2><Link href={`/calendar?cycle=${cycle.cycle_id}`} >View details <ArrowUpRight size={17} /></Link></div>
          <p className="today-total"><strong>{money(cycle.today_net_received_minor)}</strong> <span>net receipts / adjustments today</span></p>
          <p className="small muted">Today’s expected obligations: {money(cycle.today_expected_minor)}. Coverage may include earlier prepayments.</p>
          <div className="payment-segments" aria-label={`${cycle.today_paid_count} paid, ${cycle.today_partial_count} partial, ${cycle.today_unpaid_count} unpaid`}>
            {cycle.today_paid_count + cycle.today_partial_count + cycle.today_unpaid_count === 0
              ? <span className="empty-segment" />
              : <><span style={{ flex: cycle.today_paid_count }} /><span style={{ flex: cycle.today_partial_count }} /><span style={{ flex: cycle.today_unpaid_count }} /></>}
          </div>
          <div className="status-grid">{[{ label: "Paid", value: cycle.today_paid_count, icon: Check, cls: "paid" }, { label: "Partial", value: cycle.today_partial_count, icon: Minus, cls: "partial" }, { label: "Unpaid", value: cycle.today_unpaid_count, icon: X, cls: "missed" }].map(({ label, value, icon: Icon, cls }) => <div className={`status-box ${cls}`} key={label}><span><Icon size={18} />{label}</span><strong>{value}</strong></div>)}</div>
        </section>
        <section className="panel trend-card"><div className="section-heading"><h2>Collection activity</h2><span className="small muted">Last 7 days</span></div>
          <div className="chart-caption"><span>Receipts less reversals, in cycle timezone</span><span className="chart-legend">Net activity</span></div>
          <div className="chart" role="img" aria-label={`Net receipt activity for the last seven days: ${trendLabel || "no collections"}`}><div className="chart-labels"><span>+</span><span>0</span><span>−</span></div>
            <div className="plot trend-plot"><div className="trend-zero-line" /><div className="bars">{trendPoints.map(point => {
              const isNegative = BigInt(point.net_amount_minor) < BigInt(0);
              return <div className="bar-column trend-bar-column" key={point.activity_date}>
                <div className={`bar trend-bar ${isNegative ? "negative" : ""} ${point.activity_date === today ? "current" : ""}`}
                  style={{ height: `${chartHeight(point.net_amount_minor, maxTrend)}%` }}
                  title={`${point.activity_date}: ${money(point.net_amount_minor)}`} />
                <span>{point.activity_date.slice(-2)}</span>
              </div>;
            })}</div></div>
          </div>
          <p className="chart-note"><span className="status-dot" />Reversals appear on their reversal date rather than erasing past receipts.</p>
        </section>
      </div><aside className="side-column">
        <section className="panel coverage-panel"><div className="section-heading"><h2>Cycle at a glance</h2><UsersRound size={20} className="muted" /></div><div className="coverage-visual" role="img" aria-label={`${progress}% of expected contributions collected`}><svg viewBox="0 0 200 200" aria-hidden="true"><circle className="coverage-track" cx="100" cy="100" r="78" /><circle className="coverage-fill" cx="100" cy="100" r="78" pathLength="100" strokeDasharray={`${progress} 100`} /></svg><div><strong>{progress}%</strong><span>collected</span></div></div><dl className="summary-list"><div><dt>Registered participants</dt><dd>{preview ? previewCycle.participant_count : registeredParticipants}</dd></div><div><dt>Expected</dt><dd>{money(cycle.expected_total_minor)}</dd></div><div><dt>Net collected</dt><dd className="green">{money(cycle.net_collected_minor)}</dd></div><div><dt>Remaining</dt><dd>{money(cycle.remaining_minor)}</dd></div><div><dt>Overdue</dt><dd>{money(cycle.overdue_minor)}</dd></div></dl><Link className="panel-link" href="/cycles">Manage contribution cycles <ArrowUpRight size={16} /></Link></section>
        <section className="panel"><div className="section-heading"><h2>Overdue participants</h2><span className="live-dot">{preview ? "Sample" : outstanding.length}</span></div>
          {preview ? <p className="empty-text">Connect a workspace to view live balances.</p> : outstanding.length === 0 ? <p className="empty-text">No outstanding balances in this cycle.</p> :
            outstanding.map(person => <Link className="outstanding-row" href={`/members/${person.participant_id}`} key={person.participant_id}>
              <span><strong>{person.participant_name}</strong><small>{person.participant_code}</small></span><b>{money(person.overdue_minor)}</b>
            </Link>)}
          <Link className="panel-link" href="/members">View all participants <ArrowUpRight size={16} /></Link>
        </section>
        <section className="panel"><div className="section-heading"><h2>Recent activity</h2><span className="live-dot">{payments.length} recent</span></div>
          {payments.length === 0 ? <p className="empty-text">Recorded payments will appear here.</p> : <div className="activity-list">{payments.map(payment => <div className="activity" key={payment.id}>
            <span className="activity-icon"><ArrowDownLeft size={20} /></span><div><strong>{payment.participant_name}{payment.is_reversed ? " · Reversed" : ""}</strong><small>{displayTime(payment.received_at)}</small></div><b>{money(payment.amount_minor)}</b>
          </div>)}</div>}
          <Link className="panel-link" href="/record">View payment history <ArrowUpRight size={16} /></Link>
        </section>
        <section className="gentle-card"><span className="mini-label">BUILT FOR EVERYDAY PROGRESS</span><h2>Small steps.<br />Shared goals.</h2><p>A clear view of every contribution, so you can focus on moving forward together.</p><span className="decorative-layers" aria-hidden="true">↗</span></section>
      </aside></div>
    </>}
    <footer className="page-footer">tallyday <span>·</span> A little every day. A better tomorrow.</footer>
  </>;
}
