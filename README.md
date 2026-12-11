# LeadPulse SaaS — B2B Domain Audit, Billing & Automated Outreach Engine

Production-structured, **100% strict TypeScript** (`strict: true`, `noImplicitAny: true`, `strictNullChecks: true`, zero `any` escapes) full-stack SaaS monorepo running natively on Windows with **PostgreSQL 17**, **Memurai** (Redis-compatible server), and direct `npm` scripts — **no Docker required**.

---

## Project Overview & Business Value

LeadPulse enables B2B digital agencies and SaaS outbound teams to:
1. **Collaborate in Multi-Role Isolated Workspaces (`ADMIN`, `MANAGER`, `AGENT`):** Authenticate via 15-minute Access JWTs + 7-day `HttpOnly; SameSite=Strict` Refresh Token rotation with atomic token-family reuse detection.
2. **Execute Automated Domain Audits & Branded Outreach:** Chain SSRF/DNS-pinned SSL & HTTP health probes with Google PageSpeed Insights v5, compute deterministic lead opportunity scores (`0–100`), cache results in Redis for 24 hours (`audit:domain:{hostname}`), and dispatch XSS-escaped branded HTML audit emails via SMTP.
3. **Manage Workspace Credits via Stripe Test Mode:** Atomically deduct credits on live audits (with `0` credits on warm cache hits and automatic refunds on `502` upstream errors), initiate Stripe Test Mode Checkout sessions, and fulfill credits idempotently via raw-body HMAC-verified Stripe webhooks.

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Language** | TypeScript 5.8 (`"strict": true`, `"noImplicitAny": true`, `"strictNullChecks": true`) across `/backend` and `/frontend` |
| **Backend** | Node.js LTS (`v24.18.0`), Express 4, Zod (runtime validation + `z.infer` DTOs), `bcryptjs` (12 rounds), `jsonwebtoken`, `helmet`, `cors`, `pino` + `pino-http`, `ipaddr.js`, `nodemailer`, `stripe`, `swagger-ui-express` |
| **Frontend** | React 19, Vite 6, Tailwind CSS v4, React Router v7, Axios (in-memory JWT + single-flight 401 refresh concurrency queue), TanStack Query v5, `lucide-react` |
| **Database & Cache** | PostgreSQL 17 + Prisma ORM 6 (versioned SQL migrations + idempotent seed), Native Windows Redis via Memurai Developer + `ioredis` |
| **Testing & Docs** | Vitest + Supertest (`leadpulse_test` + live Memurai Redis), React/jsdom Vitest suites, OpenAPI 3.0.3 Swagger UI (`/api/docs`) & Postman v2.1 collection |

---

## Architecture Decisions & Trade-Offs

### Strict Layered Backend (`backend/src/`)
```text
routes/ -> middlewares/ -> controllers/ -> services/ -> models/ -> PostgreSQL (Prisma)
```
- **Zero Prisma/SQL in routes or controllers:** All database access lives exclusively inside `backend/src/models/*`, business logic and third-party APIs live in `backend/src/services/*`, and HTTP transport lives in `backend/src/controllers/*`.
- **Middleware ordering in `src/app.ts`:**
  1. `requestIdMiddleware` + `pino-http` structured logger (automatic `[REDACTED]` redaction of `authorization`, `cookie`, `set-cookie`, passwords, tokens, API keys).
  2. `helmet()` security headers + strict dynamic `CORS_ORIGINS` whitelist (`credentials: true`, wildcard `*` rejected).
  3. `/api/v1/webhooks` mounted with `express.raw({ type: 'application/json', limit: '100kb' })` **strictly BEFORE** `express.json({ limit: '100kb' })` so Stripe HMAC signature verification always receives unmodified bytes.
  4. Interactive Swagger UI at `/api/docs` (with route-scoped CSP only on `/api/docs`) and OpenAPI JSON at `/api/docs.json`.
  5. Versioned `/api/v1/*` routers with Redis-backed rate limiters and terminal centralized `error.middleware.ts`.
