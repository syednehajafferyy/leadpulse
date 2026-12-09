# Full-Stack TypeScript Intern Technical Assessment

## Project: LeadPulse SaaS — B2B Domain Audit, Billing & Automated Outreach Engine

### 1. Project Overview & Real-World Business Value
Instead of a throwaway CRUD toy app, candidates build LeadPulse SaaS — an end-to-end, production-structured TypeScript full-stack application with a live API execution engine that an IT agency or B2B SaaS team can actually use.

**How the System Works:**
1. **Multi-Role Workspace (ADMIN, MANAGER, AGENT):** Users register and authenticate using JWT Access + Refresh token rotation and access role-protected dashboards.
2. **Automated Domain Audit & Outreach API Engine:** A team member enters a prospect's business domain (e.g., `acme-school.org`). The backend API engine chains an SSL/HTTP health check + Google PageSpeed Insights REST API audit, calculates a lead opportunity score, caches results in Redis, and dispatches a branded HTML audit email via SMTP / Resend / SendGrid API.
3. **Subscription Credits & Payment Webhooks:** Workspaces get free starter audit credits; upgrading launches a Stripe Test Mode Checkout flow, where signature-verified Stripe Webhooks automatically top up workspace credits.
   - **Target Role:** Full-Stack Software Engineering Intern (TypeScript Stack)
   - **Duration:** 3 to 5 Days
   - **Mandatory Language Requirement:** 100% Strict TypeScript (`strict: true`) across Backend and Frontend (`any` abuse is penalized).

---

### 2. Required Tech Stack (End-to-End TypeScript)
- **Language:** TypeScript 5.x (`"strict": true`, `"noImplicitAny": true`, `"strictNullChecks": true`)
- **Backend:** Node.js (LTS) + Express.js (typed `Request`, `Response`, `NextFunction`) or NestJS
- **Frontend:** React + Vite or Next.js (TypeScript) + Tailwind CSS + Axios / TanStack Query (with silent JWT refresh interceptor)
- **Database & ORM:** PostgreSQL + Prisma ORM (or Drizzle / TypeORM) with versioned SQL migrations and seed script
- **Validation:** Zod (runtime payload validation + inferred TypeScript DTO types via `z.infer`)
- **Caching & Rate Limiting:** Redis (via Docker Compose)
- **Logging, Testing & Docs:** Pino or Winston + Vitest/Jest & Supertest + Swagger OpenAPI 3.0 (`/api/docs`) or Postman Collection

---

### 3. Pillar 1: Project Architecture & Environment Setup
Candidates must implement a clean Layered Architecture (`routes -> middlewares -> controllers -> services -> models/repositories`) with zero SQL/ORM queries inside route files.

**Required Backend Folder Structure:**
- `prisma/` — `schema.prisma`, `migrations/`, and `seed.ts`
- `src/config/` — `env.ts` (Zod-validated `.env` loader that fails fast at boot), `cors.ts`, `redis.ts`, `swagger.ts`
- `src/controllers/` — HTTP transport layer only (`auth.controller.ts`, `lead.controller.ts`, `audit.controller.ts`, `billing.controller.ts`)
- `src/services/` — Core business logic and external API execution engine (`auth.service.ts`, `lead.service.ts`, `auditEngine.service.ts`, `billing.service.ts`, `mail.service.ts`)
- `src/models/` (or `repositories/`) — Typed data access helpers and DTO mappers
- `src/routes/` — Versioned Express routers under `/api/v1/*`
- `src/middlewares/` — `auth.middleware.ts`, `rbac.middleware.ts`, `validate.middleware.ts`, `rateLimit.middleware.ts`, `error.middleware.ts`
- `src/types/` — `express.d.ts` augmenting `Express.Request` with typed `user: { id: string; email: string; role: UserRole }`
- `src/utils/` — `ApiError.ts`, `asyncHandler.ts`, `logger.ts`
- `tests/` — Unit tests and Supertest API integration suites

**Environment & CORS Configuration:**
- **`.env` Validation:** Validate `NODE_ENV`, `PORT`, `DATABASE_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CORS_ORIGINS`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `PAGESPEED_API_KEY` on server startup. Provide a clean `.env.example`.
- **CORS Setup:** Whitelist allowed frontend origins dynamically from `CORS_ORIGINS`, set `credentials: true` for HttpOnly refresh cookies, and restrict allowed methods (`GET`, `POST`, `PATCH`, `DELETE`, `OPTIONS`) and headers.

