"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { formatMinorUnitsForInput, formatNairaFromMinorUnits } from "@/lib/money";
import { recordPayment, reversePayment, uploadPaymentProof } from "./actions";

export type PaymentObligation = {
  obligation_id: string;
  cycle_id: string;
  cycle_name: string;
  cycle_frequency: "daily" | "weekly" | "monthly";
  participant_name: string;
  participant_code: string;
  contribution_date: string;
  due_at: string;
  expected_amount_minor: number | string;
  net_paid_minor: number | string;
  remaining_minor: number | string;
  settlement_status: string;
  timing_status: string;
};

type PaymentCycle = { id: string; name: string };

function outstandingForCycle(obligations: PaymentObligation[], cycleId: string) {
  return obligations.filter(item => item.cycle_id === cycleId)
    .sort((a, b) => a.contribution_date.localeCompare(b.contribution_date) || a.obligation_id.localeCompare(b.obligation_id));
}

function lagosDateTimeNow() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const value = (type: string) => parts.find(part => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}T${value("hour")}:${value("minute")}`;
}

export function PaymentRecorder({
  cycles,
  obligations,
}: {
  cycles: PaymentCycle[];
  obligations: PaymentObligation[];
}) {
  const firstCycle = cycles.find(cycle => obligations.some(item => item.cycle_id === cycle.id))?.id ?? cycles[0]?.id ?? "";
  const [cycleId, setCycleId] = useState(firstCycle);
  const firstObligation = outstandingForCycle(obligations, firstCycle)[0];
  const [obligationId, setObligationId] = useState(firstObligation?.obligation_id ?? "");
  const [amount, setAmount] = useState(firstObligation ? formatMinorUnitsForInput(firstObligation.remaining_minor) : "");
  const [receivedAt, setReceivedAt] = useState("");
  const [paymentId, setPaymentId] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadKey, setUploadKey] = useState("");
  const [proofAttached, setProofAttached] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [uploadMessage, setUploadMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const submissionKey = useRef("");
  const formRef = useRef<HTMLFormElement>(null);
  const availableObligations = outstandingForCycle(obligations, cycleId);
  const selectedObligation = availableObligations.find(item => item.obligation_id === obligationId);
  const participants = Array.from(new Map(
    availableObligations.map(item => [item.participant_code, item.participant_name]),
  ), ([code, name]) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name));

  function chooseCycle(nextCycleId: string) {
    const nextObligation = outstandingForCycle(obligations, nextCycleId)[0];
    setCycleId(nextCycleId);
    setObligationId(nextObligation?.obligation_id ?? "");
    setAmount(nextObligation ? formatMinorUnitsForInput(nextObligation.remaining_minor) : "");
    submissionKey.current = "";
  }

  function chooseParticipant(participantCode: string) {
    const nextObligation = availableObligations.find(item => item.participant_code === participantCode);
    setObligationId(nextObligation?.obligation_id ?? "");
    setAmount(nextObligation ? formatMinorUnitsForInput(nextObligation.remaining_minor) : "");
    submissionKey.current = "";
  }

  function submitPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || paymentId) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    if (!receivedAt) {
      const timestamp = lagosDateTimeNow();
      formData.set("received_at_local", timestamp);
      setReceivedAt(timestamp);
    }
    if (selectedObligation?.timing_status === "future" && formData.get("confirm_advance") !== "on") {
      setErrorMessage("Confirm the future contribution date before recording an advance.");
      return;
    }
    if (!submissionKey.current) submissionKey.current = crypto.randomUUID();
    formData.set("submission_key", submissionKey.current);
    setErrorMessage("");
    startTransition(async () => {
      try {
        const result = await recordPayment(formData);
        if (result.error) {
          setErrorMessage(result.error);
          return;
        }
        setPaymentId(result.paymentId);
        setErrorMessage("");
      } catch {
        setErrorMessage("Could not confirm the payment. Retry with the same details to avoid recording it twice.");
      }
    });
  }

  function recordAnother() {
    const nextCycleId = outstandingForCycle(obligations, cycleId).length > 0 ? cycleId : firstCycle;
    const nextObligation = outstandingForCycle(obligations, nextCycleId)[0];
    formRef.current?.reset();
    setCycleId(nextCycleId);
    setObligationId(nextObligation?.obligation_id ?? "");
    setAmount(nextObligation ? formatMinorUnitsForInput(nextObligation.remaining_minor) : "");
    setReceivedAt("");
    setPaymentId("");
    setSelectedFile(null);
    setUploadKey("");
    setProofAttached(false);
    setErrorMessage("");
    setUploadMessage("");
    submissionKey.current = "";
  }

  function submitProof() {
    if (!paymentId || !selectedFile) return;
    const currentKey = uploadKey || crypto.randomUUID();
    setUploadKey(currentKey);
    setUploadMessage("");
    const formData = new FormData();
    formData.set("payment_id", paymentId);
    formData.set("upload_key", currentKey);
    formData.set("proof", selectedFile);
    startTransition(async () => {
      try {
        const result = await uploadPaymentProof(formData);
        if (result.error) {
          setUploadMessage(result.error);
          return;
        }
        setProofAttached(true);
        setUploadMessage("Receipt securely attached.");
      } catch {
        setUploadMessage("Could not confirm the upload. Your payment is recorded; retry the receipt upload.");
      }
    });
  }

  return <section className="panel payment-entry-panel">
    <div className="section-heading"><h2>Record a contribution</h2><span className="phase-pill">Approved on save</span></div>
    {cycles.length === 0 || obligations.length === 0 ? <div className="empty-payment-state">
      <p className="muted">{cycles.length === 0 ? "There are no active cycles yet." : "All obligations in active cycles are fully covered."}</p>
      <Link className="button secondary" href="/cycles">Manage contribution cycles</Link>
    </div> : <>
      <form ref={formRef} className="form-stack payment-form" onSubmit={submitPayment} onChange={() => { if (!paymentId) submissionKey.current = ""; }}>
        <fieldset disabled={pending || Boolean(paymentId)}>
          <label>Contribution cycle<select name="cycle_id" value={cycleId} onChange={event => chooseCycle(event.target.value)} required>
            {cycles.map(cycle => <option value={cycle.id} key={cycle.id}>{cycle.name}</option>)}
          </select></label>
          <input type="hidden" name="obligation_id" value={obligationId} />
          <label className="payment-participant-field">Participant<select name="participant_code" value={selectedObligation?.participant_code ?? ""} onChange={event => chooseParticipant(event.target.value)} required>
            {availableObligations.length === 0 && <option value="">No balance remains in this cycle</option>}
            {participants.map(person => <option value={person.code} key={person.code}>{person.name}</option>)}
          </select></label>
          {selectedObligation && <p className="payment-balance-note">
            {selectedObligation.participant_code} · Paying the oldest unpaid contribution: {selectedObligation.contribution_date}.<br />
            Expected {formatNairaFromMinorUnits(selectedObligation.expected_amount_minor)} · received {formatNairaFromMinorUnits(selectedObligation.net_paid_minor)} · remaining {formatNairaFromMinorUnits(selectedObligation.remaining_minor)}
          </p>}
          {selectedObligation?.timing_status === "future" && <label className="payment-advance-confirmation" key={obligationId}>
            <input type="checkbox" name="confirm_advance" required />
            Apply this advance to the contribution for {selectedObligation.contribution_date}.
          </label>}
          <label>Amount received (NGN)<input name="amount" value={amount} onChange={event => { setAmount(event.target.value); submissionKey.current = ""; }} inputMode="decimal" pattern="^\d+(\.\d{1,2})?$" required maxLength={20} /></label>
          <label>Payment method<select name="payment_method" defaultValue="bank_transfer"><option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option><option value="other">Other</option></select></label>
          <label className="payment-received-field">Received at (Africa/Lagos; leave blank for now)<input name="received_at_local" type="datetime-local" value={receivedAt} onChange={event => { setReceivedAt(event.target.value); submissionKey.current = ""; }} /></label>
          <label>Payment reference (optional)<input name="payment_reference" maxLength={120} /></label>
          <label>Remarks (optional)<textarea name="remarks" rows={3} maxLength={1000} /></label>
        </fieldset>
        {!receivedAt && !paymentId && <button className="button secondary" type="button" disabled={pending} onClick={() => setReceivedAt(lagosDateTimeNow())}>Use current time</button>}
        <button className="button primary" disabled={pending || Boolean(paymentId) || !obligationId}>{pending ? "Recording…" : "Record payment"}</button>
        {errorMessage && <p className="form-error" role="alert">{errorMessage}</p>}
      </form>
    </>}
      {paymentId && <section className="proof-upload-panel" aria-live="polite">
        <h3>Payment recorded</h3>
        <p className="small muted">Payment ID: {paymentId}. A receipt is optional. Upload it separately so an upload retry never posts the payment twice.</p>
        {!proofAttached && <label>Receipt evidence (JPG, PNG or PDF; up to 10 MB)
          <input type="file" accept="image/jpeg,image/png,application/pdf" disabled={pending} onChange={event => {
            const file = event.target.files?.[0] ?? null;
            setSelectedFile(file);
            setUploadKey(file ? crypto.randomUUID() : "");
            setUploadMessage("");
          }} />
        </label>}
        {!proofAttached && <button className="button secondary" onClick={submitProof} disabled={pending || !selectedFile}>{pending ? "Uploading…" : uploadKey ? "Upload / retry receipt" : "Upload receipt"}</button>}
        {uploadMessage && <p className={proofAttached ? "green" : "form-error"} role={proofAttached ? "status" : "alert"}>{uploadMessage}</p>}
        <button className="button primary" type="button" disabled={pending} onClick={recordAnother}>Record another payment</button>
      </section>}
  </section>;
}

export function ReversePaymentForm({ paymentId }: { paymentId: string }) {
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const [reversed, setReversed] = useState(false);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError("");
    startTransition(async () => {
      const result = await reversePayment(formData);
      if (result.error) {
        setError(result.error);
        return;
      }
      setReversed(true);
    });
  }

  if (reversed) return <p className="green small" role="status">Reversal recorded. Record any replacement as a new payment.</p>;
  return <form className="reversal-form" onSubmit={submit}>
    <input type="hidden" name="payment_id" value={paymentId} />
    <label>Correction reason<input name="reason" required maxLength={500} /></label>
    <label className="reversal-confirmation"><input type="checkbox" name="confirm" value="true" required /> I understand this records a full reversal.</label>
    <button className="button secondary compact-button" disabled={pending}>{pending ? "Reversing…" : "Reverse payment"}</button>
    {error && <p className="form-error" role="alert">{error}</p>}
  </form>;
}
