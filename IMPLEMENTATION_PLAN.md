# LeadPulse SaaS — Architecture & Phased Implementation Plan

> **Stage:** Phase 0 Execution (Revised for Native Windows — No Docker)  
> **Source Specification:** [ASSESSMENT.md](./ASSESSMENT.md)  
> **Related Documents:** [REQUIREMENT_MATRIX.md](./REQUIREMENT_MATRIX.md), [TECHNICAL_RISKS.md](./TECHNICAL_RISKS.md)  
> **Deployment Mode:** Native Windows PowerShell + Local PostgreSQL 17 (`postgresql-x64-17`) + Local Windows-Compatible Redis (Memurai Developer / WSL2 Redis) + Direct `npm` scripts (Zero Docker / Docker Compose dependencies).

---

## PART A — COMPLETE SYSTEM ARCHITECTURE

### 1. Monorepo Structure

```text
Leadpulse/
├── .gitignore
├── .env.example                    # Root env template for local Windows PostgreSQL 17 + local Redis
├── package.json                    # Root npm orchestration scripts (dev, build, test, typecheck, db:*, check:infra)
├── scripts/
│   └── check-infra.mjs             # Non-secret TCP check for local PostgreSQL (5432) & Redis (6379)
├── README.md                       # Native Windows PowerShell setup, architecture, DB indexes, caching & trade-offs
├── ASSESSMENT.md
├── REQUIREMENT_MATRIX.md
├── TECHNICAL_RISKS.md
├── IMPLEMENTATION_PLAN.md
│
├── backend/
│   ├── .env.example
│   ├── package.json
│   ├── tsconfig.json               # strict: true, noImplicitAny: true, strictNullChecks: true
│   ├── vitest.config.ts
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/
│   │   └── seed.ts                 # Idempotent workspace + ADMIN/MANAGER/AGENT + 15 B2B leads
│   ├── postman/
│   │   └── leadpulse.postman_collection.json
│   ├── src/
│   │   ├── server.ts               # Boot sequence: validate env -> connect DB/Redis -> listen + graceful shutdown
│   │   ├── app.ts                  # Express assembly (strict middleware order: webhook raw body BEFORE express.json)
│   │   ├── config/
│   │   │   ├── env.ts              # Fail-fast Zod env loader
│   │   │   ├── cors.ts             # Dynamic origin whitelist + credentials: true
│   │   │   ├── prisma.ts           # Typed PrismaClient singleton
│   │   │   ├── redis.ts            # Typed ioredis client + lifecycle handlers
│   │   │   └── swagger.ts          # OpenAPI 3.0 specification & /api/docs setup
│   │   ├── types/
│   │   │   └── express.d.ts        # Express.Request augmentation (user, requestId, validated)
│   │   ├── schemas/
│   │   │   ├── auth.schema.ts      # Zod schemas + z.infer DTOs
│   │   │   ├── lead.schema.ts
│   │   │   ├── audit.schema.ts
│   │   │   └── billing.schema.ts
│   │   ├── middlewares/
│   │   │   ├── requestId.middleware.ts
│   │   │   ├── auth.middleware.ts
│   │   │   ├── rbac.middleware.ts
│   │   │   ├── validate.middleware.ts
│   │   │   ├── rateLimit.middleware.ts
│   │   │   └── error.middleware.ts
│   │   ├── routes/
│   │   │   ├── index.ts            # Mounts /api/v1/{auth,leads,billing,users}
│   │   │   ├── auth.routes.ts
│   │   │   ├── lead.routes.ts
│   │   │   ├── billing.routes.ts
│   │   │   ├── user.routes.ts
│   │   │   └── webhook.routes.ts   # Mounted BEFORE express.json() with express.raw()
│   │   ├── controllers/            # HTTP transport layer ONLY (no Prisma, no business rules)
│   │   │   ├── auth.controller.ts
│   │   │   ├── lead.controller.ts
│   │   │   ├── audit.controller.ts
│   │   │   ├── billing.controller.ts
│   │   │   └── user.controller.ts
│   │   ├── services/               # Core business logic & external integrations
│   │   │   ├── auth.service.ts
│   │   │   ├── lead.service.ts
│   │   │   ├── auditEngine.service.ts
│   │   │   ├── mail.service.ts
│   │   │   └── billing.service.ts
│   │   ├── models/                 # Typed Prisma data access helpers & DTO mappers
│   │   │   ├── workspace.model.ts
│   │   │   ├── user.model.ts
│   │   │   ├── refreshToken.model.ts
│   │   │   ├── lead.model.ts
│   │   │   ├── auditReport.model.ts
│   │   │   └── billing.model.ts
│   │   └── utils/
│   │       ├── ApiError.ts
│   │       ├── asyncHandler.ts
│   │       ├── logger.ts           # Pino structured logger with secret redaction
│   │       ├── ssrf.ts             # Hostname normalization, DNS resolution & CIDR/IPv6 blocker
│   │       ├── sanitize.ts         # XSS string sanitization & HTML escaping
│   │       ├── scoring.ts          # Deterministic 0-100 lead opportunity score engine
│   │       └── emailTemplate.ts    # Branded HTML + plain-text audit email builder
│   └── tests/
│       ├── setup.ts
│       ├── helpers/
│       │   └── testDb.ts
│       ├── unit/
│       │   ├── env.test.ts
│       │   ├── auth.helpers.test.ts
│       │   ├── rbac.middleware.test.ts
│       │   ├── error.middleware.test.ts
│       │   ├── ssrf.test.ts
│       │   ├── scoring.test.ts
│       │   ├── auditCache.test.ts
│       │   ├── logger.redaction.test.ts
│       │   └── sanitize.test.ts
│       └── integration/
│           ├── auth.integration.test.ts
│           ├── rbac.isolation.test.ts
│           ├── leads.integration.test.ts
│           ├── audit.integration.test.ts
│           ├── email.integration.test.ts
│           ├── billing.webhook.test.ts
│           └── docs.security.test.ts
│
└── frontend/
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── tsconfig.json               # strict: true, noImplicitAny: true, strictNullChecks: true
    ├── tsconfig.app.json
    ├── vite.config.ts              # Includes dev proxy /api -> http://localhost:4000
    ├── vitest.config.ts
    └── src/
        ├── main.tsx
        ├── App.tsx
        ├── index.css               # Tailwind CSS v4 / v3
        ├── config/
        │   └── env.ts
        ├── types/
        │   └── api.ts              # Strict TypeScript DTO interfaces mirroring backend
        ├── api/
        │   ├── client.ts           # Axios instance + single-flight 401 refresh retry queue
        │   ├── auth.api.ts
        │   ├── leads.api.ts
        │   ├── billing.api.ts
        │   └── errors.ts
        ├── context/
        │   └── AuthContext.tsx     # In-memory access token, silent bootstrap refresh, role helpers
        ├── hooks/
        │   ├── useLeads.ts         # TanStack Query hooks + cache invalidation
        │   ├── useBilling.ts
        │   └── useDebounce.ts
        ├── components/
        │   ├── layout/
        │   │   ├── AppLayout.tsx
        │   │   ├── Sidebar.tsx
        │   │   └── Header.tsx
        │   ├── guards/
        │   │   ├── ProtectedRoute.tsx
        │   │   └── RoleGuard.tsx
        │   ├── leads/
        │   │   ├── LeadsTable.tsx
        │   │   ├── LeadFiltersBar.tsx
        │   │   ├── LeadFormModal.tsx
        │   │   ├── AuditInspectorModal.tsx
        │   │   └── BulkAuditBar.tsx
        │   ├── billing/
        │   │   ├── CreditPackCards.tsx
        │   │   ├── WebhookLogsTable.tsx
        │   │   └── QuotaOverrideForm.tsx
        │   └── ui/
        │       ├── Badge.tsx
        │       ├── ToastProvider.tsx
        │       └── Modal.tsx
        ├── pages/
        │   ├── LoginPage.tsx
        │   ├── RegisterPage.tsx
        │   ├── LeadsPage.tsx
        │   ├── BillingPage.tsx
        │   └── UnauthorizedPage.tsx
        └── tests/
            └── refreshInterceptor.test.ts
```

