begin;

create function public.record_payment(
 p_target_obligation_id uuid,
 p_payment_amount_minor bigint,
 p_payment_method text,
 p_payment_reference text,
 p_payment_remarks text,
 p_received_at_local timestamp without time zone,
 p_submission_key uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
 cycle_timezone text;
 cycle_status text;
 expected_minor bigint;
 paid_minor numeric;
 received_at timestamptz;
 existing_payment public.payments;
 payment_id uuid;
begin
 if public.current_staff_role() is null
  or public.current_staff_role() not in ('super_admin','admin') then
  raise exception 'Forbidden' using errcode='42501';
 end if;
 if p_payment_amount_minor is null or p_payment_amount_minor <= 0
  or p_submission_key is null or p_received_at_local is null
  or p_payment_method is null or p_payment_method not in ('bank_transfer','cash','other')
  or length(coalesce(p_payment_reference,'')) > 120
  or length(coalesce(p_payment_remarks,'')) > 1000 then
  raise exception 'Invalid payment details';
 end if;

 select o.expected_amount_minor,c.timezone,c.status
 into expected_minor,cycle_timezone,cycle_status
 from public.contribution_obligations o
 join public.cycle_participants cp on cp.id=o.cycle_participant_id
 join public.contribution_cycles c on c.id=cp.cycle_id
 where o.id=p_target_obligation_id
 for update of o;
 if not found then
  raise exception 'Obligation is not available for payment';
 end if;
 received_at := p_received_at_local at time zone cycle_timezone;
 if received_at > now() + interval '5 minutes' then
  raise exception 'Received time cannot be in the future';
 end if;

 select * into existing_payment from public.payments
  where payments.submission_key=p_submission_key;
 if found then
  if existing_payment.obligation_id=p_target_obligation_id
   and existing_payment.amount_minor=p_payment_amount_minor
   and existing_payment.payment_method=p_payment_method
   and existing_payment.payment_reference is not distinct from nullif(trim(p_payment_reference),'')
   and existing_payment.remarks is not distinct from nullif(trim(p_payment_remarks),'')
   and existing_payment.received_at=received_at then
   return existing_payment.id;
  end if;
  raise exception 'Submission key was already used for a different payment';
 end if;
 if cycle_status <> 'active' then
  raise exception 'Obligation is not available for payment';
 end if;

 select coalesce(sum(p.amount_minor),0) into paid_minor
 from public.payments p
 where p.obligation_id=p_target_obligation_id
  and p.verification_status='approved'
  and not exists(select 1 from public.payment_reversals r where r.payment_id=p.id);
 if p_payment_amount_minor > expected_minor-paid_minor then
  raise exception 'Payment exceeds the remaining obligation balance';
 end if;

 begin
  insert into public.payments(
   obligation_id,amount_minor,payment_method,payment_reference,remarks,
   received_at,recorded_by,submission_key,verification_status
  ) values (
   p_target_obligation_id,p_payment_amount_minor,p_payment_method,
   nullif(trim(p_payment_reference),''),nullif(trim(p_payment_remarks),''),
   received_at,auth.uid(),p_submission_key,'approved'
  ) returning id into payment_id;
 exception when unique_violation then
  select * into existing_payment from public.payments
   where payments.submission_key=p_submission_key;
  if found and existing_payment.obligation_id=p_target_obligation_id
   and existing_payment.amount_minor=p_payment_amount_minor
   and existing_payment.payment_method=p_payment_method
   and existing_payment.payment_reference is not distinct from nullif(trim(p_payment_reference),'')
   and existing_payment.remarks is not distinct from nullif(trim(p_payment_remarks),'')
   and existing_payment.received_at=received_at then
   return existing_payment.id;
  end if;
  raise exception 'Submission key was already used for a different payment';
 end;

 insert into public.audit_logs(actor_id,action,entity_type,entity_id,new_values)
 values(auth.uid(),'payment_recorded','payments',payment_id,
  jsonb_build_object('obligation_id',p_target_obligation_id,'amount_minor',p_payment_amount_minor,
   'payment_method',p_payment_method,'received_at',received_at));
 return payment_id;
end;
$$;
revoke all on function public.record_payment(uuid,bigint,text,text,text,timestamp without time zone,uuid) from public, anon;
grant execute on function public.record_payment(uuid,bigint,text,text,text,timestamp without time zone,uuid) to authenticated;

create function public.reverse_payment(target_payment_id uuid, reversal_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
 payment_row public.payments;
 existing_reversal public.payment_reversals;
 reversal_id uuid;
begin
 if public.current_staff_role() is distinct from 'super_admin'::public.staff_role then
  raise exception 'Forbidden' using errcode='42501';
 end if;
 if length(trim(coalesce(reversal_reason,''))) not between 1 and 500 then
  raise exception 'Enter a correction reason';
 end if;
 select * into existing_reversal from public.payment_reversals
  where payment_id=target_payment_id;
 if found then
  if existing_reversal.reason=trim(reversal_reason) then return existing_reversal.id; end if;
  raise exception 'Payment is already reversed with a different reason';
 end if;

 perform o.id
 from public.payments p
 join public.contribution_obligations o on o.id=p.obligation_id
 join public.cycle_participants cp on cp.id=o.cycle_participant_id
 join public.contribution_cycles c on c.id=cp.cycle_id
 where p.id=target_payment_id
 for update of o;
 if not found then raise exception 'Payment not found'; end if;

 select * into payment_row from public.payments
  where id=target_payment_id for update;
 if payment_row.verification_status <> 'approved' then
  raise exception 'Only approved payments can be reversed';
 end if;
 select * into existing_reversal from public.payment_reversals
  where payment_id=target_payment_id;
 if found then
  if existing_reversal.reason=trim(reversal_reason) then return existing_reversal.id; end if;
  raise exception 'Payment is already reversed with a different reason';
 end if;

 insert into public.payment_reversals(payment_id,reason,reversed_by,submission_key)
 values(target_payment_id,trim(reversal_reason),auth.uid(),gen_random_uuid())
 returning id into reversal_id;
 insert into public.audit_logs(actor_id,action,entity_type,entity_id,new_values)
 values(auth.uid(),'payment_reversed','payment_reversals',reversal_id,
  jsonb_build_object('payment_id',target_payment_id,'reason',trim(reversal_reason)));
 return reversal_id;
end;
$$;
revoke all on function public.reverse_payment(uuid,text) from public, anon;
grant execute on function public.reverse_payment(uuid,text) to authenticated;

create function public.attach_payment_proof(
 target_payment_id uuid,
 target_object_path text,
 original_file_name text,
 content_type text,
 content_size bigint,
 upload_key uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
 extension text;
 existing_proof public.payment_proofs;
 proof_id uuid;
begin
 if public.current_staff_role() is null
  or public.current_staff_role() not in ('super_admin','admin') then
  raise exception 'Forbidden' using errcode='42501';
 end if;
 if content_type not in ('image/jpeg','image/png','application/pdf')
  or content_type is null
  or content_size is null or content_size <= 0 or content_size > 10485760
  or length(trim(coalesce(original_file_name,''))) not between 1 and 255
  or upload_key is null then
  raise exception 'Invalid receipt details';
 end if;
 extension := case content_type
  when 'image/jpeg' then 'jpg'
  when 'image/png' then 'png'
  else 'pdf'
 end;
 if target_object_path <> target_payment_id::text || '/' || upload_key::text || '.' || extension then
  raise exception 'Invalid receipt path';
 end if;
 if not exists(select 1 from public.payments where id=target_payment_id) then
  raise exception 'Payment not found';
 end if;
 if not exists(select 1 from storage.objects
  where bucket_id='payment-proofs' and name=target_object_path) then
  raise exception 'Uploaded receipt is not available';
 end if;

 select * into existing_proof from public.payment_proofs
  where storage_bucket='payment-proofs' and object_path=target_object_path;
 if found then
  if existing_proof.payment_id=target_payment_id
   and existing_proof.original_file_name=trim(original_file_name)
   and existing_proof.mime_type=content_type
   and existing_proof.size_bytes=content_size
   and existing_proof.uploaded_by=auth.uid() then
   return existing_proof.id;
  end if;
  raise exception 'Receipt path is already attached to another record';
 end if;

 insert into public.payment_proofs(
  payment_id,storage_bucket,object_path,original_file_name,mime_type,size_bytes,uploaded_by
 ) values (
  target_payment_id,'payment-proofs',target_object_path,trim(original_file_name),
  content_type,content_size,auth.uid()
 ) returning id into proof_id;
 insert into public.audit_logs(actor_id,action,entity_type,entity_id,new_values)
 values(auth.uid(),'payment_proof_attached','payment_proofs',proof_id,
  jsonb_build_object('payment_id',target_payment_id,'mime_type',content_type,'size_bytes',content_size));
 return proof_id;
end;
$$;
revoke all on function public.attach_payment_proof(uuid,text,text,text,bigint,uuid) from public, anon;
grant execute on function public.attach_payment_proof(uuid,text,text,text,bigint,uuid) to authenticated;

create view public.obligation_balances with (security_invoker=true) as
with totals as (
 select
  o.id as obligation_id,o.cycle_participant_id,o.contribution_date,o.due_at,
  o.expected_amount_minor,cp.cycle_id,c.name as cycle_name,c.frequency as cycle_frequency,
  c.status as cycle_status,c.timezone as cycle_timezone,p.id as participant_id,
  p.participant_code,p.full_name as participant_name,
  coalesce((
   select sum(pay.amount_minor)::bigint
   from public.payments pay
   where pay.obligation_id=o.id
    and pay.verification_status='approved'
    and not exists(select 1 from public.payment_reversals rev where rev.payment_id=pay.id)
  ),0::bigint) as net_paid_minor
 from public.contribution_obligations o
 join public.cycle_participants cp on cp.id=o.cycle_participant_id
 join public.contribution_cycles c on c.id=cp.cycle_id
 join public.participants p on p.id=cp.participant_id
)
select totals.*,
 greatest(totals.expected_amount_minor-totals.net_paid_minor,0)::bigint as remaining_minor,
 case
  when totals.net_paid_minor=0 then 'unpaid'
  when totals.net_paid_minor<totals.expected_amount_minor then 'partial'
  else 'paid'
 end as settlement_status,
 case
  when totals.contribution_date>(now() at time zone totals.cycle_timezone)::date then 'future'
  when totals.expected_amount_minor<=totals.net_paid_minor then 'settled'
  when totals.due_at<now() then 'overdue'
  else 'due'
 end as timing_status
from totals;
revoke all on public.obligation_balances from public, anon;
grant select on public.obligation_balances to authenticated;

create view public.payment_history with (security_invoker=true) as
select
 p.id,p.obligation_id,p.amount_minor,p.payment_method,p.payment_reference,p.remarks,
 p.received_at,p.recorded_at,p.verification_status,o.contribution_date,
 o.expected_amount_minor,cp.cycle_id,c.name as cycle_name,pers.id as participant_id,
 pers.full_name as participant_name,pers.participant_code,
 rev.id is not null as is_reversed,rev.reason as reversal_reason,rev.reversed_at
from public.payments p
join public.contribution_obligations o on o.id=p.obligation_id
join public.cycle_participants cp on cp.id=o.cycle_participant_id
join public.contribution_cycles c on c.id=cp.cycle_id
join public.participants pers on pers.id=cp.participant_id
left join public.payment_reversals rev on rev.payment_id=p.id;
revoke all on public.payment_history from public, anon;
grant select on public.payment_history to authenticated;

drop policy staff_proof_download on storage.objects;
create policy staff_proof_access on storage.objects for select to authenticated using (
 bucket_id='payment-proofs'
 and (select public.current_staff_role()) in ('super_admin','admin')
 and exists(select 1 from public.payment_proofs proof where proof.storage_bucket=bucket_id and proof.object_path=name)
);
create policy staff_proof_upload on storage.objects for insert to authenticated with check (
 bucket_id='payment-proofs'
 and (select public.current_staff_role()) in ('super_admin','admin')
 and exists(select 1 from public.payments p where p.id::text=split_part(name,'/',1))
 and split_part(name,'/',2) <> '' and split_part(name,'/',3)=''
);
create policy staff_proof_retry_upload on storage.objects for update to authenticated
 using (
  bucket_id='payment-proofs'
  and (select public.current_staff_role()) in ('super_admin','admin')
  and exists(select 1 from public.payments p where p.id::text=split_part(name,'/',1))
  and not exists(select 1 from public.payment_proofs proof where proof.storage_bucket=bucket_id and proof.object_path=name)
 )
 with check (
  bucket_id='payment-proofs'
  and (select public.current_staff_role()) in ('super_admin','admin')
  and exists(select 1 from public.payments p where p.id::text=split_part(name,'/',1))
  and not exists(select 1 from public.payment_proofs proof where proof.storage_bucket=bucket_id and proof.object_path=name)
 );
create policy staff_remove_orphan_proof on storage.objects for delete to authenticated using (
 bucket_id='payment-proofs'
 and (select public.current_staff_role()) in ('super_admin','admin')
 and not exists(select 1 from public.payment_proofs proof where proof.storage_bucket=bucket_id and proof.object_path=name)
);

commit;
