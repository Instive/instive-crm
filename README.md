# Instive CRM

A first MVP of the internal Instive sales workspace: daily follow-ups, prospects, companies, pipeline, contact imports and activity analytics. Next.js App Router, TypeScript, Supabase Auth/PostgreSQL, custom responsive CSS, Lucide, Papa Parse and ExcelJS. No separate backend server required.

## Run locally

1. Install Node.js 22. Run `npm install`.
2. Create a Supabase project (PostgreSQL 15 or newer). Run `supabase/migrations/001_crm.sql` once in the SQL editor.
3. Copy `.env.example` to `.env.local` and set the project URL and public publishable/anon key (never a service-role key).
4. In Supabase Authentication settings, disable public sign-ups and enable email/password. Create users with secure passwords in Authentication > Users.
5. In the SQL editor, create the workspace and assign your Auth user UUID (replace placeholders):

```sql
insert into public.workspaces (name) values ('Instive AI') returning id;
insert into public.workspace_members (workspace_id,user_id,role)
values ('WORKSPACE_UUID','AUTH_USER_UUID','admin');
```

Add further members via the same statement with role `member`. Memberships are administrator-provisioned; both roles currently have identical CRUD privileges on CRM data within their workspace. They cannot manage memberships from the app. Assignment is a free-text owner label rather than access restriction.

6. Run `npm run dev`; visit http://localhost:3000. Sign in.
7. Run `npm test`, `npm run typecheck`, `npm run build` before deployment.

## Deploy on Vercel

Make the repository private first. Import Instive/instive-crm in Vercel, select Next.js, use Node 22, set both environment variables from `.env.example`, and deploy. Use a commercial-eligible Vercel plan. Add `crm.instive.ai` in Settings > Domains and follow DNS instructions. Set Supabase Auth Site URL to the deployed origin. Do not commit real keys or lead files. Use a separate Supabase project for development and configure backups before importing business data.

## Import format

First row of XLSX/CSV/TSV must contain headers. Common header aliases include Name, First Name, Last Name, Company, Job Title, Email, Phone, LinkedIn URL, Country, Industry, Source, Type, Priority, Notes. The first sheet of XLSX is used; old `.xls` is unsupported. Simple text paste supports blank-line separated blocks with a name, a `Role at Company` line, email and LinkedIn URL; source text is retained as notes. More complex paste needs manual correction. Preview allows editing the name, company, email, and LinkedIn URL. Duplicate checking skips email, phone, LinkedIn and name+company matches. Email uniqueness is database-enforced; other checks are client-side and can race on concurrent imports. Export uses CSV formula escaping.

## Scope and limitations

- Today shows due, overdue, upcoming, new and unscheduled active prospects. The Follow-ups page shows scheduled actions grouped by date, with a 7-day, 30-day or all-upcoming window and priority filter. Dates are local calendar dates; the window includes weekends. Reschedule opens contact editing and snooze moves the current due date (or today, if overdue) one business day forward. Outreach activity updates status and next date atomically; date defaults are editable and skip weekends, not holidays.
- Contacts and interaction history are workspace-shared under row-level security. The app stores a single next action on each contact, not a full task queue per contact.
- Companies are grouped by name with optional company metadata. Deals support a single linked contact, type, stage, value and expected close date; stage is edited in a form, not dragged.
- Analytics are all-time counts and status/channel breakdowns. Campaign tracking, AI parsing, Gmail, calendar sync, automatic lead generation, reminders, enrichment, lead scoring and fine-grained team roles are future work.
- Browser reads/writes Supabase directly with authenticated RLS; there are no privileged server keys. The application loads workspace records with paginated requests, but the UI renders the resulting list client-side; large databases will need server-side filtering/virtualization.
- The repository was built in an environment unable to download npm dependencies. Pure model tests passed, but the full Next.js build, browser flows and live RLS migration have not been verified. Treat as an MVP source handoff, not a production-certified release. Test with dummy records and two different workspaces before real data.