---

### 2. Backend Layered Architecture & Strict Boundaries

```text
HTTP Request
  -> requestId.middleware (attaches UUID requestId & X-Request-Id header)
  -> pino-http request logger (redacts Authorization, Cookie, Set-Cookie, passwords, tokens)
  -> helmet() + cors(dynamic whitelist)
  -> [IF /api/v1/webhooks/stripe] express.raw({ type: 'application/json', limit: '100kb' })
  -> [ALL OTHER ROUTES] express.json({ limit: '100kb' })
  -> rateLimit.middleware (Redis-backed per-route limiter)
  -> auth.middleware (verifies Bearer JWT -> populates req.user)
  -> rbac.middleware (authorizeRoles(...))
  -> validate.middleware (Zod body/query/params -> req.validated)
  -> controller (HTTP extraction -> calls service -> sends standardized JSON)
  -> service (business rules, workspace checks, Redis cache, external APIs, transactions)
  -> model (Prisma queries + DTO mappers — ONLY layer importing PrismaClient)
  -> error.middleware (centralized ApiError/Zod/JWT/Prisma/500 mapper -> standard JSON + requestId)
```

**Hard Architectural Rule:** Zero Prisma imports inside `src/routes/` or `src/controllers/`.

---

### 3. Database Schema & Entity Relationships

```mermaid
erDiagram
    Workspace ||--o{ User : "has members"
    Workspace ||--o{ Lead : "owns leads"
    Workspace ||--o{ AuditReport : "scopes audits"
    Workspace ||--o{ WebhookEvent : "tracks billing webhooks"
    Workspace ||--o{ CreditTransaction : "tracks credit ledger"
    User ||--o{ RefreshToken : "owns sessions"
    User ||--o{ Lead : "assignedTo"
    User ||--o{ Lead : "createdBy"
    User ||--o{ CreditTransaction : "initiatedBy"
    Lead ||--o{ AuditReport : "has audit reports"

    Workspace {
        uuid id PK
        string name
        string slug UK
        int auditCredits
        enum planTier
        datetime createdAt
        datetime updatedAt
    }
    User {
        uuid id PK
        uuid workspaceId FK
        string name
        string email UK
        string passwordHash
        enum role
        boolean isActive
        datetime createdAt
        datetime updatedAt
    }
    RefreshToken {
        uuid id PK
        string tokenHash UK
        uuid familyId
        uuid userId FK
        datetime expiresAt
        datetime revokedAt
        uuid replacedByTokenId
        datetime createdAt
    }
    Lead {
        uuid id PK
        uuid workspaceId FK
        string companyName
        string domain
        string contactEmail
        enum status
        int score
        uuid assignedToId FK
        uuid createdById FK
        datetime createdAt
        datetime updatedAt
    }
    AuditReport {
        uuid id PK
        uuid leadId FK
        uuid workspaceId FK
        int performanceScore
        int seoScore
        boolean sslValid
        int httpStatus
        int responseTimeMs
        boolean fromCache
        jsonb rawPayload
        datetime executedAt
    }
    WebhookEvent {
        uuid id PK
        uuid workspaceId FK
        string provider
        string externalEventId UK
        string eventType
        int amount
        string currency
        int creditsAdded
        enum status
        jsonb payload
        datetime processedAt
    }
    CreditTransaction {
        uuid id PK
        uuid workspaceId FK
        uuid userId FK
        int delta
        enum reason
        string referenceId
        datetime createdAt
    }
```

