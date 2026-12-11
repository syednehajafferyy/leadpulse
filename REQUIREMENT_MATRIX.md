# LeadPulse SaaS — Requirement Traceability Matrix

> **Stage:** Phase 9 Complete — End-to-End Verified  
> **Source Specification:** [ASSESSMENT.md](./ASSESSMENT.md)  
> **Status Legend:** `NOT_STARTED` | `IN_PROGRESS` | `IMPLEMENTED` | `VERIFIED`  
> **Note:** Every `VERIFIED` entry below is backed by concrete automated tests, live PostgreSQL 17 / Memurai Redis checks, or live Vite-to-Express integration verification. External third-party sandbox credentials (PageSpeed, SMTP, Stripe Test API) remain optional in local dev and are documented transparently.

---

## 1. Rubric Mapping Summary (100 Points Total)

| Rubric Category | Weight | Mapped Requirement IDs |
| --- | --- | --- |
| 1. Strict TypeScript & Layered Architecture | 15 pts | `REQ-01`, `REQ-02`, `REQ-03`, `REQ-04` |
| 2. Authentication, Refresh Rotation & RBAC | 15 pts | `REQ-05`, `REQ-06`, `REQ-07`, `REQ-08` |
| 3. Database Schema, Indexes & Migrations | 15 pts | `REQ-09`, `REQ-10`, `REQ-11` |
| 4. CRUD, Pagination & 3rd-Party API Engine | 20 pts | `REQ-12`, `REQ-13`, `REQ-14`, `REQ-15`, `REQ-16`, `REQ-17`, `REQ-18` |
| 5. Zod Validation & Error Middleware | 10 pts | `REQ-19`, `REQ-20`, `REQ-21` |
| 6. Security Hardening & Redis Caching | 10 pts | `REQ-22`, `REQ-23`, `REQ-24`, `REQ-25` |
| 7. Logging, Automated Tests & Swagger Docs | 15 pts | `REQ-26`, `REQ-27`, `REQ-28` |
| Frontend TypeScript Portal & Deliverables | Cross-cutting (supports all categories + Deliverables 11–15) | `REQ-29`, `REQ-30`, `REQ-31`, `REQ-32`, `REQ-33`, `REQ-34` |

---

## 2. Detailed Requirement Matrix

### Pillar 1 — Strict TypeScript, Layered Architecture & Environment Setup (15 pts)

#### `REQ-01`: 100% Strict TypeScript Across Backend & Frontend
- **Exact Functionality Required:** TypeScript 5.x configured with `"strict": true`, `"noImplicitAny": true`, `"strictNullChecks": true` (plus strict compiler hygiene: `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`) across `/backend` and `/frontend`, with zero `any` shortcuts.
- **Relevant Backend Components:** `backend/tsconfig.json`, `backend/src/types/express.d.ts`, typed Express handlers (`Request`, `Response`, `NextFunction`), Zod-inferred DTOs (`z.infer`).
- **Relevant Frontend Components:** `frontend/tsconfig.json`, `frontend/tsconfig.app.json`, `frontend/src/types/api.ts` mirroring backend DTOs strictly.
- **Database Requirements:** Strongly typed Prisma Client generated from `prisma/schema.prisma`.
- **External Integrations:** Typed wrappers around Stripe SDK, Nodemailer, ioredis, and Google PageSpeed Insights responses (validated with Zod/type guards rather than `as any`).
- **Security Implications:** Eliminates unsafe type coercions that could mask `undefined` auth contexts, null workspace checks, or malformed external payloads.
- **Required Tests:** `npx tsc --noEmit` in both `/backend` and `/frontend`; static audit grep confirming zero `any` escapes in `src/`.
- **Demonstration:** Execute `npm run typecheck` and `npm run build` in root, backend, and frontend with exit code `0`.
- **Status:** `VERIFIED` *(Phase 8 verified across full monorepo: 83 backend `.ts` files + 34 frontend `.ts`/`.tsx` files pass `npm run typecheck` and `npm run build` with `strict: true`, `noImplicitAny: true`, `strictNullChecks: true`, zero `any`, zero `@ts-ignore`, zero unsafe casts.)*

#### `REQ-02`: Clean Layered Backend Architecture & Required Folder Structure
- **Exact Functionality Required:** Strict `routes -> middlewares -> controllers -> services -> models/repositories` layering with **zero SQL/ORM queries inside route files** and HTTP-transport-only controllers. Required directory structure under `/backend`: `prisma/`, `src/config/`, `src/controllers/`, `src/services/`, `src/models/`, `src/routes/`, `src/middlewares/`, `src/types/`, `src/utils/`, `tests/`.
- **Relevant Backend Components:**
  - `src/routes/`: versioned `/api/v1/*` routers
  - `src/middlewares/`: `auth.middleware.ts`, `rbac.middleware.ts`, `validate.middleware.ts`, `rateLimit.middleware.ts`, `error.middleware.ts`, `requestId.middleware.ts`
  - `src/controllers/`: `auth.controller.ts`, `lead.controller.ts`, `audit.controller.ts`, `billing.controller.ts`
  - `src/services/`: `auth.service.ts`, `lead.service.ts`, `auditEngine.service.ts`, `billing.service.ts`, `mail.service.ts`
  - `src/models/`: Prisma data access helpers & DTO mappers (`user.model.ts`, `refreshToken.model.ts`, `lead.model.ts`, `auditReport.model.ts`, `billing.model.ts`, `workspace.model.ts`)
  - `src/utils/`: `ApiError.ts`, `asyncHandler.ts`, `logger.ts`, `ssrf.ts`, `sanitize.ts`, `scoring.ts`
  - `src/types/`: `express.d.ts` augmenting `Express.Request` with `user: { id: string; email: string; role: UserRole; workspaceId: string }` and `requestId: string`.
- **Relevant Frontend Components:** Clean separation into `src/api/`, `src/hooks/`, `src/context/`, `src/components/`, `src/pages/`, `src/types/`.
- **Database Requirements:** Prisma client singleton in `src/config/prisma.ts`, imported only inside `src/models/` (and transactional helpers).
- **External Integrations:** Encapsulated solely inside `src/services/` (`auditEngine.service.ts`, `billing.service.ts`, `mail.service.ts`) and `src/config/redis.ts`.
- **Security Implications:** Enforces clear trust boundaries so authorization, validation, and tenant scoping cannot be bypassed inside route definitions.
- **Required Tests:** Unit tests mocking `models/` layer independently from `services/`; code inspection verifying zero Prisma imports in `src/routes/` or `src/controllers/`.
- **Demonstration:** Directory tree inspection and import-boundary audit.
- **Status:** `VERIFIED` *(Phase 6 backend verified: complete `routes -> middlewares -> controllers -> services -> models` layering across `auth`, `user`, `lead`, `audit`, `mail`, `billing`, and `webhook` modules with `0` Prisma imports in `src/routes/` or `src/controllers/`; frontend layering arrives in Phase 8.)*

#### `REQ-03`: Fail-Fast Zod `.env` Validation & `.env.example`
- **Exact Functionality Required:** Validate `NODE_ENV`, `PORT`, `DATABASE_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CORS_ORIGINS`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `PAGESPEED_API_KEY` (plus `FRONTEND_URL`, `SMTP_FROM`) at server startup using Zod. Fail fast with explicit field errors if any required variable is missing or malformed. Ship clean `.env.example`.
- **Relevant Backend Components:** `backend/src/config/env.ts`, `backend/.env.example`, root `.env.example`.
- **Relevant Frontend Components:** `frontend/src/config/env.ts` (validating `VITE_API_BASE_URL`), `frontend/.env.example`.
- **Database Requirements:** `DATABASE_URL` validated as non-empty PostgreSQL URI.
- **External Integrations:** `REDIS_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SMTP_*`, `PAGESPEED_API_KEY` validated at boot.
- **Security Implications:** Prevents insecure fallback secrets (e.g., weak JWT secrets < 32 chars) and prevents silent misconfiguration of Stripe/SMTP in production.
- **Required Tests:** Unit tests verifying `parseEnv()` throws descriptive Zod error on missing/short secrets or invalid URLs/ports and parses valid env cleanly.
- **Demonstration:** Boot server without required env var to demonstrate fail-fast exit; boot with valid `.env` to demonstrate clean startup.
- **Status:** `VERIFIED` *(Phase 1 verified: `backend/src/config/env.ts` validates required core vars and optional-in-dev/required-in-prod external credentials via Zod; 8/8 tests passing in `backend/tests/unit/env.test.ts`.)*

#### `REQ-04`: Strict Dynamic CORS Configuration
- **Exact Functionality Required:** Dynamically whitelist allowed frontend origins parsed from `CORS_ORIGINS` (comma-separated), enable `credentials: true` for HttpOnly refresh cookies, restrict allowed HTTP methods to `GET, POST, PATCH, DELETE, OPTIONS`, and restrict allowed headers (`Content-Type`, `Authorization`, `X-Request-Id`). Reject unlisted origins.
- **Relevant Backend Components:** `backend/src/config/cors.ts`, wired in `backend/src/app.ts`.
- **Relevant Frontend Components:** Axios instance configured with `withCredentials: true`.
- **Database Requirements:** None.
- **External Integrations:** None.
- **Security Implications:** Prevents cross-origin credentialed CSRF/data-exfiltration; avoids wildcard `*` with `credentials: true`.
- **Required Tests:** Integration test verifying `Access-Control-Allow-Origin` + `Access-Control-Allow-Credentials: true` for whitelisted origin, and rejection/absence of allow header for unauthorized origin.
- **Demonstration:** Preflight `OPTIONS` and credentialed `POST /api/v1/auth/refresh` from allowed vs. disallowed origins.
- **Status:** `VERIFIED` *(Phase 1 verified: `backend/src/config/cors.ts` dynamically whitelists `CORS_ORIGINS` with `credentials: true` and restricted methods/headers; verified in `backend/tests/unit/app.foundation.test.ts`.)*

