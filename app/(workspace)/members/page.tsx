import { Suspense } from "react";
import Link from "next/link";
import { UsersRound } from "lucide-react";
import { cacheLife, cacheTag, io } from "next/cache";
import { ParticipantForm } from "@/features/participants/forms";
import { ParticipantDirectory } from "@/features/participants/directory";
import { requireStaff } from "@/lib/auth/session";
import { supabaseConfig } from "@/lib/supabase/config";

type Participant = {
  id: string;
  participant_code: string;
  full_name: string;
  phone: string;
  email: string | null;
  status: "active" | "inactive";
};

async function ParticipantList() {
  "use cache: private";
  cacheLife({ stale: 300 });
  cacheTag("workspace");
  if (!supabaseConfig()) {
    return <section className="panel empty-state"><span className="empty-icon"><UsersRound size={30} /></span><h2>Connect your workspace</h2><p>Your workspace is not available yet. Contact your administrator to manage participants.</p><Link className="button primary" href="/login">Go to sign in</Link></section>;
  }

  await io();
  const { supabase, profile } = await requireStaff();
  const { data, error } = await supabase.from("participants")
    .select("id, participant_code, full_name, phone, email, status")
    .order("full_name");
  if (error) throw new Error("Unable to load participants.");

  const editable = profile.role !== "viewer";
  return <>
    {editable && <section className="panel"><div className="section-heading"><h2>Add a participant</h2></div><ParticipantForm editable={editable} /></section>}
    <ParticipantDirectory participants={data as Participant[]} editable={editable} />
  </>;
}

export default function MembersPage() {
  return <>
    <div className="page-heading"><p className="eyebrow">YOUR WORKSPACE</p><h1>Your members</h1><p>Keep participant details and membership status up to date.</p></div>
    <div className="management-stack"><Suspense fallback={<section className="panel loading-panel" role="status">Loading participants…</section>}><ParticipantList /></Suspense><div className="management-link"><Link className="button secondary" href="/cycles">Manage contribution cycles</Link></div></div>
  </>;
}
