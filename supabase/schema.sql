-- Initial persistence schema for Campaign Hub.
-- Apply in a Supabase SQL project only after reviewing the access policies for your team.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null default 'operator' check (role in ('super_admin','admin','campaign_manager','approver','operator','viewer')),
  created_at timestamptz not null default now()
);

create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  phone_e164 text not null unique,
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
  phone_e164 text primary key,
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
  status text not null default 'draft' check (status in ('draft','pending_approval','scheduled','sending','paused','completed','cancelled','failed')),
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
  status text not null default 'queued' check (status in ('queued','sending','sent','delivered','read','failed','skipped','opted_out')),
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

create index if not exists idx_campaigns_status_schedule on public.campaigns(status, scheduled_at);
create index if not exists idx_recipients_campaign_status on public.campaign_recipients(campaign_id, status);
create index if not exists idx_consents_contact_purpose on public.contact_consents(contact_id, purpose, captured_at desc);

-- Enable RLS before exposing tables to client-side Supabase access.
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

-- No permissive policies are created here intentionally. Add authenticated policies
-- aligned with your organization's role model before enabling browser DB access.