---

### Pillar 2 — Authentication, Refresh Rotation & RBAC (15 pts)

#### `REQ-05`: User Registration & Login (`POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`)
- **Exact Functionality Required:** Register creates a new workspace (with starter audit credits, e.g. `10`) and initial `ADMIN` user (or joins via admin-managed flow), hashing passwords with `bcryptjs` (12+ salt rounds) or Argon2 (`argon2id`). Login validates credentials against active users (`isActive: true`). Neither endpoint ever exposes `passwordHash`. `GET /api/v1/auth/me` returns authenticated user profile + workspace details & current `auditCredits`.
- **Relevant Backend Components:** `auth.routes.ts`, `auth.controller.ts`, `auth.service.ts`, `user.model.ts`, `workspace.model.ts`, `auth.schema.ts`.
- **Relevant Frontend Components:** `LoginPage.tsx`, `RegisterPage.tsx`, `AuthContext.tsx`.
- **Database Requirements:** `User` (unique `email`), `Workspace` (`auditCredits`), `RefreshToken`.
- **External Integrations:** None.
- **Security Implications:** Timing-safe password verification; generic invalid-credentials message (`401`) preventing email enumeration on login; `409 Conflict` on duplicate registration email; `passwordHash` omitted at both Prisma query and DTO mapper layers.
- **Required Tests:** Unit tests for password hashing/verification & DTO sanitization; Supertest tests for register (`201`), duplicate register (`409`), login (`200`), bad password (`401`), inactive user (`403`/`401`), and assertion that `passwordHash` is absent from response JSON.
- **Demonstration:** Register new workspace account, log in as seeded `ADMIN`/`MANAGER`/`AGENT`, verify `passwordHash` never appears in network payload.
- **Status:** `VERIFIED` *(Phase 3 verified: `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me` with `bcryptjs` 12 rounds, zero `passwordHash` leakage, `409` duplicate email, `401` generic invalid credentials, `403` inactive user; verified by unit tests & `auth.integration.test.ts` on `leadpulse_test`.)*

#### `REQ-06`: JWT Access Token + Refresh Token Rotation & Reuse Detection
- **Exact Functionality Required:**
  - Access Token: 15-minute expiry (`15m`), signed with `JWT_ACCESS_SECRET`, payload `{ sub, email, role, workspaceId }`, sent via `Authorization: Bearer {token}`.
  - Refresh Token: 7-day expiry (`7d`), signed with `JWT_REFRESH_SECRET` (with unique `jti` and `familyId`), SHA-256 hash stored in `RefreshToken` table, issued via `HttpOnly`, `Secure` (enforced in production; configurable for localhost HTTP dev), `SameSite=Strict` cookie scoped to `/api/v1/auth`.
  - `POST /api/v1/auth/refresh`: verifies cookie JWT & DB hash, checks not expired & not revoked; if a **revoked** token is replayed (reuse detection), revokes the entire token family for that user and returns `401`. Otherwise atomically marks old token `revokedAt = now()` and issues rotated Access + Refresh pair.
  - `POST /api/v1/auth/logout`: revokes active refresh token in DB and clears cookie.
- **Relevant Backend Components:** `auth.service.ts`, `refreshToken.model.ts`, `auth.controller.ts`, `auth.middleware.ts`, `cookie` options helper.
- **Relevant Frontend Components:** `api/client.ts` (Axios response interceptor with single-flight concurrent refresh queue), `AuthContext.tsx` (in-memory access token storage — never `localStorage`!).
- **Database Requirements:** `RefreshToken(id, tokenHash, familyId, userId, expiresAt, revokedAt, replacedByTokenId, createdAt)` with index on `(userId, expiresAt)` and unique index on `tokenHash`.
- **External Integrations:** None.
- **Security Implications:** Prevents XSS token theft (refresh token inaccessible to JS; access token held in memory); limits stolen refresh token window via rotation + reuse family revocation.
- **Required Tests:** Unit tests for JWT signing/verification & token hashing; Supertest integration tests for login cookie flags (`HttpOnly`, `SameSite=Strict`), refresh rotation issuing new cookie & invalidating old cookie, **replay of rotated refresh token triggering full family revocation (`401`)**, and logout revoking refresh token.
- **Demonstration:** Inspect `Set-Cookie` headers, refresh token flow, replay old cookie to trigger `401` family revocation, and confirm browser silent refresh on expired access token.
- **Status:** `VERIFIED` *(Phase 3 backend verified: 15m Access JWT, 7d Refresh JWT hashed with SHA-256 in PostgreSQL, `HttpOnly`/`SameSite=Strict`/env-aware `Secure` cookie on `/api/v1/auth`, atomic CAS rotation, token-family reuse detection (`401 TOKEN_REUSE_DETECTED`), and logout revocation verified in `auth.helpers.test.ts` and `auth.integration.test.ts` on `leadpulse_test`. Frontend interceptor tracked separately under `REQ-29`.)*

#### `REQ-07`: Role-Based Access Control (RBAC) Middleware
- **Exact Functionality Required:** Typed `authorizeRoles(...roles: UserRole[])` middleware enforcing 3 roles:
  - `ADMIN`: full management, `DELETE /api/v1/leads/:id`, billing/webhook audit logs (`GET /api/v1/billing/webhooks`), quota overrides (`PATCH /api/v1/billing/quota`), user listing/management, bulk & single audits, force cache refresh, Stripe checkout, outreach emails.
  - `MANAGER`: create/assign/edit leads (`POST`, `PATCH`), view all workspace leads, run single & bulk API audits (`POST /run-audit`, `POST /bulk-audit`), force cache refresh (`?forceRefresh=true`), trigger Stripe checkout (`POST /api/v1/billing/checkout`), send outreach emails. Cannot delete leads (`403`), cannot view webhook audit logs (`403`), cannot override quotas (`403`).
  - `AGENT`: view ONLY assigned leads (`assignedToId = user.id`), run single-domain API audits on assigned leads (no `forceRefresh=true`), send outreach emails on assigned leads. Cannot create/edit/delete leads (`403`), cannot run bulk audits (`403`), cannot access billing checkout/webhooks/quota (`403`).
- **Relevant Backend Components:** `src/middlewares/rbac.middleware.ts`, route bindings across `lead.routes.ts`, `billing.routes.ts`, `user.routes.ts`.
- **Relevant Frontend Components:** `RoleGuard.tsx`, conditional action buttons & navigation items by role.
- **Database Requirements:** `UserRole` enum (`ADMIN | MANAGER | AGENT`) on `User`.
- **External Integrations:** None.
- **Security Implications:** Strict server-side enforcement (UI hiding is cosmetic only); every protected route pairs `authenticate` + `authorizeRoles(...)`.
- **Required Tests:** Unit tests on `authorizeRoles` (allowed role passes, disallowed role throws `403`, missing `req.user` throws `401`); Supertest integration matrix testing `ADMIN`, `MANAGER`, and `AGENT` across restricted endpoints expecting `403`.
- **Demonstration:** Log in sequentially as `AGENT`, `MANAGER`, and `ADMIN` to prove UI + API `403` enforcement on delete, bulk audit, billing, and forceRefresh.
- **Status:** `VERIFIED` *(Phase 6 backend verified: `authorizeRoles(...)` RBAC verified via unit tests and Supertest suites across every backend module — `/api/v1/users`, `/api/v1/leads` CRUD, `/run-audit` (`forceRefresh`), `/bulk-audit`, `/send-email`, `/billing/summary`, `/billing/checkout`, and `ADMIN`-only `/billing/webhooks`, `/billing/transactions`, `/billing/quota` on `leadpulse_test`.)*

#### `REQ-08`: Multi-Tenant Workspace Isolation & Agent Assignment Scoping
- **Exact Functionality Required:** Every lead, audit report, webhook event, credit balance, and user query is strictly scoped by `req.user.workspaceId`. Cross-workspace resource access returns `404 Not Found` (preventing cross-tenant ID existence leaks). `AGENT` access to a lead in the same workspace not assigned to them returns `403 Forbidden`.
- **Relevant Backend Components:** `lead.service.ts`, `lead.model.ts`, `auditEngine.service.ts`, `mail.service.ts`, `billing.service.ts`.
- **Relevant Frontend Components:** Workspace header context displaying active workspace name and credits.
- **Database Requirements:** `workspaceId` FK (`onDelete: Cascade`) on `User`, `Lead`, `AuditReport`, `WebhookEvent`, `CreditTransaction`.
- **External Integrations:** Stripe Checkout metadata binds `workspaceId` so webhooks credit only the originating workspace.
- **Security Implications:** Eliminates IDOR (Insecure Direct Object Reference) both across tenants and across agents within the same workspace.
- **Required Tests:** Integration tests creating a second workspace (`Workspace B`) and asserting `Workspace A` ADMIN cannot read, audit, email, patch, or delete `Workspace B` leads (`404`), and `AGENT` cannot read/audit unassigned leads in their own workspace (`403`).
- **Demonstration:** Automated Supertest isolation suite passing.
- **Status:** `VERIFIED` *(Phase 6 backend verified: strict workspace scoping (`404` cross-tenant) and `AGENT` assigned-only scoping (`403` unassigned) verified across `/api/v1/users`, `/api/v1/leads`, `/run-audit`, `/bulk-audit`, `/send-email`, `/billing/checkout/:sessionId`, `/billing/webhooks`, `/billing/transactions`, and `/billing/quota` on `leadpulse_test`.)*

