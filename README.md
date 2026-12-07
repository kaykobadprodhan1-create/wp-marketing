# WhatsApp Campaign Hub

Internal WhatsApp campaign operations portal built with Next.js, Firebase Authentication and Cloud Firestore.

## Current status

Authentication is prepared for Firebase Email/Password. Firestore security rules and the initial collection model are included. Contact imports and campaign drafts in the current UI are still browser-memory only; they are not yet persisted. No WhatsApp messages are sent.

## Stack
- Next.js App Router + TypeScript
- Firebase Authentication (Email/Password)
- Cloud Firestore
- XLSX (Excel/CSV import and export)
- Vercel frontend hosting

## Firebase setup

1. Create a Firebase project at https://console.firebase.google.com/.
2. Add a **Web App** in Project Settings and copy its Firebase config.
3. In **Authentication → Sign-in method**, enable **Email/Password**.
4. In **Firestore Database**, create a database.
5. Deploy the rules in `firestore.rules` using the Firebase Console Rules tab or Firebase CLI.
6. In Vercel → project `wp-marketing` → Settings → Environment Variables, add all six values from `.env.example`.
7. Redeploy the latest GitHub commit.
8. Open the site and create the first account. New accounts are assigned the Operator role.
9. Promote the trusted first administrator by editing that account's `users/{uid}` document in Firestore and changing `role` to `super_admin`. Obtain the UID from Firebase Authentication → Users. Do not allow users to edit their own role.
10. For initial bootstrap only, set `NEXT_PUBLIC_ALLOW_SIGNUP=true` in Vercel, redeploy, create your first account, then change it back to `false` and redeploy. The sign-up control will disappear and new registrations will be blocked in the UI. Firebase Authentication itself does not provide a universal public-sign-up toggle for this client flow, so keep this flag disabled after bootstrap.
11. Promote the first trusted account by changing its `users/{uid}` document role to `super_admin` in the Firebase Console. Role changes are intentionally blocked by Firestore rules for normal client sessions; use the Firebase Console or a trusted Admin SDK workflow for staff role changes.

Firebase web config values are identifiers intended for client-side use; Firestore Security Rules protect the data. Never put a Firebase service-account private key or Admin SDK credential in a `NEXT_PUBLIC_*` variable or browser code.

## Firestore collections

- `users`: email and role
- `contacts`, `contactConsents`, `suppressionList`
- `contactGroups`
- `whatsappNumbers`, `messageTemplates`
- `campaigns`, `campaignRecipients`
- `messageEvents`, `auditLogs`

The included rules grant read access to signed-in workspace members and restrict writes by role. This is a single-workspace baseline, not multi-tenant isolation. For production, harden administrator provisioning (prefer server-managed custom claims or a trusted admin workflow), add audit coverage, and test every rule.

## Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

## Production architecture notes

A Vercel deployment alone is not a durable background worker. For the 10,000-message/day target, use a durable queue and persistent worker, provider-side throughput approval, idempotency, per-number rate limits, retry handling and signed webhooks. Firestore Spark free quota is not a reliable production capacity plan for high-volume campaign events; monitor usage and budget before launch. Vercel Hobby is also not suitable for a commercial company workload—use an eligible paid plan for production.

Use only an authorized WhatsApp Business Platform provider. Require valid opt-in for each message purpose, honor opt-outs immediately, and never use unofficial WhatsApp Web automation or number rotation to bypass platform limits.

## Environment variables

See `.env.example`. Set `NEXT_PUBLIC_ALLOW_SIGNUP=true` only during the initial administrator bootstrap; keep it false afterward. No provider credentials or server-side secrets belong in the browser.