**Explicit Indexes (all committed in SQL migration):**
- `Lead`: `@@index([status, createdAt])`, `@@index([workspaceId, status, createdAt])`, `@@index([domain])`, `@@index([workspaceId, domain])`, `@@index([assignedToId])`
- `RefreshToken`: `@@index([userId, expiresAt])`, `@@index([familyId])`, `tokenHash @unique`
- `WebhookEvent`: `externalEventId @unique` (explicit unique index), `@@index([workspaceId, processedAt])`
- `AuditReport`: `@@index([leadId, executedAt])`, `@@index([workspaceId, executedAt])`
- `User`: `email @unique`, `@@index([workspaceId, role])`
- `CreditTransaction`: `@@index([workspaceId, createdAt])`

**Cascade Rules:**
- `RefreshToken.userId -> User.id`: `onDelete: Cascade`
- `AuditReport.leadId -> Lead.id`: `onDelete: Cascade`
- `Lead.assignedToId -> User.id`: `onDelete: SetNull`
- `Lead.createdById -> User.id`: `onDelete: Restrict`

---

### 4. Authentication Lifecycle & Token Rotation

1. **Register (`POST /api/v1/auth/register`):**
   - Validates `name`, `email`, `password` (min 8 chars, complexity), `workspaceName`.
   - Creates `Workspace` (`auditCredits: 10`, `planTier: 'STARTER'`) + `User` (`role: 'ADMIN'`, bcryptjs 12 rounds) + `CreditTransaction` (`+10 STARTER_GRANT`) + initial `RefreshToken` (`familyId = randomUUID()`).
   - Sets HttpOnly refresh cookie (`lp_refresh_token`, `HttpOnly`, `SameSite=Strict`, `Secure` in prod, `Path=/api/v1/auth`, `Max-Age=7d`) and returns `201` with `{ accessToken, user, workspace }` (never `passwordHash`).
2. **Login (`POST /api/v1/auth/login`):**
   - Verifies email + active flag + bcryptjs hash. Creates new `RefreshToken` family, sets HttpOnly cookie, returns `200` with `{ accessToken, user, workspace }`.
3. **Access Token (`Authorization: Bearer <token>`):**
   - Signed with `JWT_ACCESS_SECRET`, `15m` expiry, payload `{ sub: user.id, email: user.email, role: user.role, workspaceId: user.workspaceId }`.
4. **Refresh Rotation & Reuse Detection (`POST /api/v1/auth/refresh`):**
   - Reads `lp_refresh_token` cookie, verifies JWT with `JWT_REFRESH_SECRET`, hashes raw token with SHA-256, looks up `RefreshToken` by `tokenHash`.
   - If missing or expired -> `401`.
   - **Reuse Detection:** If `revokedAt !== null` OR atomic CAS `updateMany({ where: { id, revokedAt: null }, data: { revokedAt: now } })` updates `0` rows -> revoke **entire token family** (`where: { userId, familyId, revokedAt: null }`), clear cookie, log security alert, return `401 TOKEN_REUSE_DETECTED`.
   - Otherwise, create rotated `RefreshToken` in same `familyId`, link `replacedByTokenId`, set new cookie, return `200 { accessToken, user, workspace }`.
5. **Logout (`POST /api/v1/auth/logout`):**
   - Revokes current refresh token in DB if present, clears cookie, returns `200`.

---

### 5. RBAC Permission Matrix & Workspace Isolation

All authenticated endpoints enforce `workspaceId === req.user.workspaceId` automatically.

| Endpoint | Method | `ADMIN` | `MANAGER` | `AGENT` | Scope / Notes |
| --- | --- | :---: | :---: | :---: | --- |
| `/api/v1/auth/register` | `POST` | Public | Public | Public | Creates new workspace + ADMIN |
| `/api/v1/auth/login` | `POST` | Public | Public | Public | Strict auth rate limit |
| `/api/v1/auth/refresh` | `POST` | Cookie | Cookie | Cookie | Rotates refresh token |
| `/api/v1/auth/logout` | `POST` | Cookie | Cookie | Cookie | Revokes refresh token |
| `/api/v1/auth/me` | `GET` | Yes | Yes | Yes | Current user + workspace credits |
| `/api/v1/users` | `GET` | Yes | Yes | `403` | Lists workspace users for lead assignment |
| `/api/v1/leads` | `GET` | All in WS | All in WS | Assigned only | Paginated, filtered, sorted |
| `/api/v1/leads` | `POST` | Yes | Yes | `403` | Validates assignee belongs to same WS |
| `/api/v1/leads/:id` | `GET` | WS lead | WS lead | Assigned only (`403` else) | Cross-WS returns `404` |
| `/api/v1/leads/:id` | `PATCH` | WS lead | WS lead | `403` | Cross-WS returns `404` |
| `/api/v1/leads/:id` | `DELETE` | WS lead | `403` | `403` | Returns `204 No Content` |
| `/api/v1/leads/:id/run-audit` | `POST` | Yes (`forceRefresh` OK) | Yes (`forceRefresh` OK) | Assigned only (`forceRefresh` -> `403`) | Quota rate-limited |
| `/api/v1/leads/bulk-audit` | `POST` | Yes | Yes | `403` | Max 10 leads per batch |
| `/api/v1/leads/:id/send-email` | `POST` | WS lead | WS lead | Assigned only (`403` else) | Requires existing `AuditReport` |
| `/api/v1/billing/summary` | `GET` | Yes | Yes | `403` | Credits, plan tier, pack catalog (AGENT gets credits via `/auth/me`) |
| `/api/v1/billing/checkout` | `POST` | Yes | Yes | `403` | Launches Stripe Test Checkout (per `ASSESSMENT.md` MANAGER permission) |
| `/api/v1/billing/checkout/:sessionId` | `GET` | Yes | Yes | `403` | Read-only ownership-verified checkout status (`404` cross-WS) |
| `/api/v1/billing/webhooks` | `GET` | Yes | `403` | `403` | Paginated `WebhookEvent` audit log (ADMIN only) |
| `/api/v1/billing/transactions` | `GET` | Yes | `403` | `403` | Paginated `CreditTransaction` ledger (ADMIN only) |
| `/api/v1/billing/quota` | `PATCH` | Yes | `403` | `403` | Manual workspace credit override (ADMIN only) |
| `/api/v1/webhooks/stripe` | `POST` | Signed | Signed | Signed | Raw-body HMAC verification (no JWT) |