---

### Pillar 3 — Database Schema, Indexes, Migrations & Seeding (15 pts)

#### `REQ-09`: Normalized PostgreSQL Schema with Prisma ORM
- **Exact Functionality Required:** Relational PostgreSQL tables with UUID primary keys, strict foreign keys, enums, timestamps, and JSONB payload columns:
  - `Workspace`: `id`, `name`, `slug` (unique), `auditCredits` (Int, default `10`), `planTier` (`STARTER | PRO | ENTERPRISE`), `createdAt`, `updatedAt`.
  - `User`: `id`, `workspaceId` (FK -> `Workspace`), `name`, `email` (unique), `passwordHash`, `role` (`ADMIN | MANAGER | AGENT`), `isActive`, `createdAt`, `updatedAt`.
  - `RefreshToken`: `id`, `tokenHash` (unique), `familyId`, `userId` (FK -> `User`, `onDelete: Cascade`), `expiresAt`, `revokedAt`, `replacedByTokenId`, `createdAt`.
  - `Lead`: `id`, `workspaceId` (FK -> `Workspace`), `companyName`, `domain`, `contactEmail`, `status` (`NEW | AUDITED | CONTACTED | CONVERTED`), `score` (Int), `assignedToId` (FK -> `User`, nullable), `createdById` (FK -> `User`), `createdAt`, `updatedAt`.
  - `AuditReport`: `id`, `leadId` (FK -> `Lead`, `onDelete: Cascade`), `workspaceId` (FK -> `Workspace`), `performanceScore`, `seoScore`, `sslValid`, `httpStatus`, `responseTimeMs`, `fromCache`, `rawPayload` (`Json` / JSONB), `executedAt`.
  - `WebhookEvent`: `id`, `workspaceId` (FK -> `Workspace`, nullable), `provider`, `externalEventId` (unique), `eventType`, `amount`, `currency`, `creditsAdded`, `status` (`PENDING | PROCESSED | FAILED | IGNORED`), `payload` (`Json` / JSONB), `processedAt`.
  - `CreditTransaction`: `id`, `workspaceId` (FK -> `Workspace`), `userId` (FK -> `User`, nullable), `delta` (Int), `reason` (`STARTER_GRANT | AUDIT_EXECUTION | AUDIT_REFUND | STRIPE_TOPUP | ADMIN_OVERRIDE`), `referenceId`, `createdAt`.
- **Relevant Backend Components:** `backend/prisma/schema.prisma`, `backend/src/config/prisma.ts`, `backend/src/models/*.ts`.
- **Relevant Frontend Components:** Type definitions matching persisted domain models.
- **Database Requirements:** PostgreSQL 16/17 with Prisma ORM; cascade delete on `RefreshToken -> User` and `AuditReport -> Lead`.
- **External Integrations:** None.
- **Security Implications:** Referential integrity prevents orphaned tokens/reports; `CHECK`/transactional guards prevent negative `auditCredits`.
- **Required Tests:** `npx prisma validate`, `npm run db:migrate`, schema inspection tests verifying cascade deletes and unique constraints.
- **Demonstration:** Inspect `schema.prisma` + generated SQL migration files.
- **Status:** `VERIFIED` *(Phase 2 live-verified on `leadpulse` and `leadpulse_test`: all 7 tables, 5 enums, 10 FKs with `ON DELETE CASCADE` on `RefreshToken -> User` and `AuditReport -> Lead`, and `src/models/*` mappers verified.)*

#### `REQ-10`: Explicit Composite & Lookup Indexes
- **Exact Functionality Required:** Define all required indexes explicitly in `schema.prisma` and verify in SQL migrations:
  - `Lead(status, createdAt)` + `Lead(workspaceId, status, createdAt)`
  - `Lead(domain)` + `Lead(workspaceId, domain)`
  - `Lead(assignedToId)`
  - `RefreshToken(userId, expiresAt)`
  - `WebhookEvent(externalEventId)` (unique index)
  - Supporting indexes: `AuditReport(leadId, executedAt)`, `User(workspaceId, role)`, `CreditTransaction(workspaceId, createdAt)`.
- **Relevant Backend Components:** `backend/prisma/schema.prisma`, `backend/prisma/migrations/*/migration.sql`.
- **Relevant Frontend Components:** None.
- **Database Requirements:** Explicit `CREATE INDEX` / `CREATE UNIQUE INDEX` statements in committed SQL migration.
- **External Integrations:** None.
- **Security Implications:** Prevents full-table scans under search/pagination load (DoS resilience) and guarantees atomic uniqueness on `WebhookEvent.externalEventId`.
- **Required Tests:** Inspect generated SQL migration file + verify index existence via PostgreSQL `pg_indexes` query during DB verification.
- **Demonstration:** Show `migration.sql` `CREATE INDEX` statements and explain query-plan rationale in `README.md`.
- **Status:** `VERIFIED` *(Phase 2 live-verified via `pg_indexes` on both `leadpulse` and `leadpulse_test`: all 17 indexes exist, including `Lead_status_createdAt_idx`, `Lead_workspaceId_status_createdAt_idx`, `Lead_domain_idx`, `Lead_workspaceId_domain_idx`, `Lead_assignedToId_idx`, `RefreshToken_userId_expiresAt_idx`, and unique `WebhookEvent_externalEventId_key`.)*

#### `REQ-11`: Versioned Migrations & Idempotent Seed Script (`db:migrate`, `db:seed`)
- **Exact Functionality Required:** `npm run db:migrate` applies versioned SQL migrations cleanly against the local Windows PostgreSQL 17 database (`leadpulse`); `npm run db:seed` idempotently creates default workspace (`LeadPulse Demo Agency`, 25 starter credits), credentials for `ADMIN`, `MANAGER`, and `AGENT`, plus **15 realistic B2B leads** across varied statuses (`NEW`, `AUDITED`, `CONTACTED`, `CONVERTED`), scores, and agent assignments (plus sample historical audit reports for already-audited leads).
- **Relevant Backend Components:** `backend/prisma/migrations/`, `backend/prisma/seed.ts`, `backend/package.json` scripts (`db:migrate`, `db:seed`), root `package.json` forwarding scripts.
- **Relevant Frontend Components:** Demo login helper / documented credentials matching seeded users.
- **Database Requirements:** Local Windows PostgreSQL 17 (`postgresql-x64-17` on `127.0.0.1:5432`) populated cleanly via `npm` commands; running `db:seed` twice produces no duplicate errors.
- **External Integrations:** None.
- **Security Implications:** Seed credentials clearly marked as demo/dev-only; password hashes generated via real hashing helper (12 rounds).
- **Required Tests:** Execute `npm run db:migrate` and `npm run db:seed` twice against local PostgreSQL 17 and verify exact row counts (3 users, 15 leads).
- **Demonstration:** Verify `postgresql-x64-17` is running, execute `npm run db:migrate`, `npm run db:seed`, then query `/api/v1/leads`.
- **Status:** `VERIFIED` *(Phase 2 live-verified: `20261209000000_init` migrated cleanly on both `leadpulse` and `leadpulse_test` with safety-guard target checks; `npm run db:seed` executed twice against `leadpulse` only with zero duplicates — `1` workspace (`25` credits, `PRO`), `3` role users, `15` leads, `9` audit reports, `1` credit transaction; `leadpulse_test` confirmed untouched at `0` rows.)*

---

### Pillar 4 — Core API Endpoints & Third-Party Integrations (20 pts)

#### `REQ-12`: Lead CRUD with Pagination, Filtering & Sorting
- **Exact Functionality Required:**
  - `GET /api/v1/leads`: query params `page` (default 1), `limit` (default 10, max 100), `status`, `minScore`, `search` (case-insensitive match on `companyName`, `domain`, `contactEmail`), `sortBy` (`createdAt | score | companyName | status | updatedAt`), `sortOrder` (`asc | desc`). Returns `{ success: true, data: [...], meta: { total, page, limit, totalPages } }`.
  - `POST /api/v1/leads` (`ADMIN`, `MANAGER`): creates lead (`201`), validates/normalizes domain and sanitizes strings, verifies `assignedToId` belongs to same workspace.
  - `GET /api/v1/leads/:id` (`ADMIN`, `MANAGER`, assigned `AGENT`): returns lead + recent `auditReports` (`200`).
  - `PATCH /api/v1/leads/:id` (`ADMIN`, `MANAGER`): updates fields/status/assignment (`200`).
  - `DELETE /api/v1/leads/:id` (`ADMIN` only): deletes lead and cascades audit reports (`204 No Content`).