## Initial push (if repository is empty)

```bash
git init -b main
git add .
git commit -m "Build Instive CRM MVP"
git remote add origin https://github.com/Instive/instive-crm.git
git push -u origin main
```

If the remote is no longer empty, clone it and copy these files into a branch instead of overwriting existing work.

## Daily outreach planner (v0.3)

Today and Outreach show scheduled active tasks, prioritizing due warm follow-ups before first outreach. Default daily caps: 5 new DMs/connection requests and 12 follow-up messages. Drafts use the saved contact research campaign and historical message notes, or a conservative role-based template. Review current LinkedIn profile and conversation first; no messages are automatically sent. Only confirmed manual sending records an activity and updates the next date via the existing RLS-protected log_activity RPC. Initial DM: +3 business days; connection request: check acceptance +5 business days; first follow-up: +5 business days; second unanswered follow-up: pause. Replied contacts may need a custom next action; record reply and review. Draft edits are local until logged as the sent message. Future scheduling uses existing contacts.next_date; the app never bulk contacts LinkedIn or claims that research-only profiles are current. No new database schema required.

## Outreach personalization guard (v0.5)

The dashboard never substitutes a generic, campaign-based opener/follow-up for a researched message. The assistant's prospect-by-prospect research stores `Personalized checked`, `Personalized basis` (latest activity UUID or `none`), `Personalized status`, `Personalized insight`, `Personalized source`, `Personalized draft`, and for initial outreach `Personalized connection` in contact notes. The app only displays that draft while the recorded stage and latest activity still match, and never repeats an exactly logged sent draft. Previous contextual `Outreach draft` or `Suggested LinkedIn follow-up` lines are permitted only when there is no logged outbound activity. An old researched opener is never recycled as a follow-up. Missing or stale drafts are explicitly marked for individualized research; the user can still open the conversation, reschedule, or log a reply. Connection-request drafts require the user to verify acceptance before a first DM. No messages are automatically sent.

## Connection requests without prepared DM drafts

An active `New` prospect always exposes **Not connected? Send a connection request** when no outreach or reply has been logged, even if the researched DM is unavailable. The user can paste a personalized optional note or send without a note. **Mark request sent** requires explicit confirmation that the actual LinkedIn request was sent; it logs the action and schedules an acceptance check through the existing RPC. Existing sent requests and non-New/paused contacts cannot issue another request from the card. No automated sending and no generic prefilled text.

## More LinkedIn outbounds — unscheduled fallback

When the next scheduled New batch is exhausted, **Assign More Outbounds** draws from eligible unscheduled New contacts with a LinkedIn personal profile, a populated organization/role and existing research, prioritizing High then Medium. It can top up a partial future batch. Company-level deduplication excludes companies with active, already scheduled, paused or declined contacts, and contacts with recorded LinkedIn outreach or replies. Country subdomains such as `uk.linkedin.com/in/...` are supported. The button verifies current CRM records and activities before changing tasks; it does **not** send any messages. The **Add LinkedIn prospect** action provides a manual way to grow the pool when no qualified prospects remain, and preassigns the new contact to today's additional queue once it is saved with a valid profile. No external enrichment credits or automatic discovery are used.

### Outreach availability and completed counts

The Today dashboard labels its large New-prospect metric as **Unscheduled prospects — not all LinkedIn-ready**, rather than falsely calling every imported lead ready to contact. Assignment availability includes an explicit count of eligible prospects, those without LinkedIn profiles and those blocked because a colleague at that company is already active or scheduled. Sent message totals and today's pending tasks are now displayed separately, so completed or rescheduled work is not incorrectly shown as outstanding daily quota. The **Add LinkedIn prospect** button opens an unscheduled contact form; saving an incomplete contact does not automatically inflate today's capacity.

## LinkedIn archive history review (Nov 2026)

