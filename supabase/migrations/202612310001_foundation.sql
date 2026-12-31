-- Phase 1: single-organisation foundation. Financial writes are deliberately
-- denied until atomic payment / cycle RPCs are implemented in phases 2 and 3.
begin;
create type public.staff_role as enum ('super_admin', 'admin', 'viewer');
create table public.profiles (
 id uuid primary key references auth.users(id) on delete restrict,
 full_name text not null default '', role public.staff_role not null default 'viewer',
 is_active boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.participants (
 id uuid primary key default gen_random_uuid(), participant_code text not null unique,
 full_name text not null check (length(trim(full_name)) > 0), phone text not null,
 email text, profile_image_path text, status text not null default 'active' check (status in ('active','inactive')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.contribution_cycles (
 id uuid primary key default gen_random_uuid(), name text not null check (length(trim(name)) > 0), description text,
 contribution_amount_minor bigint not null check (contribution_amount_minor > 0),
 currency_code text not null default 'NGN' check (currency_code = 'NGN'),
 frequency text not null default 'daily' check (frequency in ('daily','weekly','monthly')),
 start_date date not null, end_date date not null check (end_date >= start_date),
 cutoff_local_time time not null default '23:59:59', timezone text not null default 'Africa/Lagos',
 status text not null default 'draft' check (status in ('draft','active','completed','cancelled')),
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.cycle_participants (
 id uuid primary key default gen_random_uuid(), cycle_id uuid not null references public.contribution_cycles(id) on delete restrict,
 participant_id uuid not null references public.participants(id) on delete restrict,
 effective_start_date date not null, effective_end_date date check(effective_end_date >= effective_start_date),
 status text not null default 'active' check(status in ('active','inactive')),
 joined_at timestamptz not null default now(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(cycle_id, participant_id)
);
create table public.contribution_obligations (
 id uuid primary key default gen_random_uuid(), cycle_participant_id uuid not null references public.cycle_participants(id) on delete restrict,
 contribution_date date not null, due_at timestamptz not null,
 expected_amount_minor bigint not null check(expected_amount_minor > 0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(cycle_participant_id, contribution_date)
);
create table public.payments (
 id uuid primary key default gen_random_uuid(), obligation_id uuid not null references public.contribution_obligations(id) on delete restrict,
 amount_minor bigint not null check(amount_minor > 0), payment_method text not null check(payment_method in ('bank_transfer','cash','other')),
 payment_reference text, remarks text, received_at timestamptz not null,
 recorded_at timestamptz not null default now(), recorded_by uuid not null references public.profiles(id) on delete restrict,
 submission_key uuid not null unique, verification_status text not null default 'approved' check(verification_status in ('approved','pending','rejected')),
 created_at timestamptz not null default now()
);
create table public.payment_reversals (
 id uuid primary key default gen_random_uuid(), payment_id uuid not null unique references public.payments(id) on delete restrict,
 reason text not null check(length(trim(reason)) > 0), reversed_by uuid not null references public.profiles(id) on delete restrict,
 reversed_at timestamptz not null default now(), submission_key uuid not null unique
);
create table public.payment_proofs (
 id uuid primary key default gen_random_uuid(), payment_id uuid not null references public.payments(id) on delete restrict,
 storage_bucket text not null default 'payment-proofs' check(storage_bucket = 'payment-proofs'), object_path text not null,
 original_file_name text not null, mime_type text not null check(mime_type in ('image/jpeg','image/png','application/pdf')),
 size_bytes bigint not null check(size_bytes > 0 and size_bytes <= 10485760),
 uploaded_by uuid not null references public.profiles(id) on delete restrict, uploaded_at timestamptz not null default now(),
 unique(storage_bucket,object_path)
);
create table public.audit_logs (
 id uuid primary key default gen_random_uuid(), actor_id uuid references public.profiles(id) on delete restrict,
 action text not null, entity_type text not null, entity_id uuid not null,
 previous_values jsonb, new_values jsonb, created_at timestamptz not null default now()
);
create table public.application_settings (
 id boolean primary key default true check(id), application_name text not null default 'Tallyday', organisation_name text not null default 'My contribution group',
 default_currency_code text not null default 'NGN' check(default_currency_code = 'NGN'),
 default_timezone text not null default 'Africa/Lagos', default_cutoff_local_time time not null default '23:59:59',
 default_payment_method text not null default 'bank_transfer' check(default_payment_method in ('bank_transfer','cash','other')),
 updated_by uuid references public.profiles(id), updated_at timestamptz not null default now()
);
insert into public.application_settings default values;
create index cycle_members_participant_idx on public.cycle_participants(participant_id);
create index cycles_creator_idx on public.contribution_cycles(created_by);
create index obligations_due_idx on public.contribution_obligations(due_at);
create index payments_obligation_received_idx on public.payments(obligation_id,received_at);
create index payments_recorded_idx on public.payments(recorded_at);
create index payments_actor_idx on public.payments(recorded_by);
create index proofs_payment_idx on public.payment_proofs(payment_id);
create index proofs_uploader_idx on public.payment_proofs(uploaded_by);
create index reversals_actor_idx on public.payment_reversals(reversed_by);
create index audit_entity_idx on public.audit_logs(entity_type,entity_id,created_at);
create index audit_actor_idx on public.audit_logs(actor_id);

-- A fixed-search-path function avoids recursive profile RLS; no editable JWT
-- metadata is used for authorisation. Inactive users have no effective role.
create function public.current_staff_role() returns public.staff_role
language sql stable security definer set search_path = '' as $$
 select role from public.profiles where id = (select auth.uid()) and is_active;
$$;
revoke all on function public.current_staff_role() from public, anon;
grant execute on function public.current_staff_role() to authenticated;

-- Auth identities start inactive. Assign access through the trusted RPC only.
create function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
 insert into public.profiles(id,full_name) values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''));
 return new;
end;
$$;
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_auth_user();
insert into public.profiles(id,full_name) select id,coalesce(raw_user_meta_data->>'full_name','') from auth.users on conflict(id) do nothing;

create function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end;
$$;
revoke all on function public.touch_updated_at() from public, anon, authenticated;
do $$ declare t text; begin
 foreach t in array array['profiles','participants','contribution_cycles','cycle_participants','contribution_obligations','application_settings'] loop
 execute format('create trigger touch_updated_at before update on public.%I for each row execute function public.touch_updated_at()',t);
 end loop;
end $$;

-- Apply least-privilege grants in addition to RLS. No authenticated direct writes.
do $$ declare t text; begin
 foreach t in array array['profiles','participants','contribution_cycles','cycle_participants','contribution_obligations','payments','payment_reversals','payment_proofs','audit_logs','application_settings'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon, authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 end loop;
end $$;
create policy profile_read on public.profiles for select to authenticated using (
 id = (select auth.uid()) or (select public.current_staff_role()) = 'super_admin'
);
do $$ declare t text; begin
 foreach t in array array['participants','contribution_cycles','cycle_participants','contribution_obligations','payments','payment_reversals','application_settings'] loop
 execute format('create policy staff_read on public.%I for select to authenticated using ((select public.current_staff_role()) is not null)',t);
 end loop;
end $$;
create policy proof_read on public.payment_proofs for select to authenticated using ((select public.current_staff_role()) in ('super_admin','admin'));
create policy audit_read on public.audit_logs for select to authenticated using ((select public.current_staff_role()) = 'super_admin');

create function public.set_staff_access(target_id uuid, new_role public.staff_role, active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare old_profile public.profiles;
begin
 -- Lock role mutations in a consistent order, including concurrent callers.
 perform id from public.profiles order by id for update;
 if public.current_staff_role() is distinct from 'super_admin'::public.staff_role then raise exception 'Forbidden' using errcode='42501'; end if;
 if target_id = auth.uid() then raise exception 'Cannot change your own access'; end if;
 if new_role is null or active is null then raise exception 'Role and access are required'; end if;
 select * into strict old_profile from public.profiles where id=target_id;
 if old_profile.role='super_admin' and old_profile.is_active and (new_role <> 'super_admin' or not active)
 and not exists(select 1 from public.profiles where id<>target_id and role='super_admin' and is_active) then raise exception 'Last super administrator'; end if;
 update public.profiles set role=new_role,is_active=active where id=target_id;
 insert into public.audit_logs(actor_id,action,entity_type,entity_id,previous_values,new_values)
 values(auth.uid(),'staff_access_changed','profiles',target_id,
 jsonb_build_object('role',old_profile.role,'is_active',old_profile.is_active),jsonb_build_object('role',new_role,'is_active',active));
end;
$$;
revoke all on function public.set_staff_access(uuid,public.staff_role,boolean) from public, anon;
grant execute on function public.set_staff_access(uuid,public.staff_role,boolean) to authenticated;

-- Private and closed to client uploads until phase-three evidence validation.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('payment-proofs','payment-proofs',false,10485760,array['image/jpeg','image/png','application/pdf']);
create policy staff_proof_download on storage.objects for select to authenticated using (
 bucket_id='payment-proofs' and (select public.current_staff_role()) in ('super_admin','admin')
 and exists(select 1 from public.payment_proofs p where p.storage_bucket=bucket_id and p.object_path=name)
);
commit;