- **Relevant Backend Components:** `lead.routes.ts`, `lead.controller.ts`, `lead.service.ts`, `lead.model.ts`, `lead.schema.ts`.
- **Relevant Frontend Components:** `LeadsPage.tsx`, `LeadsTable.tsx`, `LeadFormModal.tsx`, `useLeads.ts` (TanStack Query).
- **Database Requirements:** Uses composite indexes on `Lead(workspaceId, status, createdAt)`, `Lead(domain)`, `Lead(assignedToId)`.
- **External Integrations:** None.
- **Security Implications:** Whitelisted `sortBy` enum via Zod (prevents arbitrary column injection); strict workspace & agent scoping; XSS sanitization on text fields.
- **Required Tests:** Supertest tests for pagination math (`meta.total`, `meta.totalPages`), filtering by `status`/`minScore`/`search`, sorting, `POST` (`201`), `PATCH` (`200`), `DELETE` (`204` for ADMIN, `403` for MANAGER/AGENT), `404` for unknown UUID, `422` for invalid query/UUID.
- **Demonstration:** Filter, search, sort, paginate, create, edit, and delete leads via Swagger & Frontend portal.
- **Status:** `VERIFIED` *(Phase 4 verified: full `GET`/`POST`/`GET /:id`/`PATCH /:id`/`DELETE /:id` CRUD, pagination metadata, `status`/`minScore`/`search`/`assignedToId` filtering, whitelisted sorting, XSS sanitization, domain normalization, cascade delete, RBAC, and cross-workspace isolation verified in `lead.schema.test.ts`, `lead.service.test.ts`, `leads.integration.test.ts`, and `rbac.isolation.test.ts` on `leadpulse_test`.)*

#### `REQ-13`: Real SSL & HTTP Health Probing Engine
- **Exact Functionality Required:** Real network inspection of the prospect domain: validates hostname + resolves DNS safely (SSRF-checked), performs TLS handshake via Node `tls.connect` (validating certificate chain `socket.authorized`, expiry, TLS protocol) and HTTP/HTTPS `GET`/`HEAD` request with strict timeout (8s) capturing `sslValid`, `httpStatus`, and actual `responseTimeMs`.
- **Relevant Backend Components:** `auditEngine.service.ts`, `src/utils/ssrf.ts`.
- **Relevant Frontend Components:** Audit Inspector Modal displaying SSL Valid/Invalid badge, HTTP status code, and latency in ms.
- **Database Requirements:** Persisted in `AuditReport(sslValid, httpStatus, responseTimeMs, rawPayload)`.
- **External Integrations:** Direct TLS/HTTPS connection to target prospect domain (pinned to SSRF-validated IP with SNI `servername`).
- **Security Implications:** Strictly guarded by SSRF validator + DNS rebinding protection + response size/redirect caps + socket timeout.
- **Required Tests:** Unit tests with mocked TLS/HTTP probes (valid cert, expired/self-signed cert, connection refused, timeout) + real/loopback-blocked SSRF tests.
- **Demonstration:** Run audit on a real public domain (e.g. `example.com`) showing live SSL cert validity & measured latency.
- **Status:** `VERIFIED` *(Phase 5 verified: IP-pinned `tls.connect` certificate validity/expiry probe and IP-pinned HTTP/HTTPS health probe with strict 8s timeouts and per-hop redirect SSRF revalidation implemented in `backend/src/utils/domainProbe.ts`; verified in `ssrf.test.ts` and `audit.integration.test.ts`.)*

#### `REQ-14`: Google PageSpeed Insights REST API Integration (Timeout + Retry)
- **Exact Functionality Required:** Call Google PageSpeed Insights v5 API (`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=https://{hostname}&category=performance&category=seo&strategy=mobile&key={PAGESPEED_API_KEY}`) with strict request timeout (20s) and bounded exponential backoff retry on transient `429`/`5xx`/timeout failures. Parse `lighthouseResult.categories.performance.score` and `seo.score` (0–100) safely via Zod. On permanent upstream failure, throw `ApiError(502, 'UPSTREAM_API_ERROR', ...)` and refund any deducted credit.
- **Relevant Backend Components:** `auditEngine.service.ts`, `src/config/env.ts`.
- **Relevant Frontend Components:** Audit Inspector Modal showing Performance & SEO gauges/scores and clean error banner on `502`.
- **Database Requirements:** Persisted in `AuditReport(performanceScore, seoScore, rawPayload)`.
- **External Integrations:** Google PageSpeed Insights API v5.
- **Security Implications:** `PAGESPEED_API_KEY` stays strictly server-side and is never echoed in logs, `rawPayload`, or API responses.
- **Required Tests:** Unit tests mocking PageSpeed responses: 200 success, transient 503 then retry success, permanent 500/timeout -> `502` + credit refund, malformed JSON payload handling.
- **Demonstration:** Run live audit via UI/Swagger showing live PageSpeed metrics and persisted `AuditReport`.
- **Status:** `VERIFIED` *(Phase 5 verified: official PageSpeed Insights v5 client in `backend/src/utils/pageSpeed.ts` with 15s timeout, bounded exponential-backoff retry on 429/5xx/timeout, Zod payload validation, missing-key `502`, and zero API-key leakage; verified in `pageSpeed.test.ts` and `audit.integration.test.ts` including automatic credit refund on `502`.)*

#### `REQ-15`: Deterministic Lead Opportunity Scoring & Single/Bulk Audit Endpoints
- **Exact Functionality Required:**
  - `POST /api/v1/leads/:id/run-audit` (`ADMIN`, `MANAGER`, assigned `AGENT`; `?forceRefresh=true` restricted to `ADMIN`/`MANAGER`): chains SSRF check -> Redis cache check -> atomic credit deduction (on live run) -> SSL/HTTP probe + PageSpeed Insights API -> calculates deterministic 0–100 Lead Opportunity Score -> caches in Redis (24h) -> persists `AuditReport` -> updates `Lead.score` and `Lead.status = 'AUDITED'`.
  - `POST /api/v1/leads/bulk-audit` (`ADMIN`, `MANAGER` only): executes bounded-concurrency audits across a validated array of lead IDs (max 10 per request), returning per-lead success/failure summary without partial silent corruption.
  - Transparent scoring formula (higher score = greater agency sales opportunity): weighted blend of performance deficit `(100 - performanceScore) * 0.40`, SEO deficit `(100 - seoScore) * 0.35`, SSL absence (`!sslValid ? 15 : 0`), and slow response penalty (`responseTimeMs > 1500 ? 10 : responseTimeMs > 800 ? 5 : 0`), rounded and clamped `[0, 100]`.
- **Relevant Backend Components:** `audit.controller.ts`, `auditEngine.service.ts`, `src/utils/scoring.ts`, `auditReport.model.ts`, `lead.routes.ts`.
- **Relevant Frontend Components:** `AuditInspectorModal.tsx`, `BulkAudit` toolbar action (`ADMIN`/`MANAGER`).
- **Database Requirements:** `AuditReport` insert + `Lead` update (`score`, `status`) inside transaction.
- **External Integrations:** Target domain TLS/HTTP + Google PageSpeed Insights + Redis.
- **Security Implications:** Role enforcement on `forceRefresh` and `bulk-audit`; workspace & agent authorization verified before touching credits or network.
- **Required Tests:** Unit tests on `calculateOpportunityScore` edge cases (perfect site vs broken SSL slow site, clamping); integration tests for single audit, cached repeat audit, `AGENT` forbidden on `forceRefresh=true` and `/bulk-audit`.
- **Demonstration:** Run live audit (observe `fromCache: false`, status -> `AUDITED`, score updated), run again immediately (observe `fromCache: true`, `<15ms`), run bulk audit as `MANAGER`.
- **Status:** `VERIFIED` *(Phase 5 verified: deterministic `calculateOpportunityScore` (`scoring.ts`), `auditEngine.service.ts`, `audit.controller.ts`, `POST /api/v1/leads/:id/run-audit`, and `POST /api/v1/leads/bulk-audit` (max 10 leads, bounded concurrency, partial-failure isolation) with atomic PostgreSQL credits, single-flight duplicate coalescing, and compensating 502 refunds; verified in `scoring.test.ts` and `audit.integration.test.ts` on `leadpulse_test`.)*

