begin;

grant insert (participant_code,full_name,phone,email,profile_image_path,status)
 on public.participants to authenticated;
grant update (participant_code,full_name,phone,email,profile_image_path,status)
 on public.participants to authenticated;

create policy participant_manage on public.participants
for all to authenticated
using ((select public.current_staff_role()) in ('super_admin', 'admin'))
with check ((select public.current_staff_role()) in ('super_admin', 'admin'));

create function public.audit_participant_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
 if tg_op = 'INSERT' then
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,new_values)
  values(auth.uid(),'participant_created','participants',new.id,
   jsonb_build_object('participant_code',new.participant_code,'status',new.status));
 else
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,previous_values,new_values)
  values(auth.uid(),'participant_updated','participants',new.id,
   jsonb_build_object('participant_code',old.participant_code,'status',old.status),
   jsonb_build_object('participant_code',new.participant_code,'status',new.status));
 end if;
 return new;
end;
$$;
revoke all on function public.audit_participant_change() from public, anon, authenticated;
create trigger audit_participant_change after insert or update on public.participants
for each row execute function public.audit_participant_change();

create function public.save_draft_contribution_cycle(
 target_cycle_id uuid,
 cycle_name text,
 cycle_description text,
 amount_minor bigint,
 cycle_frequency text,
 cycle_start_date date,
 cycle_end_date date,
 cycle_cutoff_local_time time
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare saved_id uuid; old_cycle public.contribution_cycles;
begin
 if public.current_staff_role() is distinct from 'super_admin'::public.staff_role then
  raise exception 'Forbidden' using errcode='42501';
 end if;
 if amount_minor is null or amount_minor <= 0
  or cycle_frequency not in ('daily','weekly','monthly')
  or cycle_start_date is null or cycle_end_date is null or cycle_end_date < cycle_start_date
  or cycle_cutoff_local_time is null or length(trim(cycle_name)) = 0 then
  raise exception 'Invalid cycle details';
 end if;

 if target_cycle_id is null then
  insert into public.contribution_cycles(
   name,description,contribution_amount_minor,frequency,start_date,end_date,
   cutoff_local_time,timezone,created_by
  ) values (
   trim(cycle_name),nullif(trim(cycle_description),''),amount_minor,cycle_frequency,
   cycle_start_date,cycle_end_date,cycle_cutoff_local_time,'Africa/Lagos',auth.uid()
  ) returning id into saved_id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,new_values)
  values(auth.uid(),'cycle_created','contribution_cycles',saved_id,jsonb_build_object(
   'name',trim(cycle_name),'frequency',cycle_frequency,'amount_minor',amount_minor,
   'start_date',cycle_start_date,'end_date',cycle_end_date
  ));
 else
  select * into old_cycle from public.contribution_cycles
   where id=target_cycle_id for update;
  if not found or old_cycle.status <> 'draft' then
   raise exception 'Only draft cycles can be edited';
  end if;
  update public.contribution_cycles set
   name=trim(cycle_name),description=nullif(trim(cycle_description),''),
   contribution_amount_minor=amount_minor,frequency=cycle_frequency,
   start_date=cycle_start_date,end_date=cycle_end_date,
   cutoff_local_time=cycle_cutoff_local_time
   where id=target_cycle_id;
  update public.cycle_participants set effective_start_date=cycle_start_date,effective_end_date=null
   where cycle_id=target_cycle_id;
  saved_id := target_cycle_id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,previous_values,new_values)
  values(auth.uid(),'cycle_updated','contribution_cycles',saved_id,
   jsonb_build_object('name',old_cycle.name,'frequency',old_cycle.frequency,
    'amount_minor',old_cycle.contribution_amount_minor,'start_date',old_cycle.start_date,'end_date',old_cycle.end_date),
   jsonb_build_object('name',trim(cycle_name),'frequency',cycle_frequency,
    'amount_minor',amount_minor,'start_date',cycle_start_date,'end_date',cycle_end_date));
 end if;
 return saved_id;
end;
$$;
revoke all on function public.save_draft_contribution_cycle(uuid,text,text,bigint,text,date,date,time) from public, anon;
grant execute on function public.save_draft_contribution_cycle(uuid,text,text,bigint,text,date,date,time) to authenticated;

create function public.add_cycle_participant(target_cycle_id uuid, target_participant_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare cycle_start date; participant_status text; inserted_id uuid;
begin
 if public.current_staff_role() is null
  or public.current_staff_role() not in ('super_admin','admin') then
  raise exception 'Forbidden' using errcode='42501';
 end if;
 select start_date into cycle_start from public.contribution_cycles
  where id=target_cycle_id and status='draft' for update;
 if not found then raise exception 'Participants can only be added to draft cycles'; end if;
 select status into participant_status from public.participants where id=target_participant_id;
 if not found or participant_status <> 'active' then
  raise exception 'Select an active participant';
 end if;
 insert into public.cycle_participants(cycle_id,participant_id,effective_start_date)
 values(target_cycle_id,target_participant_id,cycle_start)
 on conflict(cycle_id,participant_id) do nothing
 returning id into inserted_id;
 if inserted_id is not null then
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,new_values)
  values(auth.uid(),'cycle_participant_added','cycle_participants',inserted_id,
   jsonb_build_object('cycle_id',target_cycle_id,'participant_id',target_participant_id));
 end if;
