# LeadPulse SaaS — B2B Domain Audit, Billing & Automated Outreach Engine

Production-structured, 100% strict TypeScript (`strict: true`) SaaS monorepo running natively on Windows with PostgreSQL 17, Memurai (Redis-compatible server), and direct `npm` scripts — **no Docker required**.

---

## Architecture Overview

- **Backend (`/backend`):** Node.js + Express 4 + Prisma ORM (PostgreSQL) + `ioredis` + Pino structured logging + Zod validation + Nodemailer + Stripe Test Mode SDK + Vitest & Supertest.
  - Strict layered architecture: `routes -> middlewares -> controllers -> services -> models` (zero Prisma imports in `routes/` or `controllers/`).
  - Security: `helmet()`, `100kb` payload caps, dynamic CORS whitelist with `credentials: true`, `bcryptjs` (12 rounds), 15m Access JWT + 7d `HttpOnly`/`SameSite=Strict` Refresh cookie with atomic rotation & token-family reuse revocation, Redis-backed route-specific rate limiters, XSS sanitization, and SSRF + DNS rebinding protection with IP-pinned probes & per-hop redirect revalidation.
- **Frontend (`/frontend`):** React 19 + Vite + Tailwind CSS v4 + Axios (in-memory JWT + single-flight 401 silent refresh concurrency queue) + TanStack Query + React Router v7 with RBAC route/component guards (`ADMIN`, `MANAGER`, `AGENT`), Dashboard, Leads/Audit Inspector/Bulk Audit/Outreach UI, Billing + ADMIN Console, and Team management.

---

## Native Windows Prerequisites (No Docker)

1. **Node.js 20+ & npm 10+** (verified on Node `v24.18.0`, npm `11.16.0`).
2. **PostgreSQL 17** running natively as a Windows service (`postgresql-x64-17` on `127.0.0.1:5432`) with two dedicated databases:
   ```powershell
   & "C:\Program Files\PostgreSQL\17\bin\psql.exe" -U postgres -h 127.0.0.1 -p 5432 -c "CREATE DATABASE leadpulse;"
   & "C:\Program Files\PostgreSQL\17\bin\psql.exe" -U postgres -h 127.0.0.1 -p 5432 -c "CREATE DATABASE leadpulse_test;"
   ```
3. **Redis-Compatible Native Windows Server (Memurai Developer):**
   ```powershell
   winget install --id Memurai.MemuraiDeveloper -e
   Get-Service -Name "Memurai"
   ```

---

## Quick Start (Windows PowerShell)

```powershell
# 1. Install dependencies across root, backend, and frontend
npm run install:all

# 2. Create local untracked environment files from templates
Copy-Item backend\.env.example backend\.env
Copy-Item backend\.env.test.example backend\.env.test
Copy-Item frontend\.env.example frontend\.env
```

Edit `backend\.env` and `backend\.env.test` locally (never commit `.env` files):
- Set your local PostgreSQL password in `DATABASE_URL` (`backend/.env` -> `leadpulse`, `backend/.env.test` -> `leadpulse_test`).
- Replace `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` with distinct 32+ character secrets.

```powershell
# 3. Verify local PostgreSQL (5432) and Memurai Redis (6379 +PONG)
npm run check:infra

# 4. Run Prisma migrations and idempotent seed (demo accounts + 15 B2B leads)
npm run db:migrate
npm run db:seed

# 5. Run typecheck, build, and full automated test suite
npm run typecheck
npm run build
npm test

# 6. Start backend API (and frontend dev server)
npm run dev:backend
# or both together:
npm run dev
```

---

## Seeded Demo Accounts (`leadpulse` Database)

| Role | Email | Password | Permissions |
| --- | --- | --- | --- |
| `ADMIN` | `admin@leadpulse.local` | `AdminPassword123!` | Full workspace management, delete leads, bulk audits, `forceRefresh`, billing checkout, webhook logs, transaction ledger, quota overrides |
| `MANAGER` | `manager@leadpulse.local` | `ManagerPassword123!` | Create/edit/assign leads, view all workspace leads, single & bulk audits, `forceRefresh`, outreach emails, Stripe Checkout |
| `AGENT` | `agent@leadpulse.local` | `AgentPassword123!` | View assigned leads only, run single-domain audits on assigned leads, send outreach emails on assigned leads (no billing route access; reads credit balance via `/auth/me`) |

---

## Optional External Integrations Setup (Safe Local Testing)

In `NODE_ENV=development` and `NODE_ENV=test`, the server boots cleanly without third-party keys and fails with explicit `502` diagnostics if an unconfigured external feature is invoked. In `NODE_ENV=production`, all external credentials are strictly required at boot.

### 1. SMTP Outreach Email (Free Dev Sandbox via Ethereal Email)
1. Create a free test inbox at https://ethereal.email/create.
2. Add the generated `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM` to `backend/.env`.
3. Call `POST /api/v1/leads/:id/send-email` on any audited lead; inspect the delivered branded HTML email using the returned `previewUrl` (or your configured SMTP provider such as Resend / SendGrid).