---

### 6. Audit Execution Engine, Redis Caching & Credit Flow

```text
POST /api/v1/leads/:id/run-audit?forceRefresh=false
  1. Authenticate JWT + rateLimit(auditLimiter) + Zod validate params/query
  2. Fetch lead in user.workspaceId -> 404 if missing; if AGENT & unassigned -> 403
  3. If forceRefresh=true && role === 'AGENT' -> 403 FORBIDDEN
  4. Canonicalize hostname + run SSRF validator:
     - Reject IP literals, localhost, *.local, *.internal
     - dns.promises.lookup(hostname, { all: true }) -> reject ANY private/loopback/link-local/CGNAT/IPv6-ULA/IPv4-mapped-private IP
     - Retain validated IPv4/IPv6 address for IP-pinned probe
  5. Redis cache lookup key: `audit:domain:{hostname}` (skipped when forceRefresh=true)
     - CACHE HIT (validates against CachedAuditSchema):
       -> Persist AuditReport(fromCache: true) + update Lead(score, status='AUDITED')
       -> Consume 0 credits; return 200 in <15ms with `meta: { fromCache: true, durationMs }`
     - CACHE MISS or forceRefresh=true:
       -> Atomic credit deduction: UPDATE Workspace SET auditCredits = auditCredits - 1 WHERE id = ? AND auditCredits >= 1
          (If 0 rows updated -> 403 INSUFFICIENT_CREDITS)
       -> Log CreditTransaction(-1, AUDIT_EXECUTION)
       -> try {
            a) IP-pinned TLS/HTTPS probe (8s timeout, SNI=hostname, Host=hostname, redirects disabled) -> sslValid, httpStatus, responseTimeMs
            b) Google PageSpeed Insights v5 API (15s timeout, max 2 retries on 429/5xx/timeout) -> performanceScore, seoScore
            c) Deterministic calculateOpportunityScore(performanceScore, seoScore, sslValid, responseTimeMs) -> 0..100
            d) Redis SET `audit:domain:{hostname}` EX 86400
            e) Persist AuditReport(fromCache: false, rawPayload) + update Lead(score, status='AUDITED')
            f) Return 200 with report + remainingCredits
          } catch (err) {
            -> Compensating atomic refund (+1 credit + CreditTransaction(AUDIT_REFUND))
            -> Rethrow mapped ApiError(502, 'UPSTREAM_API_ERROR')
          }
```

---

### 7. Stripe Checkout & Webhook Flow

1. **Checkout Initiation (`POST /api/v1/billing/checkout`):**
   - Server resolves selected pack from static typed catalog (`STARTER_50`: `$19 / 50 credits`, `GROWTH_200`: `$49 / 200 credits`, `AGENCY_500`: `$99 / 500 credits`).
   - Calls `stripe.checkout.sessions.create({ mode: 'payment', line_items: [...], metadata: { workspaceId, userId, packId, credits: String(pack.credits) }, success_url, cancel_url })`.
   - Returns `200 { success: true, data: { checkoutUrl, sessionId } }`.
2. **Webhook Fulfillment (`POST /api/v1/webhooks/stripe`):**
   - Express mounts `express.raw({ type: 'application/json', limit: '100kb' })` on `/api/v1/webhooks` **before** `express.json()`.
   - Verifies `stripe-signature` via `stripe.webhooks.constructEvent(rawBody, signature, env.STRIPE_WEBHOOK_SECRET)` -> `400` on failure.
   - For `checkout.session.completed` with `payment_status === 'paid'`:
     - Runs single `prisma.$transaction`:
       1. `tx.webhookEvent.create({ externalEventId: event.id, ... })` — catches `P2002` and returns `200 { received: true, duplicate: true }` immediately.
       2. `tx.workspace.update({ where: { id: workspaceId }, data: { auditCredits: { increment: credits } } })`.
       3. `tx.creditTransaction.create({ delta: credits, reason: 'STRIPE_TOPUP', referenceId: event.id })`.

---

### 8. Email Delivery Flow