---

### 4. Pillar 2: Authentication & Authorization (JWT + RBAC)
4. **Signup & Login:** Implement `POST /api/v1/auth/register` and `POST /api/v1/auth/login`. Hash passwords with Argon2 (`argon2id`) or bcrypt (12+ salt rounds). Never expose `passwordHash` in responses.
5. **JWT Access + Refresh Token Rotation:** Access Token with 15-minute expiry, signed payload `{ sub, email, role }`, passed via `Authorization: Bearer {token}`. Refresh Token with 7-day expiry, hashed in the `RefreshToken` table, issued via `HttpOnly`, `Secure`, `SameSite=Strict` cookie. Rotation & Revocation via `POST /api/v1/auth/refresh` and `POST /api/v1/auth/logout`.
6. **Role-Based Access Control (RBAC):** Typed middleware `authorizeRoles('ADMIN', 'MANAGER')` enforcing 3 roles:
   - `ADMIN`: full management, delete permissions, billing/webhook audit logs, quota overrides
   - `MANAGER`: create/assign/edit leads, run bulk API audits, trigger Stripe plan upgrades
   - `AGENT`: view assigned leads, execute single-domain API audits, and send outreach audit emails

---

### 5. Pillar 3: Database & Schema Design
Design relational PostgreSQL tables with strict foreign keys, enums, indexes, migrations, and seeding:
- **User:** `id` (UUID), `name`, `email` (unique), `passwordHash`, `role` (`ADMIN | MANAGER | AGENT`), `isActive`, `createdAt`, `updatedAt`.
- **RefreshToken:** `id` (UUID), `tokenHash`, `userId` (FK -> User, `onDelete: Cascade`), `expiresAt`, `revokedAt`.
- **Lead:** `id` (UUID), `companyName`, `domain`, `contactEmail`, `status` (`NEW | AUDITED | CONTACTED | CONVERTED`), `score` (Int), `assignedToId` (FK -> User), `createdById` (FK -> User), `createdAt`, `updatedAt`.
- **AuditReport:** `id` (UUID), `leadId` (FK -> Lead, `onDelete: Cascade`), `performanceScore`, `seoScore`, `sslValid`, `responseTimeMs`, `rawPayload` (JSONB), `executedAt`.
- **WebhookEvent / Transaction:** `id` (UUID), `provider`, `externalEventId` (unique for idempotency), `amount`, `currency`, `status`, `payload` (JSONB), `processedAt`.
- **Indexes Required:** `Lead(status, createdAt)`, `Lead(domain)`, `Lead(assignedToId)`, `RefreshToken(userId, expiresAt)`, and `WebhookEvent(externalEventId)`.
- **Migrations & Seed:** `npm run db:migrate` applies migrations cleanly; `npm run db:seed` creates test credentials for `ADMIN`, `MANAGER`, `AGENT` plus 15 realistic B2B leads.

---

### 6. Pillar 4: Core API Endpoints & Third-Party Integrations
7. **CRUD with Pagination, Filtering & Sorting:** `GET /api/v1/leads` with query params `page`, `limit`, `status`, `minScore`, `search`, `sortBy`, `sortOrder` returning `{ success: true, data: [...], meta: { total, page, limit, totalPages } }`. Full `POST`, `GET /:id`, `PATCH /:id`, and `DELETE /:id` (`ADMIN` only) routes.
8. **External API Execution Engine (`POST /api/v1/leads/:id/run-audit`):** Probes target domain SSL/HTTP status + calls Google PageSpeed Insights API (with timeout and retry handling), computes an overall lead opportunity score, saves `AuditReport`, and updates lead status to `AUDITED`.
9. **Email / Notification API (`POST /api/v1/leads/:id/send-email`):** Dispatches a formatted HTML audit report email via SMTP (Nodemailer) or Resend / SendGrid API and updates lead status to `CONTACTED`.
10. **Payment Gateway & Webhook (`POST /api/v1/billing/checkout` & `POST /api/v1/webhooks/stripe`):** Initiates a Stripe Test Mode Checkout session to purchase audit credits. Verifies `stripe-signature` on raw webhook body and uses `externalEventId` to guarantee idempotent credit fulfillment.

---