end;
$$;
revoke all on function public.add_cycle_participant(uuid,uuid) from public, anon;
grant execute on function public.add_cycle_participant(uuid,uuid) to authenticated;

create function public.remove_cycle_participant(target_membership_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare membership public.cycle_participants;
begin
 if public.current_staff_role() is null
  or public.current_staff_role() not in ('super_admin','admin') then
  raise exception 'Forbidden' using errcode='42501';
 end if;
 select cp.* into membership from public.cycle_participants cp
  join public.contribution_cycles c on c.id=cp.cycle_id
  where cp.id=target_membership_id and c.status='draft' for update of c,cp;
 if not found then raise exception 'Participants can only be removed from draft cycles'; end if;
 delete from public.cycle_participants where id=target_membership_id;
 insert into public.audit_logs(actor_id,action,entity_type,entity_id,previous_values)
 values(auth.uid(),'cycle_participant_removed','cycle_participants',target_membership_id,
  jsonb_build_object('cycle_id',membership.cycle_id,'participant_id',membership.participant_id));
end;
$$;
revoke all on function public.remove_cycle_participant(uuid) from public, anon;
grant execute on function public.remove_cycle_participant(uuid) to authenticated;

create function public.activate_contribution_cycle(target_cycle_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare cycle_row public.contribution_cycles; generated_count integer;
begin
 if public.current_staff_role() is distinct from 'super_admin'::public.staff_role then
  raise exception 'Forbidden' using errcode='42501';
 end if;
 select * into cycle_row from public.contribution_cycles
  where id=target_cycle_id for update;
 if not found then raise exception 'Cycle not found'; end if;

 if cycle_row.status='active' then
  select count(*) into generated_count from public.contribution_obligations o
   join public.cycle_participants cp on cp.id=o.cycle_participant_id
   where cp.cycle_id=target_cycle_id;
  return generated_count;
 end if;
 if cycle_row.status <> 'draft' then raise exception 'Only draft cycles can be activated'; end if;
 if not exists(select 1 from public.cycle_participants where cycle_id=target_cycle_id) then
  raise exception 'Add at least one participant before activation';
 end if;
 if exists(select 1 from public.cycle_participants cp
  join public.participants p on p.id=cp.participant_id
  where cp.cycle_id=target_cycle_id and p.status <> 'active') then
  raise exception 'Remove inactive participants before activation';
 end if;
 if not exists(select 1 from pg_catalog.pg_timezone_names where name=cycle_row.timezone) then
  raise exception 'Cycle timezone is invalid';
 end if;

 with schedule_dates as (
  select gs.contribution_date::date as contribution_date
   from pg_catalog.generate_series(cycle_row.start_date::timestamp,
    cycle_row.end_date::timestamp,interval '1 day') as gs(contribution_date)
   where cycle_row.frequency='daily'
  union all
  select gs.contribution_date::date
   from pg_catalog.generate_series(cycle_row.start_date::timestamp,
    cycle_row.end_date::timestamp,interval '7 days') as gs(contribution_date)
   where cycle_row.frequency='weekly'
  union all
  select (months.month_start + (
    least(extract(day from cycle_row.start_date)::integer,
     extract(day from months.month_start + interval '1 month - 1 day')::integer) - 1
   ) * interval '1 day')::date
   from pg_catalog.generate_series(
    0,
    (extract(year from cycle_row.end_date)::integer * 12 + extract(month from cycle_row.end_date)::integer)
     - (extract(year from cycle_row.start_date)::integer * 12 + extract(month from cycle_row.start_date)::integer)
   ) as offsets(month_offset)
   cross join lateral (
    select date_trunc('month',cycle_row.start_date::timestamp)
     + offsets.month_offset * interval '1 month' as month_start
   ) as months
   where cycle_row.frequency='monthly'
 ), inserted as (
  insert into public.contribution_obligations(
   cycle_participant_id,contribution_date,due_at,expected_amount_minor
  )
  select cp.id,schedule_dates.contribution_date,
   (schedule_dates.contribution_date + cycle_row.cutoff_local_time) at time zone cycle_row.timezone,
   cycle_row.contribution_amount_minor
  from public.cycle_participants cp
  cross join schedule_dates
  where cp.cycle_id=target_cycle_id
   and schedule_dates.contribution_date >= cp.effective_start_date
   and (cp.effective_end_date is null or schedule_dates.contribution_date <= cp.effective_end_date)
  on conflict(cycle_participant_id,contribution_date) do nothing
  returning id
 )
 select count(*) into generated_count from inserted;

 update public.contribution_cycles set status='active' where id=target_cycle_id;
 insert into public.audit_logs(actor_id,action,entity_type,entity_id,new_values)
 values(auth.uid(),'cycle_activated','contribution_cycles',target_cycle_id,
  jsonb_build_object('generated_obligations',generated_count));
 return generated_count;
end;
$$;
revoke all on function public.activate_contribution_cycle(uuid) from public, anon;
grant execute on function public.activate_contribution_cycle(uuid) to authenticated;

commit;
