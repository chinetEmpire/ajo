import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { requireStaff } from "@/lib/auth/session";
import { formatIsoDate } from "@/lib/dates";
import { formatNairaFromMinorUnits } from "@/lib/money";
import { supabaseConfig } from "@/lib/supabase/config";
import { z } from "zod";

type Params = Promise<{ participantId: string }>;
type SearchParams = Promise<{ cycle?: string }>;
type Participant = {
  id: string;
  participant_code: string;
  full_name: string;
  phone: string;
  email: string | null;
  status: "active" | "inactive";
};
type CycleStatement = {
  cycle_id: string;
  cycle_name: string;
  cycle_status: string;
  cycle_frequency: "daily" | "weekly" | "monthly";
  start_date: string;
  end_date: string;
  obligation_count: number;
  expected_total_minor: number | string;
  net_collected_minor: number | string;
  remaining_minor: number | string;
  paid_count: number;
  partial_count: number;
  unpaid_count: number;
  overdue_count: number;
  overdue_minor: number | string;
  last_received_at: string | null;
};
type Obligation = {
  obligation_id: string;
  contribution_date: string;
  due_at: string;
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
  payment_reference: string | null;
  received_at: string;
  recorded_at: string;
  is_reversed: boolean;
  reversal_reason: string | null;
};
type Proof = { id: string; payment_id: string; object_path: string; original_file_name: string };

function paymentTime(value: string) {
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(new Date(value));
}