#### `REQ-16`: Automated Branded HTML Outreach Email (`POST /api/v1/leads/:id/send-email`)
- **Exact Functionality Required:** Dispatches a formatted, branded HTML audit report email (with plain-text fallback) to `lead.contactEmail` via Nodemailer SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`) using the lead's latest `AuditReport`, and updates `Lead.status` to `CONTACTED`. Rejects with `400`/`422` if the lead has not been audited yet.
- **Relevant Backend Components:** `audit.controller.ts` (or `lead.controller.ts`), `mail.service.ts`, `src/utils/emailTemplate.ts`, `src/utils/sanitize.ts`.
- **Relevant Frontend Components:** "Send Outreach Email" button in Leads Table / Audit Inspector Modal with loading & confirmation toast.
- **Database Requirements:** Reads latest `AuditReport` for lead; updates `Lead.status = 'CONTACTED'`.
- **External Integrations:** SMTP server via Nodemailer (supports Ethereal Email / Mailpit / Resend SMTP / SendGrid SMTP cleanly).
- **Security Implications:** HTML-escapes all interpolated lead fields (`companyName`, `domain`, `contactEmail`) to prevent HTML/email injection; rejects header injection (`\r`/`\n`) in email subjects/addresses; returns `502` on SMTP transport failure without falsely updating status to `CONTACTED`.
- **Required Tests:** Unit tests for HTML template escaping & Nodemailer transport mock; Supertest integration test verifying `200` + lead status transition to `CONTACTED`, `400` if no audit exists, `403` for unassigned `AGENT`, `502` on SMTP error (status unchanged).
- **Demonstration:** Click "Send Outreach Email" on audited lead; display delivery confirmation / SMTP preview and updated `CONTACTED` badge.
- **Status:** `VERIFIED` *(Phase 6 verified with mocked Nodemailer transport on `leadpulse_test`: branded responsive HTML + text template with strict XSS/CRLF escaping (`emailTemplate.ts`), `mail.service.ts`, `POST /api/v1/leads/:id/send-email` transitioning lead to `CONTACTED`, rejecting unaudited leads (`400`), preserving status on SMTP `502` failure, and enforcing `AGENT` assignment (`403`) & cross-workspace (`404`) isolation in `emailTemplate.test.ts` and `email.integration.test.ts`. Live external SMTP delivery requires real SMTP credentials in `backend/.env`.)*

#### `REQ-17`: Stripe Test Mode Checkout & Billing Endpoints
- **Exact Functionality Required:**
  - `POST /api/v1/billing/checkout` (`ADMIN`, `MANAGER` only): validates selected credit pack (`STARTER_50`, `GROWTH_200`, `AGENCY_500`), creates Stripe Test Mode Checkout Session (`mode: 'payment'`) with server-controlled pricing and `metadata: { workspaceId, userId, packId, credits }`, returning `{ checkoutUrl, sessionId }`.
  - `GET /api/v1/billing/summary` (`ADMIN`, `MANAGER` only — `AGENT` receives `403` and reads workspace credit count via `GET /api/v1/auth/me`): returns workspace `auditCredits`, `planTier`, Stripe config readiness, and server-authoritative credit packs.
  - `GET /api/v1/billing/webhooks` (`ADMIN` only): paginated billing/webhook audit log from `WebhookEvent`.
  - `GET /api/v1/billing/transactions` (`ADMIN` only): paginated workspace credit transaction ledger.
  - `PATCH /api/v1/billing/quota` (`ADMIN` only): manual workspace credit quota override recorded in `CreditTransaction` (`ADMIN_OVERRIDE`).
- **Relevant Backend Components:** `billing.routes.ts`, `billing.controller.ts`, `billing.service.ts`, `billing.model.ts`, `billing.schema.ts`.
- **Relevant Frontend Components:** `BillingPage.tsx` (Credit Pack cards -> Stripe redirect, Checkout success/cancel banners, ADMIN Webhook Logs table, ADMIN Quota Override form).
- **Database Requirements:** `Workspace`, `WebhookEvent`, `CreditTransaction`.
- **External Integrations:** Stripe Node SDK (Test Mode Checkout Sessions API).
- **Security Implications:** Prices and credit quantities resolved strictly server-side from catalog (never trust client-sent dollar amount or credit count); `ADMIN`-only protection on webhook logs and quota overrides.
- **Required Tests:** Supertest tests verifying `ADMIN`/`MANAGER` can create mocked checkout session (`200`), `AGENT` receives `403`, `ADMIN` can inspect webhook logs & override quota while `MANAGER`/`AGENT` receive `403`.
- **Demonstration:** Launch Stripe Test Checkout from Billing page, view credit pack flow, demonstrate ADMIN webhook logs & quota override.
- **Status:** `VERIFIED` *(Phase 6 RBAC-audited & verified with mocked Stripe Checkout API on `leadpulse_test`: Stripe Test Mode `sk_test_*` enforcement, server-authoritative `CREDIT_PACK_CATALOG` (`STARTER_50`, `GROWTH_200`, `AGENCY_500`), `ADMIN`/`MANAGER` access on `POST /api/v1/billing/checkout` (per `ASSESSMENT.md` line 55), `GET /api/v1/billing/checkout/:sessionId`, and `GET /api/v1/billing/summary` (`AGENT` -> `403` on all billing endpoints), plus strictly `ADMIN`-only `GET /api/v1/billing/webhooks`, `GET /api/v1/billing/transactions`, `PATCH /api/v1/billing/quota` (`MANAGER` & `AGENT` -> `403`) verified in `billing.schema.test.ts` and `billing.webhook.test.ts`.)*

#### `REQ-18`: Signature-Verified, Idempotent Stripe Webhook & Atomic Credit Management
- **Exact Functionality Required:**
  - `POST /api/v1/webhooks/stripe`: mounted with `express.raw({ type: 'application/json' })` **before** `express.json()`. Verifies `stripe-signature` header via `stripe.webhooks.constructEvent(rawBody, sig, STRIPE_WEBHOOK_SECRET)`. Invalid or missing signature returns `400`.
  - Idempotent credit fulfillment: inside a single `prisma.$transaction`, inserts `WebhookEvent` keyed by unique `externalEventId = event.id`. If `P2002` (already processed), exits cleanly with `200 { received: true, duplicate: true }` and zero additional credits. Otherwise atomically increments `Workspace.auditCredits` and records `CreditTransaction` (`STRIPE_TOPUP`).
  - Atomic credit deduction on live audit: conditional atomic DB decrement (`UPDATE workspaces SET audit_credits = audit_credits - 1 WHERE id = $1 AND audit_credits >= 1`) returning `402`/`403` (`INSUFFICIENT_CREDITS`) when credits reach `0`—guaranteed race-condition free under concurrent requests.
- **Relevant Backend Components:** `webhook.routes.ts`, `billing.controller.ts`, `billing.service.ts`, `billing.model.ts`, `workspace.model.ts`, `app.ts` middleware ordering.
- **Relevant Frontend Components:** Automatic refresh of workspace credits pill via TanStack Query invalidation after audit or checkout return.
- **Database Requirements:** Unique index on `WebhookEvent(externalEventId)`; atomic `UPDATE ... WHERE audit_credits >= 1` / Prisma transaction.
- **External Integrations:** Stripe Webhook signing (`stripe.webhooks.constructEvent`).
- **Security Implications:** Raw-body HMAC verification prevents spoofed top-ups; unique DB constraint prevents race-condition duplicate webhook replays from double-crediting.
- **Required Tests:** Supertest tests generating real Stripe webhook signatures via `stripe.webhooks.generateTestHeaderString`: valid signature credits workspace once (`200`), **replaying identical event ID a second time does NOT add credits again (`200`, `duplicate: true`)**, tampered body or wrong secret returns `400`; concurrency unit/integration test proving 2 concurrent audits with 1 credit left allow only 1 execution.
- **Demonstration:** Trigger Stripe CLI / signed test webhook twice and show credit balance increases exactly once and appears in ADMIN Webhook Audit Log.
- **Status:** `VERIFIED` *(Phase 6 verified on `leadpulse_test` using real `stripe.webhooks.constructEvent` HMAC verification on raw `express.raw()` body before `express.json()`: rejects missing/invalid/tampered/live-mode signatures (`400`), atomically credits workspace once inside a single PostgreSQL transaction, proves sequential & 3-way concurrent duplicate deliveries grant 0 extra credits via unique `externalEventId`, handles unpaid/expired/failed/out-of-order events safely, and verified atomic audit credit deduction/refund concurrency in `billing.webhook.test.ts` and `audit.integration.test.ts`.)*

---

### Pillar 5 — Validation & Centralized Error Handling (10 pts)

#### `REQ-19`: Universal Zod Validation Middleware & Shared Inferred DTOs
- **Exact Functionality Required:** Validate `body`, `query`, and `params` on every API route using `validate({ body?, query?, params? })` middleware. Export inferred TypeScript types (`z.infer<typeof ...>`) consumed directly by controllers and services.
- **Relevant Backend Components:** `src/middlewares/validate.middleware.ts`, `src/schemas/{auth,lead,audit,billing}.schema.ts`.
- **Relevant Frontend Components:** Form validation matching API constraints (UUIDs, valid emails, normalized domains, password strength).
- **Database Requirements:** Prevents malformed UUIDs or out-of-range ints from reaching Prisma.
- **External Integrations:** Zod also validates external Google PageSpeed Insights payloads safely.
- **Security Implications:** Strict `.strict()` / stripped unknown properties prevent mass-assignment attacks (e.g. injecting `role: 'ADMIN'` or `workspaceId` in `PATCH`/`POST` bodies).
- **Required Tests:** Unit tests for `validate.middleware.ts` and schema edge cases; Supertest tests sending invalid UUIDs, negative limits, extra unknown fields, invalid emails -> `422`.
- **Demonstration:** Send malformed request in Swagger UI to inspect standardized `422` field-level validation details.
- **Status:** `VERIFIED` *(Phase 6 verified: `validate.middleware.ts` + `.strict()` Zod schemas with shared `z.infer` DTOs across all backend modules — `auth`, `user`, `lead`, `audit`, `email`, and `billing` — verified in unit and Supertest suites.)*

#### `REQ-20`: Centralized Error Handling Middleware
- **Exact Functionality Required:** Catch `ApiError`, `ZodError`, JWT errors (`JsonWebTokenError`, `TokenExpiredError`), Prisma errors (`P2002`, `P2025`, `P2003`), `SyntaxError` (bad JSON), and unknown errors in one terminal `error.middleware.ts`, returning `{ success: false, error: { code, message, details }, requestId }`. All async route handlers wrapped with `asyncHandler.ts`.
- **Relevant Backend Components:** `src/middlewares/error.middleware.ts`, `src/utils/ApiError.ts`, `src/utils/asyncHandler.ts`.
- **Relevant Frontend Components:** `api/errors.ts` parsing `{ error: { code, message, details }, requestId }` into user-friendly UI alerts/toasts.
- **Database Requirements:** Prisma error codes `P2002` (unique violation -> `409`), `P2025` (not found -> `404`), `P2003` (FK constraint -> `400`).
- **External Integrations:** Upstream PageSpeed/SMTP/Stripe failures mapped cleanly to `502 Bad Gateway`.
- **Security Implications:** Never leaks stack traces, SQL queries, or internal env values in `production` error responses.
- **Required Tests:** Unit tests feeding each error class (`ApiError`, `ZodError`, `TokenExpiredError`, Prisma `P2002`/`P2025`, generic `Error`) through `error.middleware.ts` verifying exact status code, payload structure, and `requestId`.
- **Demonstration:** Trigger 400, 401, 403, 404, 409, 422, 429, 502 responses and confirm identical envelope format.
- **Status:** `VERIFIED` *(Phase 1 verified: `error.middleware.ts`, `ApiError.ts`, `asyncHandler.ts` handle `ApiError`, `ZodError`, JWT errors, Prisma `P2002`/`P2025`/`P2003`, bad JSON, payload too large, and unknown 500s; 6/6 tests passing in `error.middleware.test.ts`.)*

#### `REQ-21`: Accurate HTTP Status Codes Across All Endpoints
- **Exact Functionality Required:** Consistent semantic HTTP status usage: `200` (OK), `201` (Created), `204` (No Content on DELETE), `400` (Bad Request / bad JSON / bad Stripe sig / unaudited email), `401` (Unauthorized / expired or reused token), `403` (Forbidden RBAC / unassigned agent / insufficient credits), `404` (Not Found / cross-workspace), `409` (Conflict duplicate email/domain), `422` (Zod validation failure), `429` (Rate limit exceeded), `502` (Upstream PageSpeed / SMTP / Stripe failure).
- **Relevant Backend Components:** Controllers, services, middlewares (`error.middleware.ts`, `rateLimit.middleware.ts`).
- **Relevant Frontend Components:** Axios interceptor handles `401` refresh; UI shows contextual states for `403`, `404`, `422`, `429`, `502`.
- **Database Requirements:** None.
- **External Integrations:** `502` mapped on upstream network/API failure.
- **Security Implications:** Consistent `404` on cross-workspace lookup prevents tenant enumeration.
- **Required Tests:** Integration suite explicitly asserts exact HTTP status codes across all error and success paths.
- **Demonstration:** Verified in Swagger documentation and automated Supertest test output.
- **Status:** `VERIFIED` *(Phase 6 verified across all backend routes and test suites: `200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `413`, `422`, `429`, `500`, and `502` all verified with standardized JSON envelope + `requestId`.)*

