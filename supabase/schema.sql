-- Campaign Hub: secure baseline schema for a single internal workspace.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null default 'operator'
    check (role in ('super_admin','admin','campaign_manager','approver','operator','viewer')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), 'operator')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.current_user_role()
returns text language sql stable security definer set search_path = ''
as $$
  select role from public.profiles where id = (select auth.uid())
$$;

create or replace function public.has_workspace_role(allowed_roles text[])
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(public.current_user_role() = any(allowed_roles), false)
$$;

create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  phone_e164 text not null unique check (phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'),
  full_name text,
  email text,
  source text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.contact_consents (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts(id) on delete cascade,
  purpose text not null,
  status text not null check (status in ('granted','withdrawn')),
  evidence text,
  captured_at timestamptz not null default now(),
  captured_by uuid references auth.users(id)
);
create table if not exists public.suppression_list (
  phone_e164 text primary key check (phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'),
  reason text not null default 'opt_out',
  created_at timestamptz not null default now()
);
create table if not exists public.contact_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create table if not exists public.contact_group_members (
  group_id uuid not null references public.contact_groups(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, contact_id)
);
create table if not exists public.whatsapp_numbers (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  phone_number_id text,
  display_phone text,
  provider text not null,
  status text not null default 'pending' check (status in ('pending','connected','paused','disabled')),
  daily_limit integer,
  created_at timestamptz not null default now()
);
create table if not exists public.message_templates (
  id uuid primary key default gen_random_uuid(),
  provider_template_id text,
  name text not null,
  language text not null default 'en',
  category text,
  status text not null default 'pending',
  components jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  status text not null default 'draft'
    check (status in ('draft','pending_approval','scheduled','sending','paused','completed','cancelled','failed')),
  group_id uuid references public.contact_groups(id),
  template_id uuid references public.message_templates(id),
  scheduled_at timestamptz,
  created_by uuid references auth.users(id),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  contact_id uuid not null references public.contacts(id),
  whatsapp_number_id uuid references public.whatsapp_numbers(id),
  provider_message_id text unique,
  status text not null default 'queued'
    check (status in ('queued','sending','sent','delivered','read','failed','skipped','opted_out')),
  error_code text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, contact_id)
);
create table if not exists public.message_events (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid references public.campaign_recipients(id) on delete cascade,
  provider_event_id text unique,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_campaigns_status_schedule on public.campaigns(status, scheduled_at);
create index if not exists idx_recipients_campaign_status on public.campaign_recipients(campaign_id, status);
create index if not exists idx_consents_contact_purpose on public.contact_consents(contact_id, purpose, captured_at desc);

alter table public.profiles enable row level security;
alter table public.contacts enable row level security;
alter table public.contact_consents enable row level security;
alter table public.suppression_list enable row level security;
alter table public.contact_groups enable row level security;
alter table public.contact_group_members enable row level security;
alter table public.whatsapp_numbers enable row level security;
alter table public.message_templates enable row level security;
alter table public.campaigns enable row level security;
alter table public.campaign_recipients enable row level security;
alter table public.message_events enable row level security;
alter table public.audit_logs enable row level security;

-- Profiles: users can read their own role; admins can read/manage team profiles.
drop policy if exists "profile self read" on public.profiles;
create policy "profile self read" on public.profiles for select to authenticated
using (id = (select auth.uid()) or public.has_workspace_role(array['super_admin','admin']));
drop policy if exists "admins update profiles" on public.profiles;
create policy "admins update profiles" on public.profiles for update to authenticated
using (public.has_workspace_role(array['super_admin','admin']))
with check (public.has_workspace_role(array['super_admin','admin']));

-- Contacts are visible to workspace members; viewers are read-only.
drop policy if exists "workspace read contacts" on public.contacts;
create policy "workspace read contacts" on public.contacts for select to authenticated using (true);
drop policy if exists "operators manage contacts" on public.contacts;
create policy "operators manage contacts" on public.contacts for all to authenticated
using (public.has_workspace_role(array['super_admin','admin','campaign_manager','operator']))
with check (public.has_workspace_role(array['super_admin','admin','campaign_manager','operator']));

drop policy if exists "workspace read consents" on public.contact_consents;
create policy "workspace read consents" on public.contact_consents for select to authenticated using (true);
drop policy if exists "operators manage consents" on public.contact_consents;
create policy "operators manage consents" on public.contact_consents for all to authenticated
using (public.has_workspace_role(array['super_admin','admin','campaign_manager','operator']))
with check (public.has_workspace_role(array['super_admin','admin','campaign_manager','operator']));

drop policy if exists "workspace read suppression" on public.suppression_list;
create policy "workspace read suppression" on public.suppression_list for select to authenticated using (true);
drop policy if exists "admins manage suppression" on public.suppression_list;
create policy "admins manage suppression" on public.suppression_list for all to authenticated
using (public.has_workspace_role(array['super_admin','admin']))
with check (public.has_workspace_role(array['super_admin','admin']));

drop policy if exists "workspace read groups" on public.contact_groups;
create policy "workspace read groups" on public.contact_groups for select to authenticated using (true);
drop policy if exists "operators manage groups" on public.contact_groups;
create policy "operators manage groups" on public.contact_groups for all to authenticated
using (public.has_workspace_role(array['super_admin','admin','campaign_manager','operator']))
with check (public.has_workspace_role(array['super_admin','admin','campaign_manager','operator']));

drop policy if exists "workspace read group members" on public.contact_group_members;
create policy "workspace read group members" on public.contact_group_members for select to authenticated using (true);
drop policy if exists "operators manage group members" on public.contact_group_members;
create policy "operators manage group members" on public.contact_group_members for all to authenticated
using (public.has_workspace_role(array['super_admin','admin','campaign_manager','operator']))
with check (public.has_workspace_role(array['super_admin','admin','campaign_manager','operator']));

drop policy if exists "workspace read numbers" on public.whatsapp_numbers;
create policy "workspace read numbers" on public.whatsapp_numbers for select to authenticated using (true);
drop policy if exists "admins manage numbers" on public.whatsapp_numbers;
create policy "admins manage numbers" on public.whatsapp_numbers for all to authenticated
using (public.has_workspace_role(array['super_admin','admin']))
with check (public.has_workspace_role(array['super_admin','admin']));

drop policy if exists "workspace read templates" on public.message_templates;
create policy "workspace read templates" on public.message_templates for select to authenticated using (true);
drop policy if exists "admins manage templates" on public.message_templates;
create policy "admins manage templates" on public.message_templates for all to authenticated
using (public.has_workspace_role(array['super_admin','admin']))
with check (public.has_workspace_role(array['super_admin','admin']));

drop policy if exists "workspace read campaigns" on public.campaigns;
create policy "workspace read campaigns" on public.campaigns for select to authenticated using (true);
drop policy if exists "campaign team manage drafts" on public.campaigns for all to authenticated
using (public.has_workspace_role(array['super_admin','admin','campaign_manager','operator']))
with check (public.has_workspace_role(array['super_admin','admin','campaign_manager','operator']));
drop policy if exists "approvers approve campaigns" on public.campaigns;
create policy "approvers approve campaigns" on public.campaigns for update to authenticated
using (public.has_workspace_role(array['super_admin','admin','approver']))
with check (public.has_workspace_role(array['super_admin','admin','approver']));

drop policy if exists "workspace read recipients" on public.campaign_recipients;
create policy "workspace read recipients" on public.campaign_recipients for select to authenticated using (true);
drop policy if exists "admins manage recipients" on public.campaign_recipients;
create policy "admins manage recipients" on public.campaign_recipients for all to authenticated
using (public.has_workspace_role(array['super_admin','admin']))
with check (public.has_workspace_role(array['super_admin','admin']));

drop policy if exists "workspace read message events" on public.message_events;
create policy "workspace read message events" on public.message_events for select to authenticated using (true);
drop policy if exists "admins manage message events" on public.message_events;
create policy "admins manage message events" on public.message_events for all to authenticated
using (public.has_workspace_role(array['super_admin','admin']))
with check (public.has_workspace_role(array['super_admin','admin']));

drop policy if exists "admins read audit logs" on public.audit_logs;
create policy "admins read audit logs" on public.audit_logs for select to authenticated
using (public.has_workspace_role(array['super_admin','admin']));
drop policy if exists "workspace insert audit logs" on public.audit_logs;
create policy "workspace insert audit logs" on public.audit_logs for insert to authenticated
with check (actor_id = (select auth.uid()));

-- New accounts default to operator. Promote the first trusted account manually in SQL:
-- update public.profiles set role = 'super_admin' where id = (select id from auth.users where email = 'YOUR_ADMIN_EMAIL');
