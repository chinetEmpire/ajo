"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { ParticipantForm } from "./forms";

type Participant = {
  id: string;
  participant_code: string;
  full_name: string;
  phone: string;
  email: string | null;
  status: "active" | "inactive";
};

export function ParticipantDirectory({
  participants,
  editable,
}: {
  participants: Participant[];
  editable: boolean;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const filtered = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    return participants.filter(person =>
      (status === "all" || person.status === status) &&
      (!search || `${person.full_name} ${person.participant_code} ${person.phone} ${person.email ?? ""}`.toLocaleLowerCase().includes(search)),
    );
  }, [participants, query, status]);

  return <section className="panel participant-list">
    <div className="section-heading"><h2>Participants</h2><span className="live-dot">{filtered.length} of {participants.length}</span></div>
    <div className="participant-filters">
      <label>Search participants<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Name, code, phone or email" /></label>
      <label>Status<select value={status} onChange={event => setStatus(event.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
    </div>
    {participants.length === 0 ? <p className="empty-text">No participants yet. Add the first member to get started.</p> :
      filtered.length === 0 ? <p className="empty-text">No participants match these filters.</p> :
        filtered.map(participant => <article className="participant-row" key={participant.id}>
          <div className="participant-summary"><h3>{participant.full_name}</h3><span className={`phase-pill ${participant.status === "inactive" ? "inactive-pill" : ""}`}>{participant.status}</span></div>
          <Link className="statement-link" href={`/members/${participant.id}`}>View contribution statement <ArrowUpRight size={16} /></Link>
          <ParticipantForm participant={participant} editable={editable} />
        </article>)}
  </section>;
}