async function ParticipantStatementData({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  await io();
  const { supabase, profile } = await requireStaff();
  const [{ participantId }, query] = await Promise.all([params, searchParams]);
  const parsedParticipantId = z.uuid().safeParse(participantId);
  if (!parsedParticipantId.success) notFound();
  const [{ data: participantData, error: participantError }, { data: statementData, error: statementError }] = await Promise.all([
    supabase.from("participants")
      .select("id, participant_code, full_name, phone, email, status")
      .eq("id", parsedParticipantId.data)
      .maybeSingle(),
    supabase.from("participant_cycle_monitoring")
      .select("cycle_id, cycle_name, cycle_status, cycle_frequency, start_date, end_date, obligation_count, expected_total_minor, net_collected_minor, remaining_minor, paid_count, partial_count, unpaid_count, overdue_count, overdue_minor, last_received_at")
      .eq("participant_id", parsedParticipantId.data)
      .order("start_date", { ascending: false }),
  ]);
  if (participantError || statementError) throw new Error("Unable to load the participant statement.");
  if (!participantData) notFound();

  const participant = participantData as Participant;
  const statements = (statementData ?? []) as CycleStatement[];
  const selected = statements.find(item => item.cycle_id === query.cycle) ?? statements[0];
  let obligations: Obligation[] = [];
  let payments: Payment[] = [];
  let proofs: Array<Proof & { signed_url: string }> = [];
  if (selected) {
    const { data, error } = await supabase.from("obligation_balances")
      .select("obligation_id, contribution_date, due_at, expected_amount_minor, net_paid_minor, remaining_minor, settlement_status, timing_status")
      .eq("participant_id", parsedParticipantId.data)
      .eq("cycle_id", selected.cycle_id)
      .order("contribution_date", { ascending: false })
      .limit(2000);
    if (error) throw new Error("Unable to load participant obligations.");
    obligations = (data ?? []) as Obligation[];
    if (obligations.length > 0) {
      const { data: paymentData, error: paymentError } = await supabase.from("payment_history")
        .select("id, obligation_id, amount_minor, payment_method, payment_reference, received_at, recorded_at, is_reversed, reversal_reason")
        .in("obligation_id", obligations.map(item => item.obligation_id))
        .order("received_at", { ascending: false })
        .limit(2000);
      if (paymentError) throw new Error("Unable to load participant payment history.");
      payments = (paymentData ?? []) as Payment[];

      if (profile.role !== "viewer" && payments.length > 0) {
        const { data: proofData, error: proofError } = await supabase.from("payment_proofs")
          .select("id, payment_id, object_path, original_file_name")
          .in("payment_id", payments.map(payment => payment.id));
        if (proofError) throw new Error("Unable to load participant payment evidence.");
        proofs = await Promise.all(((proofData ?? []) as Proof[]).map(async proof => {
          const { data: signed, error: signedError } = await supabase.storage.from("payment-proofs")
            .createSignedUrl(proof.object_path, 120);
          if (signedError || !signed?.signedUrl) throw new Error("Unable to create a secure receipt link.");
          return { ...proof, signed_url: signed.signedUrl };
        }));
      }
    }
  }

  return <>
    <div className="page-heading"><p className="eyebrow">PARTICIPANT STATEMENT</p><h1>{participant.full_name}</h1><p>{participant.participant_code} · {participant.phone}{participant.email ? ` · ${participant.email}` : ""}</p></div>
    <div className="statement-header"><span className={`phase-pill ${participant.status === "inactive" ? "inactive-pill" : "cycle-status active"}`}>{participant.status}</span><Link className="button secondary compact-button" href="/members"><ArrowLeft size={17} /> Back to participants</Link></div>
    {statements.length === 0 ? <section className="panel empty-state"><h2>No contribution history yet</h2><p>This participant has not been enrolled in an activated cycle.</p><Link className="button secondary" href="/cycles">Manage cycles</Link></section> : <>
      <section className="panel">
        <form className="statement-filters" action={`/members/${participant.id}`} method="get">
          <label>Contribution cycle<select name="cycle" defaultValue={selected?.cycle_id}>{statements.map(item => <option value={item.cycle_id} key={item.cycle_id}>{item.cycle_name} · {item.cycle_status}</option>)}</select></label>
          <button className="button secondary" type="submit">View statement</button>
        </form>
        {selected && <>
          <div className="section-heading"><h2>{selected.cycle_name}</h2><span className="phase-pill">{selected.cycle_frequency} · {selected.cycle_status}</span></div>
          <p className="small muted">{selected.start_date} – {selected.end_date} · {selected.obligation_count} contribution periods</p>
          <dl className="statement-summary-grid">
            <div className="statement-metric"><dt>Total expected</dt><dd>{formatNairaFromMinorUnits(selected.expected_total_minor)}</dd></div>
            <div className="statement-metric"><dt>Net received</dt><dd>{formatNairaFromMinorUnits(selected.net_collected_minor)}</dd></div>
            <div className="statement-metric"><dt>Remaining</dt><dd>{formatNairaFromMinorUnits(selected.remaining_minor)}</dd></div>
            <div className="statement-metric"><dt>Overdue</dt><dd>{formatNairaFromMinorUnits(selected.overdue_minor)}</dd></div>
          </dl>
          <div className="monitoring-summary">
            <span>Paid periods <strong>{selected.paid_count}</strong></span>
            <span>Partial <strong>{selected.partial_count}</strong></span>
            <span>Unpaid <strong>{selected.unpaid_count}</strong></span>
            <span>Overdue <strong>{selected.overdue_count}</strong></span>
            {selected.last_received_at && <span>Last receipt <strong>{paymentTime(selected.last_received_at)}</strong></span>}
          </div>
          <div className="section-heading"><h2>Contribution history</h2><span className="live-dot">{obligations.length} periods</span></div>
          {obligations.length === 0 ? <p className="empty-text">No obligations were generated for this cycle.</p> :
            obligations.map(obligation => {
              const obligationPayments = payments.filter(payment => payment.obligation_id === obligation.obligation_id);
              const settlement = obligation.settlement_status === "paid" ? "Paid" : obligation.settlement_status === "partial" ? "Partial" : "Unpaid";
              return <article className="statement-obligation" key={obligation.obligation_id}>
                <div className="statement-obligation-heading"><strong>{formatIsoDate(obligation.contribution_date)} · {settlement} · {obligation.timing_status}</strong><span>{formatNairaFromMinorUnits(obligation.net_paid_minor)} / {formatNairaFromMinorUnits(obligation.expected_amount_minor)}</span></div>
                <p className="small muted">Due {paymentTime(obligation.due_at)} · Remaining {formatNairaFromMinorUnits(obligation.remaining_minor)}</p>
                {obligationPayments.map(payment => <div className="statement-payment" key={payment.id}>
                  <span>{formatNairaFromMinorUnits(payment.amount_minor)} · {payment.payment_method.replace("_", " ")}</span>
                  <span>{payment.is_reversed ? "Reversed" : "Approved"}</span>
                  <small>Received {paymentTime(payment.received_at)} · Recorded {paymentTime(payment.recorded_at)}{payment.payment_reference ? ` · Reference ${payment.payment_reference}` : ""}{payment.is_reversed && payment.reversal_reason ? ` · ${payment.reversal_reason}` : ""}
                    {proofs.filter(proof => proof.payment_id === payment.id).map(proof => <span key={proof.id}> · <a className="receipt-inline-link" href={proof.signed_url} target="_blank" rel="noreferrer">View receipt: {proof.original_file_name}</a></span>)}
                  </small>
                </div>)}
                {obligationPayments.length === 0 && <p className="small muted">No payment recorded.</p>}
              </article>;
            })}
        </>}
      </section>
    </>}
  </>;
}

export default function ParticipantStatement(props: {
  params: Params;
  searchParams: SearchParams;
}) {
  if (!supabaseConfig()) {
    return <section className="panel empty-state"><h2>Connect your workspace</h2><p>Your workspace is not available yet. Contact your administrator to view statements.</p><Link className="button primary" href="/login">Go to sign in</Link></section>;
  }
  return <Suspense fallback={<section className="panel loading-panel" role="status">Loading participant statement…</section>}>
    <ParticipantStatementData params={props.params} searchParams={props.searchParams} />
  </Suspense>;
}