1. `POST /api/v1/leads/:id/send-email` verifies workspace scope and `AGENT` assignment.
2. Fetches the lead's most recent `AuditReport`; if none exists, throws `ApiError(400, 'LEAD_NOT_AUDITED', 'Run an audit before sending an outreach email')`.
3. Builds XSS-escaped branded HTML + plain-text email showing company name, domain, SSL badge, performance/SEO scores, response time, and opportunity summary.
4. Dispatches via Nodemailer SMTP transport (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`); wraps SMTP transport failures as `ApiError(502, 'EMAIL_DELIVERY_FAILED')` so status is **not** mutated on failure.
5. On delivery success, updates `Lead.status = 'CONTACTED'` and returns `200 { success: true, data: { lead, messageId, previewUrl } }`.

---

### 9. Standardized API Response & Error Contracts

- **Success (Single):** `{ "success": true, "data": { ... } }`
- **Success (Paginated):** `{ "success": true, "data": [ ... ], "meta": { "total": 15, "page": 1, "limit": 10, "totalPages": 2 } }`
- **Error (All Failures):**
  ```json
  {
    "success": false,
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Invalid request payload",
      "details": [{ "path": "domain", "message": "Invalid hostname" }]
    },
    "requestId": "9f8c2a1b-..."
  }
  ```

---

### 10. Architectural Conflicts Identified & Resolved Upfront

| Conflict | Resolution |
| --- | --- |
| `express.json()` breaks Stripe HMAC signature check | Mount `/api/v1/webhooks` with `express.raw()` **before** `express.json()` in `app.ts`. |
| `SameSite=Strict` + `Secure` refresh cookie in local HTTP dev (`5173 -> 4000`) | Set `secure: env.NODE_ENV === 'production'` + Vite dev proxy `/api -> http://localhost:4000` so dev traffic is same-origin while prod enforces HTTPS `Secure`. |
| Parallel frontend 401 requests trigger false refresh-token reuse revocation | Single-flight `refreshPromise` queue in `frontend/src/api/client.ts` guarantees strictly 1 `/auth/refresh` flight per expiry cycle. |
| Section 5 table list omits `Workspace` while Sections 1 & 4 require workspace credits & isolation | Add first-class `Workspace` model with `workspaceId` FK across `User`, `Lead`, `AuditReport`, `WebhookEvent`, and `CreditTransaction` while preserving every required field & index. |
| Node 24 on Windows native addon build failures (`argon2`/`bcrypt`) | Use `bcryptjs` (pure JS, 12 salt rounds, strict `@types/bcryptjs`), 100% spec-compliant with zero C++ toolchain risk. |
| Local Windows PostgreSQL 17 & Redis without Docker | Use existing `postgresql-x64-17` Windows service on `127.0.0.1:5432` and native Windows Redis-compatible server (Memurai Developer via `winget` or WSL2 Redis on `127.0.0.1:6379`), verified via `npm run check:infra`. |

---

## PART B — PHASED IMPLEMENTATION PLAN

Implementation is split into **10 sequential phases** (Phase 0 through Phase 9). No phase starts until the previous phase passes all TypeScript, build, and test gates.

---

### Phase 0 — Repository Bootstrap, Native Windows Infra Check & Strict TS Scaffolding (No Docker)
- **Files to Create / Modify:**
  - `.gitignore`, `.env.example`, root `package.json`, `scripts/check-infra.mjs`
  - `backend/package.json`, `backend/tsconfig.json`, `backend/vitest.config.ts`, `backend/.env.example`, `backend/src/index.ts` (minimal strict-TS scaffold entry placeholder replaced in Phase 1)
  - `frontend/package.json`, `frontend/tsconfig.json`, `frontend/tsconfig.app.json`, `frontend/tsconfig.node.json`, `frontend/vite.config.ts`, `frontend/vitest.config.ts`, `frontend/.env.example`, `frontend/index.html`, `frontend/src/main.tsx`, `frontend/src/App.tsx`, `frontend/src/index.css`
- **Dependencies:** Node `v24.18.0`, npm `11.16.0`, Git `2.55.0`, local Windows PostgreSQL 17 (`postgresql-x64-17` verified listening on `127.0.0.1:5432`), and a local Windows-compatible Redis server (Memurai Developer via `winget` or WSL2 Redis on `127.0.0.1:6379`). **Zero Docker dependencies.**
- **Expected Output:** Initialized Git repository, clean `/backend` and `/frontend` strict TypeScript projects with all dependencies installed via `npm`, Windows-friendly root `npm` scripts (`typecheck`, `build`, `test`, `dev`, `db:migrate`, `db:seed`, `check:infra`), and `.env.example` templates configured for local Windows PostgreSQL 17 and local Redis.
- **Acceptance Criteria:**
  - Zero Docker or Docker Compose files/dependencies in the repo.
  - `backend/tsconfig.json` and `frontend/tsconfig.app.json` enforce `"strict": true`, `"noImplicitAny": true`, `"strictNullChecks": true`.
  - `npm install` succeeds cleanly in root, `/backend`, and `/frontend` with zero native C++ build errors on Windows Node v24.
  - `npm run typecheck` and `npm run build` pass cleanly on the scaffold.
  - `npm run check:infra` accurately reports PostgreSQL (`127.0.0.1:5432`) and Redis (`127.0.0.1:6379`) readiness without exposing secrets.
- **Commands to Execute (Windows PowerShell):**
  - `git init`
  - `npm install` (root, `/backend`, `/frontend`)
  - `npm run typecheck`
  - `npm run build`
  - `npm run check:infra`
- **Tests to Run:** `npm run typecheck` (`tsc --noEmit` in backend + frontend) and `npm run build` baseline check.
- **Conditions Required Before Proceeding:** Clean `npm install`, zero TypeScript/build errors, clean Phase 0 Git commit, and user approval before Phase 1.

---

### Phase 1 — Backend Core Foundation (Env, CORS, Redis, Logger, Validation, Error & Rate Limiting)
- **Files to Create / Modify:**
  - `backend/src/types/express.d.ts`
  - `backend/src/config/{env.ts,cors.ts,redis.ts,prisma.ts}`
  - `backend/src/utils/{ApiError.ts,asyncHandler.ts,logger.ts,sanitize.ts}`
  - `backend/src/middlewares/{requestId.middleware.ts,validate.middleware.ts,rateLimit.middleware.ts,error.middleware.ts}`
  - `backend/src/app.ts`, `backend/src/server.ts`
  - `backend/tests/unit/{env.test.ts,error.middleware.test.ts,logger.redaction.test.ts,sanitize.test.ts}`