- **Key Engineering Trade-Offs:**
  - **`bcryptjs` (12 rounds) over native `argon2`:** Pure JS/TS eliminates C++ native-addon build failures on Windows + Node 24 while satisfying bcrypt 12+ round security requirements.
  - **In-memory Access JWT + HttpOnly Refresh Cookie:** Keeps access tokens out of `localStorage`/`sessionStorage` (XSS-resilient) while a single-flight Axios refresh queue prevents concurrent 401 storms from tripping refresh-token reuse detection.
  - **Native Windows Services (PostgreSQL 17 + Memurai):** Runs full real PostgreSQL and Redis protocols locally without Docker overhead while preserving 100% of original caching, rate-limiting, and SQL migration requirements.

---

## Local Windows Prerequisites (No Docker)

1. **Node.js 20+ & npm 10+** (verified on Node `v24.18.0`, npm `11.16.0`).
2. **PostgreSQL 17** running natively as a Windows service (`postgresql-x64-17` on `127.0.0.1:5432`) with two dedicated databases (`leadpulse` for development/demo and `leadpulse_test` for isolated integration tests):
   ```powershell
   & "C:\Program Files\PostgreSQL\17\bin\psql.exe" -U postgres -h 127.0.0.1 -p 5432 -c "CREATE DATABASE leadpulse;"
   & "C:\Program Files\PostgreSQL\17\bin\psql.exe" -U postgres -h 127.0.0.1 -p 5432 -c "CREATE DATABASE leadpulse_test;"
   ```
3. **Redis-Compatible Native Windows Server (Memurai Developer):**
   ```powershell
   winget install --id Memurai.MemuraiDeveloper -e
   Get-Service -Name "Memurai"
   ```
   *(If the service is stopped, start it with `Start-Service -Name "Memurai"` from an elevated PowerShell window.)*

---

## Environment Configuration

Create untracked local environment files from the committed templates:

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item backend\.env.test.example backend\.env.test
Copy-Item frontend\.env.example frontend\.env
```

Edit `backend\.env` and `backend\.env.test` locally (never commit `.env` files):
- **Core Variables (always required; validated fail-fast via Zod at boot):**
  - `DATABASE_URL`: point `backend/.env` exclusively to `leadpulse` and `backend/.env.test` exclusively to `leadpulse_test`.
  - `REDIS_URL`: `redis://127.0.0.1:6379`.
  - `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET`: distinct strings of at least 32 characters each.
  - `CORS_ORIGINS`: explicit comma-separated origins (e.g. `http://localhost:5173,http://127.0.0.1:5173`).
- **External Integration Credentials (optional in `development`/`test`, strictly required in `production`):**
  - `STRIPE_SECRET_KEY` (must be Test Mode `sk_test_*`; live keys are explicitly rejected) & `STRIPE_WEBHOOK_SECRET` (`whsec_*`).
  - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (e.g. Ethereal Email, Resend SMTP, or SendGrid SMTP).
  - `PAGESPEED_API_KEY` (Google PageSpeed Insights v5 API key).

---

## Setup, Database Migration, Seed & Startup (Windows PowerShell)

```powershell
# 1. Install all dependencies across root, backend, and frontend
npm run install:all

# 2. Verify local PostgreSQL (5432) and Memurai Redis (6379 +PONG)
npm run check:infra

# 3. Apply versioned Prisma SQL migrations to leadpulse (safety-guarded)
npm run db:migrate

# 4. Run idempotent seed (creates LeadPulse Demo Agency + 3 role accounts + 15 B2B leads)
npm run db:seed

# 5. Start backend API (http://127.0.0.1:4000) and frontend portal (http://localhost:5173)
npm run dev

# Or run separately in two PowerShell terminals:
npm run dev:backend
npm run dev:frontend
```

---

