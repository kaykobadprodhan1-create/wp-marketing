# WhatsApp Campaign Hub

An internal WhatsApp campaign management portal prototype built with Next.js. Designed for Excel/CSV contact imports, campaign planning, multi-number readiness and future provider integration.

## Current status

This is a **frontend prototype**. Contact imports and campaign drafts are held in browser memory and are not persisted. No messages are sent. The WhatsApp number, template, scheduler and reporting screens are placeholders until backend and provider integration are completed.

## Stack

- Next.js App Router + TypeScript
- React
- Supabase (planned database and authentication)
- XLSX (Excel/CSV import and export)
- Vercel-ready frontend

## Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000.

## Deploy to Vercel

1. Import this GitHub repository into Vercel.
2. Select the Next.js framework preset.
3. Add the environment variables from `.env.example` when the backend is configured.
4. Deploy.

A Vercel deployment alone does not provide a durable background worker. For production-scale campaigns (target: 10,000 messages/day), run the queue consumer on a persistent worker service or managed queue platform rather than relying on long-running Vercel functions.

## Next implementation milestones

1. Supabase schema, authentication, row-level security and persistent contact imports.
2. Contact consent evidence, opt-out/suppression list, E.164 phone normalization and duplicate checks.
3. Provider adapter interface and official WhatsApp Business API provider integration.
4. Approved template sync and campaign audience/template preview.
5. Durable queue worker, per-number rate limits, idempotency, retries and scheduled execution.
6. Signed webhooks, delivery receipts, reconciliation and reports.
7. Roles, audit logs, backup/retention policies and load tests.

## Responsible messaging

Use only contacts who have provided valid permission for the intended messages. Provide a clear opt-out path and suppress opted-out contacts. Follow WhatsApp Business Platform policies and applicable privacy/marketing rules in the countries where recipients are located. Do not use unofficial WhatsApp Web automation or rotate numbers to bypass platform limits.

## Environment variables

See `.env.example`. Never commit provider credentials, Supabase service-role keys or webhook secrets.


## Supabase setup (database + authentication)

1. Create a Supabase project for this internal workspace.
2. Open **SQL Editor**, paste the complete `supabase/schema.sql` file, and run it.
3. In **Project Settings → API**, copy the Project URL and the public anon/publishable key.
4. In **Vercel → wp-marketing → Settings → Environment Variables**, add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (use the project's public anon/publishable key)
5. Apply the variables to Production (and Preview if needed), then redeploy.
6. Open the deployed site and create the first account. Confirm its email if email confirmation is enabled.
7. In Supabase SQL Editor, promote that trusted account to Super Admin:

```sql
update public.profiles
set role = 'super_admin'
where id = (
  select id from auth.users where email = 'YOUR_ADMIN_EMAIL'
);
```

8. For an internal-only system, disable public sign-ups after creating the first account. Add future team members through Supabase Auth invitations, then assign their roles in `public.profiles`.

### Current implementation boundary

The sign-in/sign-up gate and role lookup are connected to Supabase. The schema creates profiles, contacts, consent/suppression records, groups, campaigns, provider configuration tables, event records and audit logs with RLS. The existing contact-import and campaign screens still need their final database read/write wiring; do not treat the current browser-side draft/import display as persistent until that milestone is completed.

Never put a Supabase service-role key in a `NEXT_PUBLIC_*` variable or browser code. The browser uses only the public anon/publishable key; privileged operations belong in trusted server-side code.