- **Dependencies:** Phase 0 complete.
- **Expected Output:** Bootable Express skeleton with `/health` endpoint, fail-fast Zod `.env` loader, dynamic CORS, Helmet + 100kb JSON limit, structured Pino logger with secret redaction, correlation `requestId`, Zod validation middleware, Redis-backed rate limiters, and centralized error middleware.
- **Acceptance Criteria:**
  - Missing/invalid required `.env` variables fail fast at boot with clear field errors.
  - Sensitive fields (`password`, `authorization`, `cookie`, `refreshToken`) log as `[REDACTED]`.
  - `ApiError`, `ZodError`, JWT errors, and Prisma `P2002`/`P2025` map to exact HTTP status codes and standardized JSON format.
- **Commands to Execute:**
  - `npm --prefix backend run typecheck`
  - `npm --prefix backend run test -- tests/unit`
- **Tests to Run:** `env.test.ts`, `error.middleware.test.ts`, `logger.redaction.test.ts`, `sanitize.test.ts`.
- **Conditions Required Before Proceeding:** `tsc --noEmit` = 0 errors; all Phase 1 unit tests pass 100%; clean Git commit.

---

### Phase 2 — Database Schema, Composite Indexes, Migrations, Seed & Model Layer
- **Files to Create / Modify:**
  - `backend/prisma/schema.prisma`
  - `backend/prisma/migrations/<timestamp>_init/migration.sql`
  - `backend/prisma/seed.ts`
  - `backend/src/models/{workspace.model.ts,user.model.ts,refreshToken.model.ts,lead.model.ts,auditReport.model.ts,billing.model.ts}`
- **Dependencies:** Phase 1 complete + local Windows PostgreSQL 17 (`postgresql-x64-17`) with `leadpulse` database created and configured in `backend/.env`.
- **Expected Output:** Normalized PostgreSQL schema with all required tables, foreign keys, cascades, enums, explicit indexes, committed SQL migration, idempotent seed script (3 role users + 15 realistic B2B leads), and typed `src/models/` helpers + DTO mappers (stripping `passwordHash`).
- **Acceptance Criteria:**
  - `npx prisma validate` and `npx prisma generate` succeed.
  - `npm run db:migrate` applies cleanly on local PostgreSQL 17; `migration.sql` explicitly creates every required index (`Lead(status, createdAt)`, `Lead(domain)`, `Lead(assignedToId)`, `RefreshToken(userId, expiresAt)`, `WebhookEvent(externalEventId)`).
  - Running `npm run db:seed` twice succeeds idempotently with exact expected counts (1 workspace, 3 users, 15 leads).
- **Commands to Execute (Windows PowerShell):**
  - `npm run check:infra`
  - `npm run db:migrate`
  - `npm run db:seed` (run twice to prove idempotency)
  - `npm --prefix backend run typecheck`
- **Tests to Run:** `npx prisma validate`, seed idempotency verification, `tsc --noEmit`.
- **Conditions Required Before Proceeding:** Migrations applied cleanly, all indexes verified in SQL, seed runs idempotently, `tsc --noEmit` = 0 errors.

---

### Phase 3 — Authentication, JWT Refresh Rotation, Reuse Detection & RBAC
- **Files to Create / Modify:**
  - `backend/src/schemas/auth.schema.ts`
  - `backend/src/services/auth.service.ts`
  - `backend/src/controllers/{auth.controller.ts,user.controller.ts}`
  - `backend/src/middlewares/{auth.middleware.ts,rbac.middleware.ts}`
  - `backend/src/routes/{auth.routes.ts,user.routes.ts,index.ts}`
  - `backend/tests/unit/{auth.helpers.test.ts,rbac.middleware.test.ts}`
  - `backend/tests/integration/auth.integration.test.ts`
- **Dependencies:** Phase 2 complete.
- **Expected Output:** Complete `/api/v1/auth/{register,login,refresh,logout,me}` and `/api/v1/users` endpoints with bcryptjs (12 rounds), 15m Access JWT, 7d HttpOnly/SameSite=Strict Refresh cookie rotation, token reuse family revocation, and typed `authorizeRoles(...)` RBAC middleware.
- **Acceptance Criteria:**
  - `passwordHash` never appears in any response.
  - Refreshing rotates cookie & invalidates old hash; replaying an already-rotated refresh token revokes the entire token family and returns `401`.
  - Brute-force rate limiter triggers `429` on `/api/v1/auth/*`.
- **Commands to Execute:**
  - `npm --prefix backend run typecheck`
  - `npm --prefix backend run test -- tests/unit/auth.helpers.test.ts tests/unit/rbac.middleware.test.ts tests/integration/auth.integration.test.ts`
- **Tests to Run:** Auth unit tests, RBAC unit tests, Auth integration suite (register, login, refresh rotation, reuse detection, logout, `/me`).
- **Conditions Required Before Proceeding:** Zero TS errors; all Phase 1–3 tests passing; zero regressions.

---

### Phase 4 — Workspace-Isolated Lead CRUD, Pagination, Filtering & Sorting
- **Files to Create / Modify:**
  - `backend/src/schemas/lead.schema.ts`
  - `backend/src/services/lead.service.ts`
  - `backend/src/controllers/lead.controller.ts`
  - `backend/src/routes/{lead.routes.ts,index.ts}`
  - `backend/tests/integration/{leads.integration.test.ts,rbac.isolation.test.ts}`