---

### Pillar 6 — Security Hardening & Redis Caching (10 pts)

#### `REQ-22`: Helmet Security Headers & 100kb JSON Payload Limit
- **Exact Functionality Required:** Apply `helmet()` globally (with CSP adjusted solely for `/api/docs` Swagger assets if needed) and enforce `express.json({ limit: '100kb' })` & `express.urlencoded({ extended: true, limit: '100kb' })`.
- **Relevant Backend Components:** `src/app.ts`.
- **Relevant Frontend Components:** None.
- **Database Requirements:** None.
- **External Integrations:** None.
- **Security Implications:** Mitigates clickjacking, MIME sniffing, XSS vectors, and large-body memory DoS attacks.
- **Required Tests:** Supertest test checking `x-content-type-options: nosniff`, `x-frame-options` / CSP headers, and rejection of >100kb JSON body.
- **Demonstration:** Inspect response headers via `curl -I` / Supertest.
- **Status:** `VERIFIED` *(Phase 1 verified: `helmet()` and `express.json({ limit: '100kb' })` wired in `app.ts`; verified in `app.foundation.test.ts` including `x-content-type-options: nosniff` and `413 PAYLOAD_TOO_LARGE`.)*

#### `REQ-23`: Redis-Backed Route-Specific Rate Limiting
- **Exact Functionality Required:** Strict rate limiters returning `429 Too Many Requests` (in standardized error JSON + `Retry-After` header):
  - Auth routes (`/api/v1/auth/*`): brute-force protection (e.g., 10 requests / 15 min per IP; configurable via env for tests).
  - Audit execution (`/api/v1/leads/:id/run-audit` & `/bulk-audit`): quota protection (e.g., 15 requests / min per workspace/user).
  - General API limiter on `/api/v1/*`.
  - Backed by Redis (`rate-limit-redis` + `express-rate-limit` or custom atomic Redis sliding-window/INCR+EXPIRE middleware).
- **Relevant Backend Components:** `src/middlewares/rateLimit.middleware.ts`, `src/config/redis.ts`.
- **Relevant Frontend Components:** UI toast displaying "Too many requests — please retry shortly" on `429`.
- **Database Requirements:** None (stored in Redis with TTL).
- **External Integrations:** Redis (`ioredis`).
- **Security Implications:** Prevents credential stuffing on login and API bill exhaustion on PageSpeed/audit routes.
- **Required Tests:** Unit/integration test exceeding auth limiter threshold and verifying `429` JSON response envelope.
- **Demonstration:** Burst requests against `/api/v1/auth/login` showing `429 Too Many Requests`.
- **Status:** `VERIFIED` *(Phase 5 live-Redis verified against real Memurai on `127.0.0.1:6379`: `/api/v1/auth/*` and `/api/v1/leads/:id/run-audit` + `/bulk-audit` limiters verified returning `429 RATE_LIMIT_EXCEEDED` + `Retry-After` with `X-RateLimit-Store: redis` and verified TTL counter key in Memurai, plus documented `memory-fallback` when Redis is unreachable in `redis.live.integration.test.ts`.)*

#### `REQ-24`: Input Sanitization (XSS) & SSRF + DNS Rebinding Prevention
- **Exact Functionality Required:**
  - Sanitize user-supplied string fields (`companyName`, `name`, notes) stripping HTML/script tags and dangerous control chars.
  - Strict domain validation & SSRF blocker in audit engine:
    1. Reject raw IP literals or non-http(s)/hostname inputs, reject `localhost`, `*.localhost`, `*.local`, `*.internal`.
    2. Resolve all DNS A and AAAA records (`dns.promises.lookup(hostname, { all: true })`).
    3. Reject if **any** resolved IP falls in loopback (`127.0.0.0/8`, `::1`), private RFC1918 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local/cloud metadata (`169.254.0.0/16`, `fe80::/10`), CGNAT (`100.64.0.0/10`), unspecified (`0.0.0.0/8`, `::`), unique local IPv6 (`fc00::/7`), multicast, or IPv4-mapped IPv6 (`::ffff:127.0.0.1`, `::ffff:169.254.169.254`).
    4. Pin the outbound TLS/HTTP socket connection directly to the validated resolved IP (passing original hostname as TLS `servername` and HTTP `Host` header) and disable automatic HTTP redirects (or re-validate redirect target via the exact same SSRF check) to mitigate **DNS rebinding**.
- **Relevant Backend Components:** `src/utils/sanitize.ts`, `src/utils/ssrf.ts`, `src/services/auditEngine.service.ts`, `src/schemas/lead.schema.ts`.
- **Relevant Frontend Components:** React auto-escaping + clean domain input validation.
- **Database Requirements:** Normalized lowercase hostname stored in `Lead.domain`.
- **External Integrations:** Node `dns.promises.lookup` + `ipaddr.js` (or strict binary CIDR parser).
- **Security Implications:** Blocks AWS/GCP/Azure metadata SSRF (`169.254.169.254`), internal Redis/Postgres probing (`127.0.0.1:5432`, `127.0.0.1:6379`), and DNS rebinding TOCTOU bypasses.
- **Required Tests:** Comprehensive unit tests covering `localhost`, `127.0.0.1`, `0.0.0.0`, `10.0.0.1`, `172.16.5.4`, `192.168.1.1`, `169.254.169.254`, `::1`, `::ffff:127.0.0.1`, `fc00::1`, DNS resolver returning private IP for public-looking hostname -> all blocked with `400`/`422`; XSS payload `<script>alert(1)</script>` sanitized.
- **Demonstration:** Attempt to create/audit `127.0.0.1` or `169.254.169.254` or `localhost` -> rejected immediately.
- **Status:** `VERIFIED` *(Phase 5 verified: `sanitize.ts` XSS/HTML/header sanitization + `ssrf.ts` public-unicast IPv4/IPv6/IPv4-mapped validator + DNS multi-record validation + IP-pinned TLS/HTTP connections + per-hop redirect SSRF revalidation verified in `sanitize.test.ts`, `ssrf.test.ts`, and `audit.integration.test.ts`.)*

