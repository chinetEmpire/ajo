import { Suspense } from "react";
import Link from "next/link";
import { cacheLife, cacheTag, io } from "next/cache";
import { requireStaff } from "@/lib/auth/session";
import { supabaseConfig } from "@/lib/supabase/config";
import { StaffForm } from "@/features/auth/forms";

async function StaffSettings() {
  "use cache: private";
  cacheLife({ stale: 300 });
  cacheTag("workspace");
  if (!supabaseConfig()) return <section className="panel"><h2>Connect your workspace</h2><p className="empty-text">Your workspace is not available yet. Contact your administrator for access.</p><Link href="/login" className="button primary">Go to sign in</Link></section>;
  await io();
  const { supabase, profile } = await requireStaff();
  if (profile.role !== "super_admin") return <section className="panel"><h2>Your account</h2><p>{profile.full_name}</p><p className="muted">Role: {profile.role}. Contact a super administrator to change staff access.</p></section>;
  const { data, error } = await supabase.from("profiles").select("id, full_name, role, is_active").order("created_at");
  if (error) throw new Error("Unable to load staff accounts.");
  return <section className="panel"><h2>Staff access</h2><p className="muted">Manage roles and workspace access for your staff.</p>{data.map(person => <div className="staff-row" key={person.id}><h3>{person.full_name || "Staff member"}{person.id === profile.id ? " (you)" : ""}</h3>{person.id === profile.id ? <p className="small muted">Your own access cannot be changed here.</p> : <StaffForm id={person.id} role={person.role} active={person.is_active} />}</div>)}</section>;
}
export default function Settings() { return <><div className="page-heading"><p className="eyebrow">WORKSPACE</p><h1>Settings</h1><p>Manage your team’s access to Tallyday.</p></div><Suspense fallback={<p>Loading staff…</p>}><StaffSettings /></Suspense></>; }
