begin;

create or replace function public.add_cycle_participant(target_cycle_id uuid, target_participant_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
 cycle_row public.contribution_cycles;
 participant_status text;
 inserted_id uuid;
 inserted_obligations integer;
begin
 if public.current_staff_role() is null
  or public.current_staff_role() not in ('super_admin','admin') then
  raise exception 'Forbidden' using errcode='42501';
 end if;

 select * into cycle_row from public.contribution_cycles
  where id=target_cycle_id for update;
 if not found then raise exception 'Cycle not found'; end if;
 if cycle_row.status='active' then
  if (pg_catalog.clock_timestamp() at time zone cycle_row.timezone)::date > cycle_row.start_date then
   raise exception 'Participants can only join through the cycle start date';
  end if;
 elsif cycle_row.status <> 'draft' then
  raise exception 'Participants can only be added to draft or not-yet-started active cycles';
 end if;

 select status into participant_status from public.participants where id=target_participant_id;
 if not found or participant_status <> 'active' then
  raise exception 'Select an active participant';
 end if;

 insert into public.cycle_participants(cycle_id,participant_id,effective_start_date)
 values(target_cycle_id,target_participant_id,cycle_row.start_date)
 on conflict(cycle_id,participant_id) do nothing
 returning id into inserted_id;

 if inserted_id is not null then
  if cycle_row.status='active' then
   insert into public.contribution_obligations(
    cycle_participant_id,contribution_date,due_at,expected_amount_minor
   )
   select inserted_id,o.contribution_date,o.due_at,o.expected_amount_minor
   from public.contribution_obligations o
   where o.cycle_participant_id = (
    select cp.id from public.cycle_participants cp
    where cp.cycle_id=target_cycle_id and cp.id <> inserted_id
    order by cp.joined_at,cp.id
    limit 1
   )
   on conflict(cycle_participant_id,contribution_date) do nothing;
   get diagnostics inserted_obligations = row_count;
   if inserted_obligations = 0 then
    raise exception 'The active cycle schedule is unavailable';
   end if;
  end if;

  insert into public.audit_logs(actor_id,action,entity_type,entity_id,new_values)
  values(auth.uid(),'cycle_participant_added','cycle_participants',inserted_id,
   jsonb_build_object('cycle_id',target_cycle_id,'participant_id',target_participant_id));
 end if;
end;
$$;

commit;