#### `REQ-25`: 24-Hour Redis Audit Caching with Role-Gated `forceRefresh`
- **Exact Functionality Required:** Cache domain audit payloads in Redis under exact key `audit:domain:{hostname}` with TTL `86400` seconds (24 hours). Repeat audits return cached payload in `<15ms` without hitting PageSpeed or target SSL/HTTP endpoints, returning `fromCache: true`. Support `?forceRefresh=true` query param exclusively for `ADMIN` and `MANAGER` (returns `403` for `AGENT`) to bypass and overwrite cache.
- **Relevant Backend Components:** `src/config/redis.ts`, `src/services/auditEngine.service.ts`, `src/controllers/audit.controller.ts`.
- **Relevant Frontend Components:** Audit Inspector Modal displaying green/blue **Live Audit** vs **Redis Cached (<15ms)** badge + "Force Refresh" toggle visible only to `ADMIN`/`MANAGER`.
- **Database Requirements:** Each audit execution still logs an `AuditReport` row with `fromCache: true | false`.
- **External Integrations:** Redis (`ioredis`).
- **Security Implications:** Graceful handling of corrupted cache JSON (schema validate on read; delete & recompute on corruption); `AGENT` cannot abuse `forceRefresh=true` to burn external PageSpeed quota.
- **Required Tests:** Unit tests verifying Redis key format `audit:domain:{hostname}`, `EX 86400` TTL, cache hit skips external callers, `forceRefresh=true` bypasses cache and overwrites key, and integration test verifying `AGENT` + `?forceRefresh=true` -> `403`.
- **Demonstration:** Run audit twice on same domain; second call completes in `<15ms` with "Redis Cached" badge; toggle "Force Refresh" as `MANAGER` to trigger fresh live audit.
- **Status:** `VERIFIED` *(Phase 5 live-Redis verified against real Memurai on `127.0.0.1:6379` in `redis.live.integration.test.ts`: exact key `audit:domain:{hostname}`, live `PTTL = 86,399,975 ms` (86,400s), raw Redis `GET = 0.342 ms`, warm endpoint hit `durationMs = 11 ms` with `0` credits & skipped probes, controlled `PEXPIRE` expiry recompute, corrupt JSON eviction, unreachable-Redis non-hit honesty, and `AGENT` `403` vs `MANAGER` `200` on `?forceRefresh=true`.)*

---

### Pillar 7 — Logging, Automated Tests & Documentation (15 pts)

#### `REQ-26`: Structured Logging with `requestId` Correlation & Secret Redaction
- **Exact Functionality Required:** Pino JSON logger (`pino` + `pino-http`) attaching unique UUID `requestId` to every incoming request (respecting valid inbound `X-Request-Id` or generating UUID, returning `X-Request-Id` response header), and automatically redacting passwords, tokens, authorization headers, and cookies (`req.headers.authorization`, `req.headers.cookie`, `res.headers['set-cookie']`, `*.password`, `*.passwordHash`, `*.accessToken`, `*.refreshToken`, `*.token`).
- **Relevant Backend Components:** `src/utils/logger.ts`, `src/middlewares/requestId.middleware.ts`, `src/app.ts`.
- **Relevant Frontend Components:** Captures `requestId` from error responses for debugging display.
- **Database Requirements:** None.
- **External Integrations:** None.
- **Security Implications:** Guarantees secrets/PII credentials never leak into stdout/log aggregators.
- **Required Tests:** Unit test writing a log entry containing `password`, `authorization`, `cookie`, and `refreshToken` into an in-memory Pino stream and asserting all sensitive values are replaced with `[REDACTED]`.
- **Demonstration:** Show structured JSON logs from live requests with `requestId` and `[REDACTED]` auth/cookie headers.
- **Status:** `VERIFIED` *(Phase 1 verified: `logger.ts` + `requestId.middleware.ts` wired in `app.ts`; verified in `logger.redaction.test.ts` and `requestId.middleware.test.ts`.)*

#### `REQ-27`: Automated Unit & Supertest Integration Test Suites
- **Exact Functionality Required:** Vitest unit tests + Supertest API integration suites runnable via `npm test`:
  - **Unit Tests:** Password/JWT helpers, RBAC middleware, Zod validation/env loader, SSRF & DNS rebinding checks, lead scoring formula, Redis caching service, centralized error middleware, Pino log redaction, atomic credit deduction.
  - **Integration Tests (Supertest):** Signup/Login/Refresh rotation + token reuse detection + Logout; `403` RBAC enforcement & cross-workspace isolation; paginated/filtered/sorted `/api/v1/leads` CRUD; mocked external audit engine (live vs Redis cached + 502 refund); email delivery flow; Stripe Checkout & signature-verified idempotent webhook.
- **Relevant Backend Components:** `backend/tests/unit/*.test.ts`, `backend/tests/integration/*.test.ts`, `backend/vitest.config.ts`.
- **Relevant Frontend Components:** Frontend typecheck + build verification (`tsc --noEmit && vite build`) + optional Vitest unit tests for Axios refresh-queue concurrency & role guard.
- **Database Requirements:** Isolated test database / clean transaction/table reset between integration suites.
- **External Integrations:** PageSpeed, SMTP, and Stripe Checkout mocked cleanly at boundaries; Stripe webhook signatures generated genuinely via Stripe SDK test helper.
- **Security Implications:** Verifies every security invariant (RBAC, isolation, SSRF, webhook HMAC, token reuse revocation, redaction) automatically on every change.
- **Required Tests:** `npm test` executes full suite with 100% pass rate and zero skipped tests.
- **Demonstration:** Run `npm test` and inspect complete Vitest output.
- **Status:** `VERIFIED` *(Phase 9 verified: 32 test files / 129 tests passing via root `npm test` — 29 backend suites / 116 tests including live `pino-http` HTTP logger redaction regression test + 3 frontend Vitest suites / 13 tests covering Axios single-flight 401 concurrency, auth/RBAC route guards, Leads/Audit/Outreach UI, and loading/error states.)*

#### `REQ-28`: Live Swagger / OpenAPI 3.0 Documentation (`/api/docs`)
- **Exact Functionality Required:** Interactive Swagger UI served at `/api/docs` (plus raw OpenAPI JSON at `/api/docs.json` and exported Postman collection optional bonus) with OpenAPI 3.0 specification, `bearerAuth` JWT security scheme, and complete documentation of all `/api/v1/*` endpoints, query parameters, request schemas, and standardized success/error responses.
- **Relevant Backend Components:** `src/config/swagger.ts`, OpenAPI spec definitions, mounted in `src/app.ts`.
- **Relevant Frontend Components:** Optional quick link to API Docs in footer/header for developers.
- **Database Requirements:** None.
- **External Integrations:** `swagger-ui-express` (and `swagger-jsdoc` or typed OpenAPI 3.0 document builder).
- **Security Implications:** Helmet CSP configured cleanly for `/api/docs` only so global API security headers remain strict; no hardcoded production secrets in examples.
- **Required Tests:** Supertest test asserting `GET /api/docs.json` returns `200` valid OpenAPI `3.0.x` JSON containing all core paths and `bearerAuth` scheme, and `GET /api/docs/` returns `200` HTML.
- **Demonstration:** Open `http://localhost:4000/api/docs`, click **Authorize**, paste JWT Bearer token, and execute `GET /api/v1/leads`.
- **Status:** `VERIFIED` *(Phase 7 verified: complete OpenAPI `3.0.3` spec in `backend/src/config/swagger.ts` documenting all 24 operations across 18 paths, JWT Bearer auth, `lp_refresh_token` HttpOnly cookie, raw-body `stripe-signature` webhook, and `x-roles` RBAC; served via Swagger UI at `/api/docs` (route-scoped CSP) and JSON at `/api/docs.json`, plus secret-free Postman v2.1 collection at `backend/postman/leadpulse.postman_collection.json`; verified by 6 tests in `backend/tests/integration/docs.security.test.ts` including dynamic OpenAPI-vs-runtime `401`/`403` RBAC checks, CORS, Helmet, `413` payload cap, raw-body Stripe webhook rejection, and zero secret leakage.)*

---

### Frontend TypeScript Portal & Deliverables Checklist

#### `REQ-29`: Axios Silent Refresh Interceptor with Concurrency Queue
- **Exact Functionality Required:** Strict TypeScript Axios client (`withCredentials: true`) injecting in-memory `Authorization: Bearer` header. On `401 Unauthorized`, queues concurrent failing requests behind a single `POST /api/v1/auth/refresh` flight, updates token once, and replays all queued requests seamlessly. If refresh fails (expired/revoked), clears session and redirects to `/login` without infinite retry loops.
- **Relevant Backend Components:** `POST /api/v1/auth/refresh`.
- **Relevant Frontend Components:** `frontend/src/api/client.ts`, `frontend/src/context/AuthContext.tsx`.
- **Database Requirements:** `RefreshToken` table rotation.
- **External Integrations:** None.
- **Security Implications:** Prevents concurrent-request refresh storms that would falsely trigger refresh token reuse detection! Access token kept in memory (not `localStorage`).
- **Required Tests:** Frontend Vitest unit test firing 3 simultaneous requests that receive `401`, asserting `/auth/refresh` is invoked **exactly once** and all 3 original requests succeed on retry.
- **Demonstration:** Let access token expire or simulate 401 in DevTools Network tab; observe single silent refresh + seamless UI continuation.
- **Status:** `VERIFIED` *(Phase 8 verified: `frontend/src/api/client.ts` + `AuthContext.tsx` store access tokens strictly in memory (zero `localStorage`/`sessionStorage`), send backend HttpOnly refresh cookies via `withCredentials: true`, coalesce concurrent 401 responses behind strictly 1 `POST /api/v1/auth/refresh` flight, handle failed refresh/token reuse expiration without infinite retry loops, and verified by 5/5 tests in `frontend/src/tests/refreshInterceptor.test.ts`.)*

