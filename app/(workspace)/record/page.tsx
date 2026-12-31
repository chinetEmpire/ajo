import { Suspense } from "react";
import Link from "next/link";
import { ArrowDownLeft } from "lucide-react";
import { io } from "next/cache";
import { PaymentRecorder, ReversePaymentForm, type PaymentObligation } from "@/features/payments/forms";
import { requireStaff } from "@/lib/auth/session";
import { formatNairaFromMinorUnits } from "@/lib/money";
import { supabaseConfig } from "@/lib/supabase/config";

type Cycle = { id: string; name: string };
type Payment = {
  id: string;
  obligation_id: string;
  amount_minor: number | string;
  payment_method: "bank_transfer" | "cash" | "other";
  payment_reference: string | null;
  remarks: string | null;
  received_at: string;
  recorded_at: string;
  contribution_date: string;
  expected_amount_minor: number | string;
  cycle_id: string;
  cycle_name: string;
  participant_id: string;
  participant_name: string;
  participant_code: string;
  is_reversed: boolean;
  reversal_reason: string | null;
  reversed_at: string | null;
};
type Proof = { id: string; payment_id: string; object_path: string; original_file_name: string };

function displayTime(value: string) {
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(new Date(value));
}

async function PaymentWorkspace() {
  if (!supabaseConfig()) {
    return <section className="panel empty-state"><h2>Connect your workspace</h2><p>Your workspace is not available yet. Contact your administrator before recording payments.</p><Link className="button primary" href="/login">Go to sign in</Link></section>;
  }

  await io();
  const { supabase, profile } = await requireStaff();
  const [{ data: cycleData, error: cycleError }, { data: obligationData, error: obligationError }, { data: paymentData, error: paymentError }] = await Promise.all([
    supabase.from("contribution_cycles").select("id, name").eq("status", "active").order("name"),
    supabase.from("obligation_balances").select("obligation_id, cycle_id, cycle_name, cycle_frequency, participant_name, participant_code, contribution_date, due_at, expected_amount_minor, net_paid_minor, remaining_minor, settlement_status, timing_status, cycle_status").eq("cycle_status", "active").gt("remaining_minor", 0).order("due_at").limit(1000),
    supabase.from("payment_history").select("id, obligation_id, amount_minor, payment_method, payment_reference, remarks, received_at, recorded_at, contribution_date, expected_amount_minor, cycle_id, cycle_name, participant_id, participant_name, participant_code, is_reversed, reversal_reason, reversed_at").order("recorded_at", { ascending: false }).limit(20),
  ]);
  if (cycleError || obligationError || paymentError) throw new Error("Unable to load payment records.");

  const obligations = (obligationData ?? []) as PaymentObligation[];
  const cycleIds = new Set(obligations.map(item => item.cycle_id));
  const cycles = ((cycleData ?? []) as Cycle[]).filter(cycle => cycleIds.has(cycle.id));
  const payments = (paymentData ?? []) as Payment[];
  const paymentIds = payments.map(payment => payment.id);
  let proofs: Array<Proof & { signed_url: string }> = [];
  if (profile.role !== "viewer" && paymentIds.length > 0) {
    const { data: proofData, error: proofError } = await supabase.from("payment_proofs")
      .select("id, payment_id, object_path, original_file_name")
      .in("payment_id", paymentIds);
    if (proofError) throw new Error("Unable to load payment receipts.");
    proofs = await Promise.all(((proofData ?? []) as Proof[]).map(async proof => {
      const { data, error } = await supabase.storage.from("payment-proofs")
        .createSignedUrl(proof.object_path, 120);
      if (error || !data?.signedUrl) throw new Error("Unable to create a secure receipt link.");
      return { ...proof, signed_url: data.signedUrl };
    }));
  }

  const canReverse = profile.role === "super_admin";
  return <>
    {profile.role === "viewer"
      ? <section className="panel read-only-notice"><h2>Read-only access</h2><p className="muted">You can review recorded payments, but cannot create or correct them.</p></section>
      : <PaymentRecorder cycles={cycles} obligations={obligations} />}
    <section className="panel payment-history">
      <div className="section-heading"><h2>Recent payment activity</h2><span className="live-dot">{payments.length} recent</span></div>
      {payments.length === 0 ? <p className="empty-text">Recorded payments will appear here.</p> :
        payments.map(payment => <article className="payment-history-row" key={payment.id}>
          <div className="payment-history-heading">
            <span className="activity-icon"><ArrowDownLeft size={20} /></span>
            <div><h3>{payment.participant_name}</h3><p className="small muted">{payment.cycle_name} · {payment.contribution_date}</p></div>
            <strong>{formatNairaFromMinorUnits(payment.amount_minor)}</strong>
          </div>
          <dl className="payment-history-details">
            <div><dt>Method</dt><dd>{payment.payment_method.replace("_", " ")}</dd></div>
            <div><dt>Received</dt><dd>{displayTime(payment.received_at)}</dd></div>
            <div><dt>Recorded</dt><dd>{displayTime(payment.recorded_at)}</dd></div>
            {payment.payment_reference && <div><dt>Reference</dt><dd>{payment.payment_reference}</dd></div>}
            {payment.remarks && <div><dt>Remarks</dt><dd>{payment.remarks}</dd></div>}
          </dl>
          {payment.is_reversed ? <p className="reversed-notice">Reversed · {payment.reversal_reason}</p> :
            canReverse && <ReversePaymentForm paymentId={payment.id} />}
          {proofs.filter(proof => proof.payment_id === payment.id).map(proof =>
            <a className="receipt-link" href={proof.signed_url} target="_blank" rel="noreferrer" key={proof.id}>
              View receipt · {proof.original_file_name}
            </a>,
          )}
        </article>)}
    </section>
  </>;
}

export default async function RecordPage() {
  return <>
    <div className="page-heading"><p className="eyebrow">PAYMENTS</p><h1>Record a payment</h1><p>Record an approved receipt against one specific contribution obligation.</p></div>
    <div className="management-stack"><Suspense fallback={<section className="panel loading-panel" role="status">Loading payment workspace…</section>}><PaymentWorkspace /></Suspense></div>
  </>;
}