A confirmed LinkedIn connection is **not proof** that an opener was sent. Imported qualified connections carry `LinkedIn connection verified:` and `LinkedIn opener history: NOT VERIFIED` notes; those prospects remain unscheduled and cannot be auto-assigned or shown a sendable draft until someone reviews their actual LinkedIn conversation. The Today screen contains a collapsible **LinkedIn connection history review** panel with links to the connection and explicit user-verified choices: **No previous opener** makes a prospect eligible for manual assignment; **Already messaged** records the user's statement, changes status to Contacted, and does not invent a message date or schedule a follow-up. Confirmed connections and outgoing invitations shown in the archive disable duplicate connection requests. Invitations alone are not proof of acceptance. These controls do not access or send LinkedIn DMs, and they preserve existing outreach history and dates.

## Record manually sent LinkedIn actions without a draft

Every active outreach card has independent **Record message sent** and **Record connection request sent** controls, including cards showing 'Personalization required'. A short form records First DM, Follow-up DM or connection request; actual sent date; and optional verbatim text/context. These controls **never send a LinkedIn message**. The app checks the live contact/activity record, asks for user confirmation, prevents a duplicate logged connection request/first DM, and saves the activity via the existing authenticated `log_activity` RPC. For an action sent today, standard follow-up timing applies; historical actions do not invent a new follow-up or rewrite a future scheduled date. The actual send date is stored explicitly in activity notes, while the CRM creation timestamp represents when it was recorded; daily 'sent today' metrics use the actual date rather than backfill time. If already connected, recording a prior request is historical bookkeeping only, never a suggestion to send another request. Closed/opted-out contacts remain protected.

### Scheduler-only personalized LinkedIn drafts

The CRM does not call an AI model or expose any AI research API. The weekday Instive outreach planner (8:00 AM IST, Monday–Friday) researches prospects using allowed public sources and writes stage- and activity-bound personalized drafts directly into the existing Supabase `contacts.notes` fields. It researches scheduled tasks and maintains at least 15–20 additional eligible, unscheduled, prepared prospects whenever sufficient verified candidates exist. The CRM remains a read/write task tracker. **Assign More Outbounds** assigns only contacts whose existing research drafts are valid for the current CRM status and latest activity; it cannot produce an unresearched generic opener. Missing drafts display `Personalization required` and are handled by the weekday planner. Review the LinkedIn thread before manual sending. The scheduler never sends messages or connection requests.


## Clients & Payments — lightweight retainer billing

The CRM now includes separate Clients and Payments tabs.

1. Add a billing client with contact email, monthly retainer, billing date (1–28), due-day offset, currency, active/inactive state, reminder channel (email/WhatsApp/off), and an optional external checkout link.
2. In Payments, select the billing month and click Generate monthly invoices. This is idempotent and doesn't duplicate existing client/month invoices. Or create an invoice manually from a client card with an overridden amount/description.
3. Copy or view each unique /pay/{random UUID} invoice request URL. The public page contains only a limited company/invoice summary. A real online checkout button appears ONLY when you paste a valid HTTPS provider checkout URL for that invoice (for example a checkout link generated inside Razorpay or Wise). The CRM DOES NOT create a charge, collect card data, or process settlement.
4. Track unpaid, overdue and paid; mark payments received manually only after checking bank/provider records. Invoice links can be disabled. Void preserves the record but disables its public page.
5. Reminders due are calculated from each client's configured reminder lead time; selecting Prepare email/WhatsApp opens the owner's messaging app with a ready message, while Mark sent records a reminder only after the user confirms actual sending. The CRM does not email or WhatsApp clients automatically.

The Supabase migration is supabase/migrations/002_billing.sql and was applied to the connected Instive production project on December 27, 2026. Both billing tables use workspace membership RLS. The narrowly scoped public_payment_request function uses a random share token to return non-sensitive invoice fields without a login; it never returns workspace IDs, emails or internal notes. The URL can be revoked per invoice with Disable link. Do not publish private payment-request URLs in search engines. The public page has a noindex directive. This is payment-request tracking, NOT a replacement for legally compliant GST/VAT tax invoicing, card-processing compliance, or bookkeeping.