### 7. Pillar 5: Validation & Centralized Error Handling
- **Zod Validation Middleware:** Validate `body`, `query`, and `params` on every route and share inferred TypeScript types across controllers and services.
- **Centralized Error Middleware:** Catch `ApiError`, `ZodError`, JWT errors, and Prisma constraint errors (`P2002`, `P2025`), returning a standardized JSON payload (`{ success: false, error: { code, message, details }, requestId }`).
- **Accurate HTTP Status Codes:** Properly use `200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `422`, `429`, and `502` (upstream third-party API failure).

---

### 8. Pillar 6: Security & Performance
- **Helmet & Payload Limits:** Apply `helmet()` security headers and cap JSON request payloads (`100kb`).
- **Rate Limiting:** Strict limiter on `/api/v1/auth/*` (brute-force protection) and `/run-audit` (API quota protection), returning `429 Too Many Requests`.
- **Input Sanitization & SSRF Prevention:** Sanitize string fields against XSS and block `localhost`, `127.0.0.1`, and private CIDR IP ranges in the domain audit runner.
- **Redis Caching:** Cache domain audit payloads under `audit:domain:{hostname}` for 24 hours so repeat audits return in under 15ms without hitting external APIs (with `?forceRefresh=true` override for `ADMIN`/`MANAGER`).

---

### 9. Pillar 7: Logging, Testing & Documentation
- **Structured Logging:** Pino or Winston request/error logging with correlation `requestId` and automatic redaction of passwords, tokens, and cookies.
- **Unit & Integration Tests:** Vitest or Jest unit tests (auth helpers, RBAC, audit scoring/cache service) + Supertest integration tests (Signup/Login/Refresh flow, `403` RBAC enforcement, paginated `/leads`, and mocked webhook verification).
- **API Documentation:** Live Swagger / OpenAPI 3.0 UI served at `/api/docs` with JWT Bearer authentication support (plus optional Postman collection export).

---

### 10. Frontend TypeScript Portal Requirements
- **Typed React / Next.js Client:** Strict TypeScript interfaces matching backend DTOs, Axios client with automatic `401 -> /auth/refresh` retry queue, role-based route guards, paginated/filterable Leads table, one-click "Run API Audit" inspector modal (showing live vs. Redis-cached badge), email trigger button, and Stripe Test Checkout upgrade flow.

---

### 11. 100-Point Evaluation Rubric

| Category | Weight | What "Strong Hire" Looks Like |
| --- | --- | --- |
| 1. Strict TypeScript & Layered Architecture | 15 pts | `tsc --noEmit` passes cleanly with `strict: true`; zero `any` shortcuts; clean controller/service/model split + Zod `.env` validation + strict CORS. |
| 2. Authentication, Refresh Rotation & RBAC | 15 pts | Argon2/bcrypt hashing; secure HttpOnly refresh rotation & revocation; `ADMIN`/`MANAGER`/`AGENT` guards tested and enforced. |
| 3. Database Schema, Indexes & Migrations | 15 pts | Well-normalized Postgres schema, explicit composite indexes, clean migrations, and working 1-command seed script. |
| 4. CRUD, Pagination & 3rd-Party API Engine | 20 pts | Paginated/filtered `/leads`, resilient PageSpeed + SSL audit engine, working SMTP/Resend email trigger, and signature-verified Stripe webhook. |
| 5. Zod Validation & Error Middleware | 10 pts | All inputs validated via Zod; centralized error handler maps ORM/Zod/Auth failures to exact HTTP status codes. |
| 6. Security Hardening & Redis Caching | 10 pts | Helmet, route-specific rate limiters, SSRF domain blocking, and working 24h Redis cache layer. |
| 7. Logging, Automated Tests & Swagger Docs | 15 pts | Redacted structured logs, passing unit + Supertest suites, and interactive `/api/docs` Swagger specification. |

---

### 12. Candidate Deliverables Checklist
11. GitHub Repository (`/backend` and `/frontend` in strict TypeScript) with clean incremental Git commits.
12. `docker-compose.yml` launching PostgreSQL + Redis locally in one command (`docker compose up -d`).
13. Complete `.env.example` and step-by-step `README.md` explaining architecture decisions, DB indexes, caching strategy, and trade-offs.
14. Passing Test Suite (`npm test`) and zero-error TypeScript build (`npm run build`).
15. Interactive Swagger UI (`/api/docs`) or Postman Collection + a 3-minute screen recording walking through RBAC, running a live vs. cached API audit, sending an email, and processing a Stripe test webhook.