- **Dependencies:** Phase 3 complete.
- **Expected Output:** Full `/api/v1/leads` CRUD with `page`, `limit`, `status`, `minScore`, `search`, `sortBy`, `sortOrder`, exact `{ success: true, data, meta: { total, page, limit, totalPages } }` payload, strict `ADMIN`/`MANAGER`/`AGENT` RBAC, and multi-tenant workspace isolation.
- **Acceptance Criteria:**
  - `AGENT` sees only assigned leads (`GET /leads`) and receives `403` on unassigned leads, `POST`, `PATCH`, `DELETE`.
  - `MANAGER` can create/edit/assign within workspace and receives `403` on `DELETE`.
  - `ADMIN` can `DELETE` (`204 No Content`).
  - Cross-workspace access always returns `404`.
  - XSS payloads in `companyName` are sanitized; invalid UUID/query returns `422`.
- **Commands to Execute:**
  - `npm --prefix backend run typecheck`
  - `npm --prefix backend run test -- tests/integration/leads.integration.test.ts tests/integration/rbac.isolation.test.ts`
- **Tests to Run:** Lead CRUD + pagination/filtering/sorting tests + RBAC/workspace isolation matrix tests.
- **Conditions Required Before Proceeding:** Zero TS errors; all Phase 1–4 tests passing; zero Prisma imports in controllers/routes.

---

### Phase 5 — Domain Audit Execution Engine (SSRF, SSL/HTTP, PageSpeed, Scoring, Redis 24h Cache & Atomic Credits)
- **Files to Create / Modify:**
  - `backend/src/utils/{ssrf.ts,scoring.ts}`
  - `backend/src/schemas/audit.schema.ts`
  - `backend/src/services/auditEngine.service.ts`
  - `backend/src/controllers/audit.controller.ts`
  - `backend/src/routes/lead.routes.ts` (add `POST /:id/run-audit` and `POST /bulk-audit`)
  - `backend/tests/unit/{ssrf.test.ts,scoring.test.ts,auditCache.test.ts}`
  - `backend/tests/integration/audit.integration.test.ts`
- **Dependencies:** Phase 4 complete + Redis running.
- **Expected Output:** Production-grade audit engine chaining SSRF + DNS pinning -> 24h Redis cache (`audit:domain:{hostname}`) -> atomic workspace credit deduction -> IP-pinned TLS/HTTP probe -> Google PageSpeed Insights v5 API (timeout + exponential retry) -> deterministic opportunity score -> `AuditReport` persistence + `Lead.status = 'AUDITED'` + compensating credit refund on `502`.
- **Acceptance Criteria:**
  - SSRF blocks `localhost`, `127.0.0.1`, `10/8`, `172.16/12`, `192.168/16`, `169.254/16`, `::1`, `::ffff:127.0.0.1`, `fc00::/7`, and DNS-resolved private IPs.
  - Repeat audit hits Redis cache in `<15ms` (`fromCache: true`, 0 credits deducted).
  - `?forceRefresh=true` succeeds for `ADMIN`/`MANAGER` and returns `403` for `AGENT`.
  - Concurrent audit test with 1 credit left permits only 1 execution; upstream PageSpeed 500 returns `502` and refunds the credit.
  - `POST /api/v1/leads/bulk-audit` works for `ADMIN`/`MANAGER` and returns `403` for `AGENT`.
- **Commands to Execute:**
  - `npm --prefix backend run typecheck`
  - `npm --prefix backend run test -- tests/unit/ssrf.test.ts tests/unit/scoring.test.ts tests/unit/auditCache.test.ts tests/integration/audit.integration.test.ts`
- **Tests to Run:** SSRF, scoring, cache unit tests + audit integration tests (live, cached, forceRefresh RBAC, concurrent credits, 502 refund, bulk audit).
- **Conditions Required Before Proceeding:** Zero TS errors; all Phase 1–5 tests passing.

---

### Phase 6 — Outreach Email Delivery & Stripe Checkout + Idempotent Webhooks
- **Files to Create / Modify:**
  - `backend/src/utils/emailTemplate.ts`
  - `backend/src/services/{mail.service.ts,billing.service.ts}`
  - `backend/src/schemas/billing.schema.ts`
  - `backend/src/controllers/{audit.controller.ts,billing.controller.ts}`
  - `backend/src/routes/{lead.routes.ts,billing.routes.ts,webhook.routes.ts,index.ts}`
  - `backend/src/app.ts` (verify `webhook.routes` mounted with `express.raw()` BEFORE `express.json()`)
  - `backend/tests/integration/{email.integration.test.ts,billing.webhook.test.ts}`
- **Dependencies:** Phase 5 complete.
- **Expected Output:**
  - `POST /api/v1/leads/:id/send-email`: sends XSS-safe branded HTML audit email via Nodemailer SMTP and sets `Lead.status = 'CONTACTED'`.
  - `POST /api/v1/billing/checkout`, `GET /api/v1/billing/summary`, `GET /api/v1/billing/webhooks` (`ADMIN`), `PATCH /api/v1/billing/quota` (`ADMIN`).
  - `POST /api/v1/webhooks/stripe`: raw-body HMAC signature verification + transactional idempotent `WebhookEvent(externalEventId)` credit fulfillment.
- **Acceptance Criteria:**
  - Sending email on unaudited lead returns `400`; SMTP error returns `502` without changing status; success updates status to `CONTACTED`.
  - Stripe webhook with valid generated test signature credits workspace once; replaying identical `externalEventId` returns `200 { duplicate: true }` with **zero** extra credits; invalid/tampered signature returns `400`.
  - `ADMIN`-only webhook logs & quota override return `403` for `MANAGER`/`AGENT`.
- **Commands to Execute:**
  - `npm --prefix backend run typecheck`
  - `npm --prefix backend run test -- tests/integration/email.integration.test.ts tests/integration/billing.webhook.test.ts`
- **Tests to Run:** Email integration tests + Stripe checkout/webhook idempotency/RBAC integration tests.
- **Conditions Required Before Proceeding:** Zero TS errors; all Phase 1–6 tests passing.

---

