"use client";

import { useActionState } from "react";
import { formatMinorUnitsForInput } from "@/lib/money";
import {
  activateCycle,
  addCycleParticipant,
  removeCycleParticipant,
  saveCycle,
} from "./actions";

type Cycle = {
  id: string;
  name: string;
  description: string | null;
  contribution_amount_minor: number | string;
  frequency: "daily" | "weekly" | "monthly";
  start_date: string;
  end_date: string;
  cutoff_local_time: string;
  status: "draft" | "active" | "completed" | "cancelled";
};

type ParticipantOption = { id: string; participant_code: string; full_name: string };
type Membership = { id: string; cycle_id: string; participant_id: string; participant: ParticipantOption & { status: "active" | "inactive" } };
const initialState = { error: "", success: "" };

export function CycleForm({ cycle }: { cycle?: Cycle }) {
  const [state, action, pending] = useActionState(saveCycle, initialState);
  return (
    <form action={action} className="form-stack cycle-form">
      <input type="hidden" name="id" value={cycle?.id ?? ""} />
      <label>Cycle name<input name="name" required maxLength={120} defaultValue={cycle?.name} /></label>
      <label>Description (optional)<textarea name="description" rows={2} maxLength={1000} defaultValue={cycle?.description ?? ""} /></label>
      <div className="form-grid">
        <label>Contribution amount (NGN)<input name="amount" inputMode="decimal" placeholder="1000.00" pattern="^\d+(\.\d{1,2})?$" required defaultValue={cycle ? formatMinorUnitsForInput(cycle.contribution_amount_minor) : ""} /></label>
        <label>Frequency<select name="frequency" defaultValue={cycle?.frequency ?? "daily"}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
        <label>Start date<input name="start_date" type="date" required defaultValue={cycle?.start_date} /></label>
        <label>End date<input name="end_date" type="date" required defaultValue={cycle?.end_date} /></label>
        <label>Daily deadline (Africa/Lagos)<input name="cutoff_local_time" type="time" step={1} required defaultValue={cycle?.cutoff_local_time ?? "23:59:59"} /></label>
      </div>
      <p className="small muted">Weekly dates repeat every 7 days from the start date. Monthly dates use the start day, clamped to each month’s last day. Cycle dates include both endpoints.</p>
      <button className="button primary" disabled={pending}>{pending ? "Saving…" : cycle ? "Save draft" : "Create draft cycle"}</button>
      {(state.error || state.success) && <p className={state.error ? "form-error" : "green"} role={state.error ? "alert" : "status"}>{state.error || state.success}</p>}
    </form>
  );
}

export function AddMembershipForm({
  cycleId,
  participants,
  activeStartDate,
}: {
  cycleId: string;
  participants: ParticipantOption[];
  activeStartDate?: string;
}) {
  const [state, action, pending] = useActionState(addCycleParticipant, initialState);
  return (
    <form action={action} className="membership-add-form">
      <input type="hidden" name="cycle_id" value={cycleId} />
      {activeStartDate && <p className="small muted">Members can join through {activeStartDate} (Africa/Lagos). New members receive all scheduled contributions.</p>}
      <label>Add a participant<select name="participant_id" required defaultValue="" disabled={participants.length === 0}>
        <option value="" disabled>{participants.length ? "Choose an active participant" : "No available participants"}</option>
        {participants.map(person => <option value={person.id} key={person.id}>{person.full_name} · {person.participant_code}</option>)}
      </select></label>
      <button className="button secondary" disabled={pending || participants.length === 0}>{pending ? "Adding…" : "Add"}</button>
      {(state.error || state.success) && <p className={state.error ? "form-error" : "green"} role={state.error ? "alert" : "status"}>{state.error || state.success}</p>}
    </form>
  );
}

export function RemoveMembershipButton({ membershipId }: { membershipId: string }) {
  const [state, action, pending] = useActionState(removeCycleParticipant, initialState);
  return <form action={action} className="membership-remove-form">
    <input type="hidden" name="membership_id" value={membershipId} />
    <button className="button secondary compact-button" disabled={pending}>{pending ? "Removing…" : "Remove"}</button>
    {state.error && <p className="form-error" role="alert">{state.error}</p>}
  </form>;
}

export function ActivateCycleButton({ cycleId }: { cycleId: string }) {
  const [state, action, pending] = useActionState(activateCycle, initialState);
  return <form action={action} className="activate-cycle-form">
    <input type="hidden" name="cycle_id" value={cycleId} />
    <p className="small muted">Activation freezes membership and generates all obligations. Cycle terms cannot be edited afterward.</p>
    <button className="button primary" disabled={pending}>{pending ? "Activating…" : "Activate cycle"}</button>
    {(state.error || state.success) && <p className={state.error ? "form-error" : "green"} role={state.error ? "alert" : "status"}>{state.error || state.success}</p>}
  </form>;
}

export type { Cycle, Membership, ParticipantOption };
