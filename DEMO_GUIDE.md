# LeadPulse SaaS — 3-Minute Demo Walkthrough Guide

This script walks through the complete end-to-end LeadPulse SaaS platform in approximately **3 minutes** on a local Windows machine (no Docker).

---

## Pre-Demo Checklist (30 seconds before recording)

1. Confirm PostgreSQL 17 (`postgresql-x64-17`) and Memurai (`Memurai`) services are running:
   ```powershell
   npm run check:infra
   ```
2. Ensure `leadpulse` is migrated and seeded:
   ```powershell
   npm run db:migrate
   npm run db:seed
   ```
3. Start backend and frontend together:
   ```powershell
   npm run dev
   ```
4. Open two browser tabs:
   - Tab 1: `http://localhost:5173/login` (LeadPulse Portal)
   - Tab 2: `http://127.0.0.1:4000/api/docs` (Interactive Swagger OpenAPI 3.0 UI)
5. *(Optional for live external calls)* Set `PAGESPEED_API_KEY`, Ethereal `SMTP_*`, and Stripe Test `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET` in `backend/.env` and run `stripe listen --forward-to http://127.0.0.1:4000/api/v1/webhooks/stripe`.

---

## Timed 3-Minute Walkthrough

### 1. Login as ADMIN & Dashboard Overview (`0:00 – 0:20`)
- Sign in on `http://localhost:5173/login` using the seeded `ADMIN` account (`admin@leadpulse.local`; local password in `backend/prisma/seed.ts`).
- Point out:
  - In-memory Access JWT + `HttpOnly; SameSite=Strict` refresh cookie (zero tokens in `localStorage`).
  - **Dashboard** displaying live workspace name (**LeadPulse Demo Agency**), `PRO` plan badge, live **25 audit credits** pill, real PostgreSQL status counts across the 15 seeded B2B leads, and the **Top Opportunity Leads** table.

### 2. Lead Management — Search, Filter, Sort & Create (`0:20 – 0:45`)
- Navigate to **Leads & Audits** (`/leads`).
- Filter by status (`AUDITED` / `NEW`), enter a search term (e.g., `acme`), and change sort order to **Opportunity score (Desc)** to show server-side pagination and filtering.
- Click **Add Lead**, enter a public prospect domain (e.g., `example.com`), assign it to a team member from the live workspace user list, and submit (`201 Created`).
- Mention that private IPs (`127.0.0.1`, `169.254.169.254`, `localhost`) are rejected by SSRF validation.

### 3. Run Website Audit & Inspect Report (`0:45 – 1:15`)
- Click **Audit** on a lead to open the **Audit Inspector Modal**.
- Click **Run API Audit**.
- Point out the persisted **Audit Report**:
  - **Live Audit** badge + execution latency, `1` credit deducted, and the header credit pill updating immediately.
  - Lighthouse **Performance** and **SEO** progress bars, deterministic **Opportunity Score**, **SSL Certificate Valid** badge, TLS protocol/expiry, HTTP status, latency, and expandable **Raw Audit Report Payload (JSONB)**.

### 4. Redis-Cached Audit & Credit Behavior (`1:15 – 1:35`)
- Immediately click **Run API Audit** a second time on the same lead (leaving **Force Refresh** unchecked).
- Highlight the **Redis Cached (`<15ms`)** badge (`audit:domain:{hostname}`, 24h TTL) and **`Credit charged: 0`** — proving external SSL/HTTP and PageSpeed calls were skipped with zero credit deduction.
- Point out the **Force Refresh (bypass 24h Redis cache)** toggle available exclusively to `ADMIN` and `MANAGER`.

### 5. Automated Email Outreach (`1:35 – 1:55`)
- Switch to the **Email Outreach** tab inside the Audit Inspector Modal.
- Enter a short custom intro note and click **Send Outreach Email**.
- Show the delivery confirmation banner (`messageId` and Ethereal preview link when SMTP is configured, or the explicit `502` non-mutating error handling when SMTP is unconfigured) and point out the lead status badge transitioning to **`CONTACTED`**.

### 6. Stripe Billing & Signed Webhook Fulfillment (`1:55 – 2:25`)
- Navigate to **Billing & Credits** (`/billing`).
- Show the workspace credit balance, Stripe Test Mode status badge, and server-authoritative **Audit Credit Packs** (`STARTER_50`, `GROWTH_200`, `AGENCY_500`).
- Explain the payment security flow: clicking **Purchase via Stripe** creates a server-side Stripe Test Checkout session (`sk_test_*` only); credits are **never** granted on client redirect, and are topped up strictly via raw-body HMAC-verified `POST /api/v1/webhooks/stripe` using PostgreSQL unique `WebhookEvent.externalEventId` idempotency.
- Scroll to the **ADMIN Billing Console** and click through **Webhook Audit Logs**, **Credit Ledger**, and **Quota Override** (demonstrating an atomic quota update).

### 7. Team Roles & RBAC Enforcement (`2:25 – 2:45`)
- Briefly open **Team** (`/team`) to show the active workspace members (`ADMIN`, `MANAGER`, `AGENT`) and `ADMIN`-only user provisioning form.
- Sign out and sign in as the seeded `AGENT` (`agent@leadpulse.local`).
- Show immediately:
  - Sidebar hides **Billing & Credits** and **Team** (navigating directly to `/billing` redirects to **Access Restricted**; backend also returns `403`).
  - **Leads & Audits** shows the **Agent View** banner with only assigned leads (`6` of `15`), hides **Add Lead**, **Edit**, **Delete**, bulk-select checkboxes, and **Force Refresh**.

### 8. Interactive Swagger OpenAPI 3.0 Documentation (`2:45 – 3:00`)
- Switch to Tab 2 (`http://127.0.0.1:4000/api/docs`).
- Scroll across the grouped API tags (**Authentication**, **Users**, **Leads**, **Audits**, **Outreach**, **Billing**, **Webhooks**), highlight the **Authorize (`bearerAuth`)** modal, and note the companion Postman v2.1 collection in `backend/postman/leadpulse.postman_collection.json`.