## Testing, Typecheck & Build Commands

```powershell
# Strict TypeScript check across backend and frontend (zero errors)
npm run typecheck

# Production build across backend (tsc) and frontend (tsc + vite build)
npm run build

# Complete automated test suite (29 backend suites + 3 frontend suites)
# Integration tests target leadpulse_test ONLY and never modify leadpulse.
npm test

# Local PostgreSQL + Memurai Redis connectivity check
npm run check:infra
```

---

## Seeded Demo Accounts (`leadpulse` Database)

Running `npm run db:seed` idempotently provisions **LeadPulse Demo Agency** (`25` starter credits, `PRO` tier), **15 realistic B2B leads**, and three role accounts:

| Role | Email | Capabilities |
| --- | --- | --- |
| `ADMIN` | `admin@leadpulse.local` | Full workspace management, lead CRUD + delete, single & bulk audits, `forceRefresh`, outreach emails, Stripe Checkout, webhook audit logs, credit ledger, quota overrides, team user provisioning |
| `MANAGER` | `manager@leadpulse.local` | Create/edit/assign leads, view all workspace leads, single & bulk audits, `forceRefresh`, outreach emails, Stripe Checkout & billing summary (`403` on delete lead & ADMIN billing console) |
| `AGENT` | `agent@leadpulse.local` | View assigned leads only, run single-domain audits on assigned leads, send outreach emails on assigned leads (`403` on unassigned leads, create/edit/delete, bulk audits, `forceRefresh`, billing, and team routes) |

> **Seed Credentials Note:** To avoid publishing passwords in documentation, local development passwords for these seeded demo accounts are defined exclusively inside [`backend/prisma/seed.ts`](./backend/prisma/seed.ts).

---

## Interactive API Docs (Swagger) & Postman Collection

When the backend is running (`http://127.0.0.1:4000`):
- **Swagger UI (OpenAPI 3.0.3):** `http://127.0.0.1:4000/api/docs`
  - Click **Authorize** (`bearerAuth`) with an Access JWT from `/api/v1/auth/login` to execute protected endpoints interactively.
  - Documents all **24 operations across 18 paths**, including `lp_refresh_token` HttpOnly cookie rotation, `stripe-signature` raw-body HMAC verification, and per-endpoint `x-roles` RBAC rules.
- **OpenAPI JSON Export:** `http://127.0.0.1:4000/api/docs.json`
- **Postman Collection v2.1 (secret-free):** [`backend/postman/leadpulse.postman_collection.json`](./backend/postman/leadpulse.postman_collection.json)
  - Import into Postman, populate `userEmail` and `userPassword` in collection variables, run **Login** (auto-stores `accessToken`, `workspaceId`, and `userId`), and run any folder.

---

## Core API Workflows, Indexes & Caching

### 1. Authentication & Silent Refresh
- `POST /api/v1/auth/register` & `POST /api/v1/auth/login` issue a 15-minute Access JWT and a 7-day `HttpOnly; SameSite=Strict` cookie (`lp_refresh_token`) stored as a SHA-256 hash in PostgreSQL.
- `POST /api/v1/auth/refresh` performs atomic compare-and-swap rotation; replaying an already-rotated token revokes the entire token family (`401 TOKEN_REUSE_DETECTED`).
- Frontend `Axios` client queues concurrent `401` responses behind strictly **one** `/api/v1/auth/refresh` call and replays all queued requests cleanly.