Run npm test, npm run typecheck and npm run build before deploying. Test a dummy client and monthly period before onboarding real billing customers.


## Automated billing and owner email (Dec 2026)

**Vercel cron:** GET /api/cron/billing at **03:30 UTC / 09:00 IST every day** (Vercel Hobby may delay within the scheduled hour). Secured with server-only `CRON_SECRET` as a Bearer token; unauthorized requests return 401. A server-only Supabase service-role key calls the **idempotent** `generate_due_retainer_invoices` RPC for one hardcoded Instive workspace. It issues monthly invoices only once their actual configured billing date is reached (first month uses agreement start date), never before, and excludes one-time clients. Ended/paused/zero-retainer agreements are excluded. Past invoices and user-managed statuses are preserved; no automatic backfill of historic months.

**Email delivery:** When new invoices or due/overdue unpaid invoices need action, the cron sends a **single owner-only digest** to `tahilbansal1@gmail.com` via Resend and saves the delivery ID by date. The payload includes invoice amounts/dates and a CRM link. No client emails or payment links are sent automatically. A provider idempotency key helps protect against duplicate retries. When sending is unconfigured, invoice generation still works and the endpoint reports `email: not_configured` (not a false success).

**First-time Resend setup:** Add and verify the `instive.ai` sender domain at [Resend Domains](https://resend.com/domains), including the DNS records shown by Resend. Create a scoped **send-only API key** in Resend. In Vercel project `instive-crm` → Settings → Environment Variables, add `RESEND_API_KEY` as an encrypted Production variable; `BILLING_FROM_EMAIL` is prefilled with `Instive Billing <billing@instive.ai>` but requires a verified sender domain. `CRON_SECRET`, `BILLING_REMINDER_TO`, and `BILLING_CRM_URL` are configured as Production-only server variables. Redeploy after adding the API key. Never paste email provider keys in chats, public `NEXT_PUBLIC_` variables, or the repository.

**Test:** GitHub tests, production build, verify unauthenticated GET 401; use Vercel Cron dashboard to inspect run and logs after release. The handler does not run retroactively or send a test email automatically on deployment. Confirm Resend send and delivery IDs before claiming live email notifications.

### Professional invoice PDF export

From **Payments → Invoices → Download PDF**, generate an A4, downloadable PDF in the browser for any existing invoice (including paid invoices). Uses the `pdf-lib` package locally in the browser, with no AI API and no server-side PDF rendering. The PDF displays the Instive issuer details provided by the user: **Instive AI Technologies Pvt. Ltd.**, **63, Kesar Bagh, Patiala, Punjab - 147001**, **hello@instiveai.com**. It includes the invoice number, issue/due dates, client *Bill To* company, billing email/address, service period, description, payment status, amount, and total due. The client's billing address can be edited under **Clients**; new invoices snapshot that recipient information on creation. Old invoices fall back to the current client billing address if their original snapshot was blank. No fabricated GST registration, tax rates, or bank details are added. This PDF is a professional payment invoice, not automatically a GST-compliant tax invoice; add real tax/registration requirements before using it for statutory filing. For display compatibility, currency codes (e.g., INR) are used rather than unsupported Helvetica currency symbols. No invoice is modified or payment sent when downloading.

### Invoice PDF monochrome refinements (Dec 2026)

Download PDF produces a minimalist all-white A4 layout with dark ink, light gray rules, no filled banners or colored boxes, and no payment-information section. Missing billing addresses are simply omitted. The CRM **Clients** cards now show the billing address or an **Add billing address** action; the editing form contains an optional multiline address used for future PDFs. Existing invoice records use their recipient snapshots and fall back to the latest client address if not previously captured. The PDF's text sanitization now maps the middle dot in saved descriptions (for example `Monthly retainer · 2026-12`) to a printable hyphen rather than an unsupported-character question mark. No invoice data changes, fees, or emails are triggered by downloading.
