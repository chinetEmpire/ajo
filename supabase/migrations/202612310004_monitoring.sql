begin;

create view public.cycle_daily_collections with (security_invoker=true) as
with activity as (
 select cp.cycle_id,
  (p.received_at at time zone c.timezone)::date as activity_date,
  p.amount_minor::numeric as signed_amount
 from public.payments p
 join public.contribution_obligations o on o.id=p.obligation_id
 join public.cycle_participants cp on cp.id=o.cycle_participant_id
 join public.contribution_cycles c on c.id=cp.cycle_id
 where p.verification_status='approved'
 union all
 select cp.cycle_id,
  (r.reversed_at at time zone c.timezone)::date,
  -p.amount_minor::numeric
 from public.payment_reversals r
 join public.payments p on p.id=r.payment_id
 join public.contribution_obligations o on o.id=p.obligation_id
 join public.cycle_participants cp on cp.id=o.cycle_participant_id
 join public.contribution_cycles c on c.id=cp.cycle_id
 where p.verification_status='approved'
)
select cycle_id,activity_date,sum(signed_amount) as net_amount_minor,count(*)::bigint as transaction_count
from activity
group by cycle_id,activity_date;
revoke all on public.cycle_daily_collections from public,anon;
grant select on public.cycle_daily_collections to authenticated;

create view public.cycle_monitoring with (security_invoker=true) as
with obligation_summary as (
 select
  cycle_id,
  count(distinct participant_id)::bigint as participant_count,
  count(*)::bigint as obligation_count,
  sum(expected_amount_minor) as expected_total_minor,
  sum(net_paid_minor) as net_collected_minor,
  sum(remaining_minor) as remaining_minor,
  sum(remaining_minor) filter (where timing_status='overdue') as overdue_minor,
  count(*) filter (where contribution_date=(now() at time zone cycle_timezone)::date)::bigint as today_obligation_count,
  sum(expected_amount_minor) filter (where contribution_date=(now() at time zone cycle_timezone)::date) as today_expected_minor,
  sum(net_paid_minor) filter (where contribution_date=(now() at time zone cycle_timezone)::date) as today_covered_minor,
  count(*) filter (where contribution_date=(now() at time zone cycle_timezone)::date and settlement_status='paid')::bigint as today_paid_count,
  count(*) filter (where contribution_date=(now() at time zone cycle_timezone)::date and settlement_status='partial')::bigint as today_partial_count,
  count(*) filter (where contribution_date=(now() at time zone cycle_timezone)::date and settlement_status='unpaid')::bigint as today_unpaid_count,
  count(*) filter (where contribution_date=(now() at time zone cycle_timezone)::date and timing_status='overdue')::bigint as today_overdue_count
 from public.obligation_balances
 where cycle_status='active'
 group by cycle_id,cycle_timezone
),
today_activity as (
 select d.cycle_id,d.net_amount_minor
 from public.cycle_daily_collections d
 join public.contribution_cycles c on c.id=d.cycle_id
 where d.activity_date=(now() at time zone c.timezone)::date
)
select
 c.id as cycle_id,c.name as cycle_name,c.frequency,c.start_date,c.end_date,
 c.contribution_amount_minor,c.timezone,
 s.participant_count,s.obligation_count,s.expected_total_minor,s.net_collected_minor,
 s.remaining_minor,coalesce(s.overdue_minor,0::numeric) as overdue_minor,s.today_obligation_count,
 coalesce(s.today_expected_minor,0::numeric) as today_expected_minor,
 coalesce(s.today_covered_minor,0::numeric) as today_covered_minor,
 coalesce(s.today_paid_count,0::bigint) as today_paid_count,
 coalesce(s.today_partial_count,0::bigint) as today_partial_count,
 coalesce(s.today_unpaid_count,0::bigint) as today_unpaid_count,
 coalesce(s.today_overdue_count,0::bigint) as today_overdue_count,
 coalesce(a.net_amount_minor,0::numeric) as today_net_received_minor
from public.contribution_cycles c
join obligation_summary s on s.cycle_id=c.id
left join today_activity a on a.cycle_id=c.id
where c.status='active';
revoke all on public.cycle_monitoring from public,anon;
grant select on public.cycle_monitoring to authenticated;

create view public.cycle_calendar_days with (security_invoker=true) as
select
 cycle_id,contribution_date,
 count(*)::bigint as obligation_count,
 count(distinct participant_id)::bigint as participant_count,
 sum(expected_amount_minor) as expected_minor,
 sum(net_paid_minor) as covered_minor,
 sum(remaining_minor) as remaining_minor,
 count(*) filter (where settlement_status='paid')::bigint as paid_count,
 count(*) filter (where settlement_status='partial')::bigint as partial_count,
 count(*) filter (where settlement_status='unpaid')::bigint as unpaid_count,
 count(*) filter (where timing_status='overdue')::bigint as overdue_count
from public.obligation_balances
group by cycle_id,contribution_date;
revoke all on public.cycle_calendar_days from public,anon;
grant select on public.cycle_calendar_days to authenticated;

create view public.participant_cycle_monitoring with (security_invoker=true) as
with obligation_summary as (
 select
  cycle_id,participant_id,participant_name,participant_code,
  max(cycle_name) as cycle_name,max(cycle_status) as cycle_status,
  max(cycle_frequency) as cycle_frequency,
  count(*)::bigint as obligation_count,
  sum(expected_amount_minor) as expected_total_minor,
  sum(net_paid_minor) as net_collected_minor,
  sum(remaining_minor) as remaining_minor,
  count(*) filter (where settlement_status='paid')::bigint as paid_count,
  count(*) filter (where settlement_status='partial')::bigint as partial_count,
  count(*) filter (where settlement_status='unpaid')::bigint as unpaid_count,
  count(*) filter (where timing_status='overdue')::bigint as overdue_count,
  sum(remaining_minor) filter (where timing_status='overdue') as overdue_minor
 from public.obligation_balances
 group by cycle_id,participant_id,participant_name,participant_code
),
last_receipt as (
 select cycle_id,participant_id,max(received_at) as last_received_at
 from public.payment_history
 where verification_status='approved' and not is_reversed
 group by cycle_id,participant_id
)
select
 s.cycle_id,s.participant_id,s.participant_name,s.participant_code,
 s.cycle_name,s.cycle_status,s.cycle_frequency,c.start_date,c.end_date,
 s.obligation_count,s.expected_total_minor,s.net_collected_minor,s.remaining_minor,
 s.paid_count,s.partial_count,s.unpaid_count,s.overdue_count,
 coalesce(s.overdue_minor,0::numeric) as overdue_minor,r.last_received_at
from obligation_summary s
join public.contribution_cycles c on c.id=s.cycle_id
left join last_receipt r on r.cycle_id=s.cycle_id and r.participant_id=s.participant_id;
revoke all on public.participant_cycle_monitoring from public,anon;
grant select on public.participant_cycle_monitoring to authenticated;

commit;