### 2. Stripe Test Mode Checkout & Local Webhooks
1. Copy your **Test Mode** secret key (`sk_test_...`) from the Stripe Dashboard into `STRIPE_SECRET_KEY` in `backend/.env`. *(Live keys `sk_live_*` are explicitly rejected by LeadPulse.)*
2. Install the Stripe CLI and forward webhooks to your local Express raw-body endpoint:
   ```powershell
   stripe login
   stripe listen --forward-to http://127.0.0.1:4000/api/v1/webhooks/stripe
   ```
3. Copy the printed webhook signing secret (`whsec_...`) into `STRIPE_WEBHOOK_SECRET` in `backend/.env` and restart `npm run dev:backend`.
4. Trigger a checkout via `POST /api/v1/billing/checkout` with `{ "packId": "STARTER_50" | "GROWTH_200" | "AGENCY_500" }`. Credits are fulfilled **strictly** via signature-verified, transactionally idempotent `POST /api/v1/webhooks/stripe` events (never on client redirect).

### 3. Google PageSpeed Insights v5
1. Enable the PageSpeed Insights API in Google Cloud Console and generate an API key.
2. Set `PAGESPEED_API_KEY` in `backend/.env` (never exposed in logs, errors, or persisted payloads).

---

## Database Indexes & Caching Strategy

- **Explicit PostgreSQL Indexes (`backend/prisma/schema.prisma`):**
  - `Lead(status, createdAt)` & `Lead(workspaceId, status, createdAt)` — fast filtered & sorted lead pagination.
  - `Lead(domain)` & `Lead(workspaceId, domain)` — fast domain lookups and deduplication checks.
  - `Lead(assignedToId)` & `Lead(workspaceId, assignedToId)` — fast `AGENT`-scoped listing.
  - `RefreshToken(userId, expiresAt)` & unique `RefreshToken(tokenHash)` — fast rotation and token-family revocation.
  - Unique `WebhookEvent(externalEventId)` — database-level idempotency preventing duplicate credit top-ups even under concurrent webhook retries.
- **24-Hour Redis Caching:**
  - Key format: `audit:domain:{hostname}` with `EX 86400` (24 hours).
  - Warm cache hits skip external SSL/HTTP/PageSpeed probes, consume `0` credits, and complete in `< 15 ms` locally (measured `0.342 ms` raw Redis `GET`, `11 ms` end-to-end endpoint duration).
  - `?forceRefresh=true` is restricted to `ADMIN` and `MANAGER` (`403` for `AGENT`).

---

## Interactive API Documentation & Postman Collection

When the backend server is running (`npm run dev:backend`, default port `4000`):

- **Swagger UI (Interactive OpenAPI 3.0):** `http://127.0.0.1:4000/api/docs`
  - Supports JWT Bearer authentication (**Authorize** -> `bearerAuth`), documents `lp_refresh_token` HttpOnly cookie rotation, `stripe-signature` raw-body HMAC verification, and per-endpoint RBAC roles (`ADMIN`, `MANAGER`, `AGENT`) across all 24 operations.
- **Raw OpenAPI 3.0.3 JSON Spec:** `http://127.0.0.1:4000/api/docs.json`
- **Postman Collection (v2.1, secret-free):** [`backend/postman/leadpulse.postman_collection.json`](./backend/postman/leadpulse.postman_collection.json)
  - Import into Postman, set collection variables `userEmail` and `userPassword`, run **Login** (auto-saves `accessToken`, `workspaceId`, and `userId`), and exercise every endpoint group.

---

## Current Milestone Status

- **Completed & Verified (Phases 0–8):** Strict TS monorepo (backend + frontend), native Windows infra (`PostgreSQL 17` + `Memurai Redis`), Prisma schema/migrations/seed, JWT Auth + Refresh Rotation + Reuse Detection + RBAC, Workspace-Isolated Lead CRUD + Pagination/Filtering/Sorting, SSRF/DNS-pinned Audit Engine + PageSpeed v5 + Scoring + 24h Redis Cache + Atomic Credits, Branded HTML SMTP Outreach Email, Stripe Test Mode Checkout, Raw-Body Signature-Verified Idempotent Stripe Webhooks, ADMIN Billing Console, Interactive Swagger UI (`/api/docs`), OpenAPI 3.0.3 JSON (`/api/docs.json`), Postman v2.1 Collection, and the complete React/Vite strict TypeScript Frontend Portal with single-flight 401 silent refresh, RBAC guards, Dashboard, Leads/Audit Inspector/Bulk Audit/Outreach, Billing/ADMIN Console, Team view, and Vitest test suites.
- **Upcoming:** Phase 9 (Final End-to-End Verification & 100-Point Rubric Audit).

