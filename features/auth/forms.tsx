"use client";
import { useActionState } from "react";
import { signIn, updateStaff } from "./actions";

export function LoginForm({ configured }: { configured: boolean }) {
  const [state, action, pending] = useActionState(signIn, { error: "" });
  return <form action={action} className="form-stack">
    <label>Email address<input name="email" type="email" autoComplete="username" placeholder="you@example.com" required /></label>
    <label>Password<input name="password" type="password" autoComplete="current-password" placeholder="Enter your password" required maxLength={128} /></label>
    {state.error && <p className="form-error" role="alert">{state.error}</p>}
    <button className="button primary" disabled={pending || !configured}>{pending ? "Signing in…" : "Sign in"}</button>
  </form>;
}
export function StaffForm({ id, role, active }: { id: string; role: string; active: boolean }) {
  const [state, action, pending] = useActionState(updateStaff, { error: "", success: "" });
  return <form action={action} className="staff-form">
    <input name="id" value={id} type="hidden" />
    <label>Role<select name="role" defaultValue={role}><option value="viewer">Viewer</option><option value="admin">Administrator</option><option value="super_admin">Super administrator</option></select></label>
    <label>Access<select name="active" defaultValue={String(active)}><option value="true">Active</option><option value="false">Inactive</option></select></label>
    <button className="button primary" disabled={pending}>{pending ? "Saving…" : "Save access"}</button>
    <p role="status" className={state.error ? "form-error" : "green"}>{state.error || state.success}</p>
  </form>;
}
