"use client";

import { useActionState } from "react";
import { saveParticipant } from "./actions";

type Participant = {
  id: string;
  participant_code: string;
  full_name: string;
  phone: string;
  email: string | null;
  status: "active" | "inactive";
};

const initialState = { error: "", success: "" };

export function ParticipantForm({
  participant,
  editable,
}: {
  participant?: Participant;
  editable: boolean;
}) {
  const [state, action, pending] = useActionState(saveParticipant, initialState);
  return (
    <form action={action} className={participant ? "participant-form" : "form-stack participant-create-form"}>
      <input type="hidden" name="id" value={participant?.id ?? ""} />
      {participant
        ? <label>Participant code<input value={participant.participant_code} readOnly /></label>
        : <p className="muted small">A unique participant code is assigned automatically when you add a member.</p>}
      <label>Full name<input name="full_name" required maxLength={120} defaultValue={participant?.full_name} disabled={!editable} /></label>
      <label>Phone number<input name="phone" type="tel" required maxLength={40} defaultValue={participant?.phone} disabled={!editable} /></label>
      <label>Email (optional)<input name="email" type="email" maxLength={254} defaultValue={participant?.email ?? ""} disabled={!editable} /></label>
      {participant && <label>Status<select name="status" defaultValue={participant.status} disabled={!editable}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>}
      {editable && <button className="button primary" disabled={pending}>{pending ? "Saving…" : participant ? "Save changes" : "Add participant"}</button>}
      {(state.error || state.success) && <p className={state.error ? "form-error" : "green"} role={state.error ? "alert" : "status"}>{state.error || state.success}</p>}
    </form>
  );
}
