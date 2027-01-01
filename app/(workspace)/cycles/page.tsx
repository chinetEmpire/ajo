import { Suspense } from "react";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { cacheLife, cacheTag, io } from "next/cache";
import {
  ActivateCycleButton,
  AddMembershipForm,
  CycleForm,
  RemoveMembershipButton,
  type Cycle,
  type Membership,
  type ParticipantOption,
} from "@/features/cycles/forms";
import { requireStaff } from "@/lib/auth/session";
import { getLagosDate } from "@/lib/dates";
import { formatNairaFromMinorUnits } from "@/lib/money";
import { supabaseConfig } from "@/lib/supabase/config";

type Participant = ParticipantOption & { status: "active" | "inactive" };
type MembershipRow = { id: string; cycle_id: string; participant_id: string; effective_start_date: string };
async function CycleList() {
  "use cache: private";
  cacheLife({ stale: 300 });
  cacheTag("workspace");
  if (!supabaseConfig()) {
    return <section className="panel empty-state"><span className="empty-icon"><CalendarDays size={30} /></span><h2>Connect your workspace</h2><p>Your workspace is not available yet. Contact your administrator to get started.</p><Link className="button primary" href="/login">Go to sign in</Link></section>;
  }

  await io();
  const { supabase, profile } = await requireStaff();
  const [{ data: cycleData, error: cycleError }, { data: participantData, error: participantError }] = await Promise.all([
    supabase.from("contribution_cycles").select("id, name, description, contribution_amount_minor, frequency, start_date, end_date, cutoff_local_time, status, created_at").order("created_at", { ascending: false }),
    supabase.from("participants").select("id, participant_code, full_name, status").order("full_name"),
  ]);
  if (cycleError || participantError) throw new Error("Unable to load contribution cycles.");

  const cycles = (cycleData ?? []) as Cycle[];
  const participants = (participantData ?? []) as Participant[];
  let memberships: Membership[] = [];
  if (cycles.length > 0) {
    const { data, error } = await supabase.from("cycle_participants")
      .select("id, cycle_id, participant_id, effective_start_date")
      .in("cycle_id", cycles.map(cycle => cycle.id));
    if (error) throw new Error("Unable to load cycle memberships.");
    const rows = (data ?? []) as MembershipRow[];
    const membersById = new Map(participants.map(person => [person.id, person]));
    memberships = rows.flatMap(row => {
      const person = membersById.get(row.participant_id);
      return person ? [{ id: row.id, cycle_id: row.cycle_id, participant_id: row.participant_id, participant: person }] : [];
    });
  }

  const editable = profile.role !== "viewer";
  const canManageCycles = profile.role === "super_admin";
  const activeParticipants = participants.filter(person => person.status === "active");
  const todayInLagos = getLagosDate();

  return <>
    {canManageCycles && <section className="panel"><div className="section-heading"><h2>Create a contribution cycle</h2><span className="phase-pill">Draft</span></div><CycleForm /></section>}
    <section className="panel cycle-list">
      <div className="section-heading"><h2>Contribution cycles</h2><span className="live-dot">{cycles.length} total</span></div>
      {cycles.length === 0 ? <p className="empty-text">No cycles yet. A super administrator can create the first draft cycle.</p> :
        cycles.map(cycle => {
          const cycleMemberships = memberships.filter(member => member.cycle_id === cycle.id);
          const canAddMembers = cycle.status === "draft" ||
            (cycle.status === "active" && todayInLagos <= cycle.start_date);
          return <article className="cycle-management-card" key={cycle.id}>
            <div className="cycle-management-heading">
              <div><p className="eyebrow">{cycle.frequency.toUpperCase()} CONTRIBUTION</p><h3>{cycle.name}</h3></div>
              <span className={`phase-pill cycle-status ${cycle.status}`}>{cycle.status}</span>
            </div>
            {cycle.description && <p className="muted cycle-description">{cycle.description}</p>}
            <dl className="cycle-details">
              <div><dt>Amount</dt><dd>{formatNairaFromMinorUnits(cycle.contribution_amount_minor)}</dd></div>
              <div><dt>Period</dt><dd>{cycle.start_date} – {cycle.end_date}</dd></div>
              <div><dt>Deadline</dt><dd>{cycle.cutoff_local_time} Africa/Lagos</dd></div>
            </dl>
            {cycle.status === "draft" && canManageCycles && <details className="cycle-edit"><summary>Edit draft</summary><CycleForm cycle={cycle} /></details>}
            <section className="cycle-members">
              <div className="section-heading"><h4>Members</h4><span className="small muted">
                {cycleMemberships.length}
              </span></div>
              {cycleMemberships.map(member => <div className="cycle-member-row" key={member.id}>
                <span><strong>{member.participant.full_name}</strong><small>{member.participant.participant_code} · {member.participant.status}</small></span>
                {cycle.status === "draft" && editable && <RemoveMembershipButton membershipId={member.id} />}
              </div>)}
              {canAddMembers && editable && <AddMembershipForm
                cycleId={cycle.id}
                activeStartDate={cycle.status === "active" ? cycle.start_date : undefined}
                participants={activeParticipants.filter(person =>
                  !cycleMemberships.some(member => member.participant_id === person.id),
                )}
              />}
            </section>
            {cycle.status === "draft" && canManageCycles && <ActivateCycleButton cycleId={cycle.id} />}
          </article>;
        })}
    </section>
  </>;
}

export default function CyclesPage() {
  return <>
    <div className="page-heading"><p className="eyebrow">YOUR WORKSPACE</p><h1>Contribution cycles</h1><p>Create a schedule, enroll participants, then activate it to generate obligations.</p></div>
    <div className="management-stack"><Suspense fallback={<section className="panel loading-panel" role="status">Loading contribution cycles…</section>}><CycleList /></Suspense><div className="management-link"><Link className="button secondary" href="/members">Manage participants</Link></div></div>
  </>;
}