### Phase 7 — Swagger OpenAPI 3.0 Docs (`/api/docs`) & Backend Security Audit
- **Files to Create / Modify:**
  - `backend/src/config/swagger.ts`
  - `backend/src/app.ts` (mount `/api/docs` & `/api/docs.json`)
  - `backend/postman/leadpulse.postman_collection.json`
  - `backend/tests/integration/docs.security.test.ts`
- **Dependencies:** Phase 6 complete.
- **Expected Output:** Complete interactive OpenAPI 3.0 Swagger UI at `/api/docs` with JWT Bearer Auth + JSON export at `/api/docs.json` + Postman collection + security header/payload-limit/CORS/rate-limit verification test suite.
- **Acceptance Criteria:**
  - `GET /api/docs/` returns `200` HTML; `GET /api/docs.json` validates as OpenAPI 3.0 with all routes documented.
  - Helmet headers present; `>100kb` JSON rejected; CORS whitelists allowed origin with `credentials: true` and blocks unauthorized origin.
  - Entire backend builds cleanly (`npm run build`) and passes 100% of unit & integration tests (`npm test`).
- **Commands to Execute:**
  - `npm --prefix backend run typecheck`
  - `npm --prefix backend run build`
  - `npm --prefix backend test`
- **Tests to Run:** Full backend Vitest suite (unit + integration).
- **Conditions Required Before Proceeding:** Backend 100% green (`typecheck`, `build`, `test`), zero `any` shortcuts.

---

### Phase 8 — Frontend Strict TypeScript Portal (React + Vite + Tailwind + Axios + TanStack Query)
- **Files to Create / Modify:**
  - `frontend/src/config/env.ts`, `frontend/src/types/api.ts`
  - `frontend/src/api/{client.ts,auth.api.ts,leads.api.ts,billing.api.ts,errors.ts}`
  - `frontend/src/context/AuthContext.tsx`
  - `frontend/src/hooks/{useLeads.ts,useBilling.ts,useDebounce.ts}`
  - `frontend/src/components/{layout/*,guards/*,leads/*,billing/*,ui/*}`
  - `frontend/src/pages/{LoginPage.tsx,RegisterPage.tsx,LeadsPage.tsx,BillingPage.tsx,UnauthorizedPage.tsx}`
  - `frontend/src/{App.tsx,main.tsx,index.css}`
  - `frontend/src/tests/refreshInterceptor.test.ts`
- **Dependencies:** Phase 7 complete (stable backend API contracts).
- **Expected Output:** Complete, responsive, strict TypeScript SaaS portal featuring:
  - Login & Register flows + in-memory JWT storage + single-flight `401 -> /auth/refresh` Axios interceptor queue.
  - Role-based route & UI guards (`ADMIN`, `MANAGER`, `AGENT`).
  - Paginated, filterable, sortable Leads table + Create/Edit modal + ADMIN Delete + Bulk Audit bar.
  - One-click **"Run API Audit"** inspector modal with SSL/HTTP/PageSpeed/Opportunity Score + **Live vs. Redis-Cached badge** + `ADMIN`/`MANAGER` Force Refresh toggle + raw JSON inspector.
  - One-click **"Send Outreach Email"** button with toast confirmation & live `CONTACTED` transition.
  - Billing page with workspace credit pill, Stripe Test Checkout credit pack cards, return banners, and `ADMIN`-only Webhook Audit Log + Quota Override form.
- **Acceptance Criteria:**
  - `frontend` passes `npx tsc --noEmit` with `"strict": true` and zero `any`.
  - `refreshInterceptor.test.ts` proves 4 concurrent 401 calls fire strictly 1 `/auth/refresh` request and replay all 4 calls cleanly.
  - `npm --prefix frontend run build` succeeds with zero warnings/errors.
- **Commands to Execute:**
  - `npm --prefix frontend run typecheck`
  - `npm --prefix frontend test`
  - `npm --prefix frontend run build`
- **Tests to Run:** `refreshInterceptor.test.ts`, strict TypeScript check, Vite production build.
- **Conditions Required Before Proceeding:** Frontend builds & tests cleanly with zero errors.

---

### Phase 9 — End-to-End Integration, Documentation (`README.md`) & Final 100-Point Rubric Audit
- **Files to Create / Modify:**
  - `README.md` (architecture decisions, DB indexes, Redis caching strategy, security hardening, trade-offs, quickstart, env setup, seeded credentials, Stripe CLI webhook guide, demo walkthrough)
  - `REQUIREMENT_MATRIX.md` (update every `REQ-01..REQ-34` with actual verified status & evidence)
- **Dependencies:** Phases 0–8 complete + local Windows PostgreSQL 17 & local Windows-compatible Redis running.
- **Expected Output:** Fully integrated, verified LeadPulse SaaS application ready for local Windows demonstration via pure `npm` commands, backed by complete Windows PowerShell documentation and clean incremental Git history.
- **Acceptance Criteria:**
  - Root `npm run typecheck`, `npm run build`, and `npm test` all exit `0`.
  - Live backend + frontend integration verified end-to-end on Windows (Auth -> RBAC -> Leads -> Live/Cached Audit -> Outreach Email -> Stripe Checkout/Webhook -> Swagger `/api/docs`).
  - Independent check confirms zero `any` abuse, zero Prisma queries in routes/controllers, and every single item in `ASSESSMENT.md` verified with evidence.
- **Commands to Execute (Windows PowerShell):**
  - `npm run check:infra`
  - `npm run db:migrate`
  - `npm run db:seed`
  - `npm run typecheck`
  - `npm run build`
  - `npm test`
  - `git status; git log --oneline`
- **Tests to Run:** Full backend unit + integration suite, frontend unit suite, live smoke verification against running servers.
- **Conditions Required Before Proceeding:** Final sign-off against all 100 rubric points.