### 2. SSRF-Safe Audit Engine, Opportunity Scoring & 24h Redis Caching
- `POST /api/v1/leads/:id/run-audit` & `POST /api/v1/leads/bulk-audit` validate hostnames, resolve all DNS A/AAAA records, reject private/loopback/link-local/CGNAT/ULA/IPv4-mapped ranges, pin TLS/HTTP sockets directly to the validated IP (preventing DNS rebinding), and revalidate every redirect hop.
- **Deterministic Opportunity Score (`0–100`):** weighted combination of PageSpeed performance deficit (`40%`), SEO deficit (`35%`), invalid/missing SSL (`15 pts`), and latency penalty (`5–10 pts`), clamped to `[0, 100]`.
- **24-Hour Redis Cache:** Stored under `audit:domain:{hostname}` with TTL `86400s`. Warm hits skip external probes, charge `0` credits, and return in `< 15 ms` locally (measured `0.29 ms` raw Redis `GET`, `10–11 ms` endpoint duration). `?forceRefresh=true` is restricted to `ADMIN` and `MANAGER`.
- **Atomic Credits:** Live runs atomically decrement `Workspace.auditCredits` (`WHERE auditCredits >= 1`) and automatically refund `+1` credit (`AUDIT_REFUND`) on upstream `502` failures.

### 3. Automated Outreach Email & Stripe Test Webhooks
- `POST /api/v1/leads/:id/send-email` renders an XSS-escaped branded HTML + plain-text report from the latest `AuditReport`, dispatches via Nodemailer SMTP, and transitions lead status to `CONTACTED` only on verified delivery.
- `POST /api/v1/billing/checkout` resolves server-authoritative credit packs (`STARTER_50`, `GROWTH_200`, `AGENCY_500`) in Stripe Test Mode.
- `POST /api/v1/webhooks/stripe` verifies `stripe-signature` on the raw request buffer and atomically records `WebhookEvent(externalEventId)` + credit top-up inside a single PostgreSQL transaction (duplicate/concurrent deliveries return `200 { duplicate: true }` with `0` extra credits).
  ```powershell
  # Optional local Stripe CLI webhook forwarding:
  stripe listen --forward-to http://127.0.0.1:4000/api/v1/webhooks/stripe
  ```

### 4. Explicit PostgreSQL Indexes (`backend/prisma/schema.prisma`)
- `Lead(status, createdAt)` & `Lead(workspaceId, status, createdAt)` — filtered/sorted pagination.
- `Lead(domain)` & `Lead(workspaceId, domain)` — domain lookup & scoping.
- `Lead(assignedToId)` & `Lead(workspaceId, assignedToId)` — fast `AGENT`-scoped listing.
- `RefreshToken(userId, expiresAt)`, `RefreshToken(familyId)` & unique `RefreshToken(tokenHash)` — rotation & family revocation.
- Unique `WebhookEvent(externalEventId)` & `WebhookEvent(workspaceId, processedAt)` — database-enforced webhook idempotency & ADMIN audit logs.
- `AuditReport(leadId, executedAt)` & `CreditTransaction(workspaceId, createdAt)` — history & credit ledger queries.

---

## Known External Credential Limitations

- In `NODE_ENV=development` and `NODE_ENV=test`, the application boots and passes all local tests without third-party API keys.
- Invoking live external **Google PageSpeed Insights v5**, live **SMTP delivery** (e.g. Ethereal/Resend/SendGrid), or live **Stripe Test Checkout redirects** requires setting valid sandbox keys in untracked `backend/.env`. When unconfigured, endpoints return explicit, non-leaking `502` diagnostics (`PAGESPEED_NOT_CONFIGURED`, `SMTP_NOT_CONFIGURED`, `STRIPE_NOT_CONFIGURED`).
- Automated test suites verify real local **PostgreSQL 17**, real local **Memurai Redis**, and real **Stripe SDK HMAC webhook signatures**, while mocking external third-party HTTP/SMTP transports for deterministic offline execution.

---

## 3-Minute Demo Walkthrough

See [`DEMO_GUIDE.md`](./DEMO_GUIDE.md) for a step-by-step 3-minute demonstration script covering ADMIN dashboard, lead management, live vs. Redis-cached audits, email outreach, Stripe billing/webhook flow, RBAC enforcement across `ADMIN`/`MANAGER`/`AGENT`, and interactive Swagger `/api/docs`.