#### `REQ-30`: Role-Based Route Guards & Responsive Dashboard Shell
- **Exact Functionality Required:** Protected route wrapper redirecting unauthenticated users to `/login`; `RoleGuard` protecting role-restricted pages (e.g., Billing for `ADMIN`/`MANAGER`, Webhook Logs & Quota Override for `ADMIN`); responsive Tailwind CSS navigation layout working cleanly on mobile and desktop viewports with workspace name, user role badge, and live credit counter.
- **Relevant Backend Components:** `GET /api/v1/auth/me`, `GET /api/v1/billing/summary`.
- **Relevant Frontend Components:** `ProtectedRoute.tsx`, `RoleGuard.tsx`, `AppLayout.tsx`, `Sidebar.tsx`, `Header.tsx`.
- **Database Requirements:** None.
- **External Integrations:** None.
- **Security Implications:** Mirrors backend RBAC cleanly in UX while relying on backend for authoritative enforcement.
- **Required Tests:** `tsc --noEmit`, `vite build`, manual/automated responsive viewport verification across mobile (`375px`) and desktop (`1440px`).
- **Demonstration:** Switch roles (`AGENT`, `MANAGER`, `ADMIN`) and resize browser viewport.
- **Status:** `VERIFIED` *(Phase 8 verified: `ProtectedRoute.tsx`, `RoleGuard.tsx`, `Can`, responsive `AppLayout.tsx` with mobile drawer + live workspace credit pill + role badge, `DashboardPage.tsx` with live PostgreSQL lead statistics, `TeamPage.tsx`, and `UnauthorizedPage.tsx`; verified in `frontend/src/tests/auth.guards.test.tsx`.)*

#### `REQ-31`: Paginated/Filterable Leads Portal, Audit Inspector Modal & Email Trigger
- **Exact Functionality Required:**
  - Leads table powered by TanStack Query with debounced search, status filter, minScore filter, column sort toggles, and pagination controls.
  - Create / Edit Lead modal (`ADMIN`, `MANAGER`) with agent assignment dropdown; Delete button (`ADMIN` only); Bulk Audit selection bar (`ADMIN`, `MANAGER`).
  - One-click **"Run API Audit"** button opening **Audit Inspector Modal** displaying SSL status, HTTP status, response time, Performance & SEO score rings/bars, Opportunity Score, **Live vs. Redis-Cached badge**, Force Refresh toggle (`ADMIN`/`MANAGER`), and expandable raw JSON payload.
  - One-click **"Send Outreach Email"** button updating lead status to `CONTACTED` with toast feedback.
- **Relevant Backend Components:** `/api/v1/leads*`, `/run-audit`, `/bulk-audit`, `/send-email`, `/api/v1/users`.
- **Relevant Frontend Components:** `LeadsPage.tsx`, `LeadsTable.tsx`, `LeadFormModal.tsx`, `AuditInspectorModal.tsx`, `BulkAuditBar.tsx`.
- **Database Requirements:** Reads/writes `Lead` and `AuditReport`.
- **External Integrations:** Triggers backend SSL/PageSpeed/Redis/SMTP workflows.
- **Security Implications:** Proper React escaping, role-gated buttons, clean handling of `403`, `422`, `429`, `502` backend responses.
- **Required Tests:** End-to-end integration walkthrough + TypeScript strict compile.
- **Demonstration:** Full UI walkthrough: create lead -> run live audit -> run cached audit -> send email -> verify status updates.
- **Status:** `VERIFIED` *(Phase 8 verified: `LeadsPage.tsx` with debounced search, status/minScore/assignee filters, sorting, pagination, RBAC row actions, `LeadFormModal.tsx`, `AuditInspectorModal.tsx` with Live vs Redis-Cached badge, `ADMIN`/`MANAGER` Force Refresh toggle, SSL/HTTP/Lighthouse/CWV/raw JSONB inspection, `BulkAuditModal.tsx`, and built-in Outreach Email sender; verified in `frontend/src/tests/leads.audit.test.tsx`.)*

#### `REQ-32`: Stripe Test Checkout Upgrade Flow & Admin Billing Console
- **Exact Functionality Required:** Billing view displaying workspace credit balance, plan tier, credit pack upgrade cards launching Stripe Test Mode Checkout (`ADMIN`/`MANAGER`), checkout return banner (`?status=success` / `?status=cancelled`) refreshing credit balance, plus `ADMIN`-only Webhook Audit Log table and Manual Quota Override control.
- **Relevant Backend Components:** `/api/v1/billing/summary`, `/api/v1/billing/checkout`, `/api/v1/billing/webhooks`, `/api/v1/billing/quota`, `/api/v1/webhooks/stripe`.
- **Relevant Frontend Components:** `BillingPage.tsx`, `CreditPackCards.tsx`, `WebhookLogsTable.tsx`, `QuotaOverrideForm.tsx`.
- **Database Requirements:** `Workspace`, `WebhookEvent`, `CreditTransaction`.
- **External Integrations:** Stripe Checkout hosted page redirect.
- **Security Implications:** No Stripe secret keys in frontend bundle; role-restricted controls.
- **Required Tests:** Frontend build/typecheck + backend Supertest billing tests + live Stripe Test Mode flow verification.
- **Demonstration:** Click upgrade pack -> redirect to Stripe Checkout -> trigger/complete webhook -> observe updated workspace credits and Webhook Audit Log row.
- **Status:** `VERIFIED` *(Phase 8 verified: `BillingPage.tsx` wired to `/billing/summary`, `/billing/checkout`, `/billing/checkout/:sessionId` return verification (`?status=success&session_id=` / `?status=cancelled`), plus `ADMIN`-only Webhook Audit Logs, Credit Transactions Ledger, and Quota Override form; verified in `frontend/src/tests/auth.guards.test.tsx` and live Vite proxy check against local backend.)*

#### `REQ-33`: Local Native Windows Infrastructure (PostgreSQL 17 + Windows-Compatible Redis — No Docker)
- **Exact Functionality Required:** Run PostgreSQL and Redis natively on Windows without Docker or Docker Compose:
  - PostgreSQL: Uses the existing local Windows PostgreSQL 17 service (`postgresql-x64-17`, verified listening on `127.0.0.1:5432`) with dedicated `leadpulse` (and `leadpulse_test`) databases.
  - Redis: Runs a real Redis-protocol server on `redis://127.0.0.1:6379` using a Windows-compatible native approach (recommended: **Memurai Developer** via `winget install --id Memurai.MemuraiDeveloper -e`, or WSL2 Ubuntu `redis-server`), with zero weakening of `ioredis` 24h caching or Redis rate-limiting requirements.
  - Provide a pure-npm infrastructure verification command (`npm run check:infra`) validating live TCP connectivity to PostgreSQL and Redis without printing secrets.
- **Relevant Backend Components:** `scripts/check-infra.mjs`, root `package.json`, `backend/.env.example`, `README.md`.
- **Relevant Frontend Components:** None.
- **Database Requirements:** Local Windows PostgreSQL 17.11 (`127.0.0.1:5432`) + local Windows-compatible Redis (`127.0.0.1:6379`).
- **External Integrations:** Native Windows services (zero Docker dependency).
- **Security Implications:** `.env` remains untracked in `.gitignore`; connection check script masks/never prints credentials.
- **Required Tests:** `npm run check:infra` verifying live PostgreSQL & Redis reachability + live Redis `PING`/`SETEX`/`GET` check during backend integration verification.
- **Demonstration:** Run `npm run check:infra`, `npm run db:migrate`, `npm run db:seed`, and start backend & frontend directly via `npm` in PowerShell.
- **Status:** `VERIFIED` *(Phase 5 live-infra verified on native Windows with zero Docker: `npm run check:infra` exited `0` confirming PostgreSQL 17 on `127.0.0.1:5432` and Memurai Redis `+PONG` on `127.0.0.1:6379`; live `ioredis` health, 24h audit caching, and Redis rate limiting verified in `redis.live.integration.test.ts`.)*

#### `REQ-34`: Incremental Git History, `.env.example`, Windows PowerShell `README.md` & Verification Deliverables
- **Exact Functionality Required:** Clean Git repository initialized at root with logical, incremental phase commits; complete `.env.example` files configured for local Windows PostgreSQL 17 & local Redis; comprehensive `README.md` with step-by-step Windows PowerShell setup/startup instructions (no Docker), architecture decisions, DB indexes, Redis caching strategy, SSRF/security hardening, trade-offs, seeded credentials, API endpoints, and demo walkthrough; zero-error `npm run build` and passing `npm test`.
- **Relevant Backend Components:** Root `README.md`, `.gitignore`, `.env.example`, `backend/.env.example`, `backend/postman/leadpulse.postman_collection.json` (optional bonus alongside `/api/docs`).
- **Relevant Frontend Components:** `frontend/.env.example`.
- **Database Requirements:** Local PostgreSQL 17 database creation, migration, and seed commands documented in PowerShell syntax.
- **External Integrations:** Instructions for local Windows Redis (Memurai Developer / WSL2), Stripe Test Mode / Stripe CLI webhook forwarding, Google PageSpeed API key, and SMTP (Ethereal / Resend / Gmail App Password).
- **Security Implications:** `.gitignore` strictly excludes `.env`, `node_modules`, build outputs, and keys so no secret is ever committed.
- **Required Tests:** `git status`, `git log --oneline`, `npm run typecheck`, `npm run build`, `npm test`.
- **Demonstration:** Clean Windows PowerShell setup & run walkthrough via `npm` scripts only.
- **Status:** `VERIFIED` *(Phase 9 verified: clean 13-commit incremental Git history on `main`, `.env`/`.env.test` untracked & ignored, root `.env.example` sanitized to `CHANGE_ME`, comprehensive secret-free `README.md` with native Windows PowerShell setup/architecture/indexes/caching/limitations, timed 3-minute `DEMO_GUIDE.md`, secret-free Postman v2.1 collection, zero-error `npm run typecheck` & `npm run build`, 32/32 test files / 129/129 tests passing via `npm test`, and 31/31 live 3-role E2E Vite-proxy checks passing against local PostgreSQL 17 + Memurai Redis.)*

