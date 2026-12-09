# LeadPulse SaaS — Technical Risk Analysis & Mitigation Strategy

> **Stage:** Planning & Architecture (Pre-Implementation)  
> **Source Specification:** [ASSESSMENT.md](./ASSESSMENT.md)  
> **Related Documents:** [REQUIREMENT_MATRIX.md](./REQUIREMENT_MATRIX.md), [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md)

---

## Risk Severity Matrix

| ID | Risk Area | Severity | Likelihood | Impact on Rubric |
| --- | --- | --- | --- | --- |
| `RISK-01` | JWT Refresh Rotation, Token Reuse Detection & Cookie Flags | **Critical** | High | Pillar 2 (15 pts) + Frontend Auth |
| `RISK-02` | Atomic Credit Deduction Race Conditions & Refund Leakage | **Critical** | High | Pillar 4 (20 pts) + Billing Integrity |
| `RISK-03` | Stripe Webhook Idempotency Under Concurrent Retries | **Critical** | Medium | Pillar 4 (20 pts) |
| `RISK-04` | Stripe Raw-Body Signature Verification Broken by Body Parsers | **Critical** | High | Pillar 4 (20 pts) |
| `RISK-05` | SSRF Bypass & DNS Rebinding in Domain Audit Engine | **Critical** | High | Pillar 6 (10 pts) + Security |
| `RISK-06` | Redis Cache Correctness, Key Collisions & Outage Handling | **High** | Medium | Pillar 6 (10 pts) |
| `RISK-07` | Google PageSpeed Insights Latency, Quotas & Upstream Failures | **High** | High | Pillar 4 (20 pts) + Pillar 5 (10 pts) |
| `RISK-08` | Strict TypeScript (`strict: true`) Friction & Node 24 Native Build Failures | **High** | High | Pillar 1 (15 pts) + Deliverables |
| `RISK-09` | Frontend Concurrent 401 Token Refresh Storm (False Reuse Trigger) | **Critical** | High | Pillar 2 (15 pts) + Frontend Portal |
| `RISK-10` | Workspace Isolation Bypass (IDOR & Cross-Tenant Assignment) | **Critical** | Medium | Pillar 2 (15 pts) + Pillar 4 (20 pts) |
| `RISK-11` | Native Windows Environment Setup (Local PG17 Credentials, Redis Installation & External Keys) | **High** | Confirmed | Verification & Integration Testing |

---

## Detailed Risk Analysis & Mitigations

### `RISK-01` — JWT Refresh Rotation, Token Reuse Detection & Cookie Security
- **Failure Modes:**
  1. **Replay without detection:** Simply deleting old refresh tokens prevents distinguishing a stale/expired token from an actively stolen rotated token.
  2. **Non-atomic rotation race:** Two refresh requests arriving within milliseconds can both pass `revokedAt === null` before either updates the row, issuing two live tokens or corrupting state.
  3. **Cookie blocked in local HTTP dev:** Setting `Secure: true` unconditionally breaks refresh cookies on `http://localhost` over plain HTTP in some browsers/clients; conversely omitting `Secure` in production violates security requirements.
  4. **Missing `SameSite=Strict` or wrong path:** Exposing the refresh cookie to all endpoints increases attack surface.
- **Concrete Mitigation Strategy:**
  1. Store `tokenHash` (SHA-256 hex of the full signed refresh JWT containing `jti` + `familyId`), `familyId`, `revokedAt`, and `replacedByTokenId` in `RefreshToken`.
  2. **Atomic Compare-and-Swap Rotation:** Inside `prisma.$transaction`, execute a conditional update `updateMany({ where: { id: record.id, revokedAt: null }, data: { revokedAt: now } })`.
     - If `record.revokedAt !== null` OR `updated.count === 0`: a previously rotated token was replayed! Immediately execute `updateMany({ where: { userId: record.userId, familyId: record.familyId, revokedAt: null }, data: { revokedAt: now } })`, clear the cookie, log a security warning (`requestId`, `userId`, `familyId`), and throw `ApiError(401, 'TOKEN_REUSE_DETECTED', 'Session invalidated due to token reuse')`.
     - Otherwise, insert the new rotated `RefreshToken` row with the same `familyId`, set `replacedByTokenId`, and return fresh Access (15m) + Refresh (7d) tokens.
  3. **Cookie Attributes:** Always set `httpOnly: true`, `sameSite: 'strict'`, `path: '/api/v1/auth'`, `maxAge: 7 * 24 * 60 * 60 * 1000`, and `secure: env.NODE_ENV === 'production' || env.COOKIE_SECURE === true`. Additionally configure Vite dev proxy (`/api -> http://localhost:4000`) so browser traffic stays same-origin during local development.
  4. **Verification:** Supertest integration tests explicitly verify cookie flags, valid rotation, and replay-induced family revocation.

---

### `RISK-02` — Atomic Credit Deductions & Upstream Failure Refunds
- **Failure Modes:**
  1. **TOCTOU Double-Spend:** Reading `workspace.auditCredits` (`1`), checking `>= 1`, and later running `decrement: 1` allows 5 concurrent requests to all read `1` and drive credits negative (`-4`).
  2. **Lost Credits on 502 Failure:** Deducting credits before calling Google PageSpeed Insights and failing to refund when PageSpeed times out or returns 503 cheats the customer out of paid credits.
  3. **Ambiguity on Cache Hits:** Charging credits on a `<15ms` Redis cache hit is poor SaaS UX and unexpected unless explicitly designed.
- **Concrete Mitigation Strategy:**
  1. **Clear Credit Policy:** Live external audits (`cache miss` or `?forceRefresh=true`) consume **1 credit**. Redis cache hits (`fromCache: true`) consume **0 credits** (and still record `AuditReport` with `fromCache: true`).
  2. **Atomic Conditional SQL/Prisma Deduction:** Before firing external network calls, run inside a short transaction:
     ```sql
     UPDATE "Workspace"
     SET "auditCredits" = "auditCredits" - 1, "updatedAt" = NOW()
     WHERE "id" = $1 AND "auditCredits" >= 1
     RETURNING "auditCredits";
     ```
     (Implemented via `prisma.workspace.updateMany({ where: { id: workspaceId, auditCredits: { gte: 1 } }, data: { auditCredits: { decrement: 1 } } })` + `CreditTransaction` insert with `delta: -1, reason: 'AUDIT_EXECUTION'`).
     If `count === 0`, immediately throw `ApiError(403, 'INSUFFICIENT_CREDITS', 'Insufficient workspace audit credits. Please upgrade your plan.')`.
  3. **Guaranteed Compensating Refund:** Wrap the external SSL + PageSpeed execution in `try / catch`. On any failure before the audit result is committed, atomically refund `+1` credit and write `CreditTransaction` (`delta: +1, reason: 'AUDIT_REFUND'`) before rethrowing the mapped `502` / `ApiError`.
  4. **Verification:** Unit + integration concurrency test executing two parallel live audit calls with `auditCredits = 1` confirms exactly one succeeds and the second fails with `INSUFFICIENT_CREDITS`, and a mocked PageSpeed 500 failure leaves final credits unchanged (`1`).

---

### `RISK-03` — Stripe Webhook Idempotency Under Duplicate / Concurrent Delivery
- **Failure Modes:**
  1. Stripe guarantees *at-least-once* delivery and may deliver the exact same `evt_...` event twice (including simultaneously).
  2. Checking `findUnique(externalEventId)` followed by `create(...)` outside a single transaction allows a race condition where both requests see `null` and both add credits!
  3. Unhandled event types (e.g., `payment_intent.created`) accidentally throwing `500` cause Stripe to retry endlessly.
- **Concrete Mitigation Strategy:**
  1. Define `@unique` constraint on `WebhookEvent.externalEventId` in PostgreSQL (`CREATE UNIQUE INDEX`).
  2. Process `checkout.session.completed` inside a **single `prisma.$transaction`**:
     - Attempt `tx.webhookEvent.create({ data: { provider: 'stripe', externalEventId: event.id, eventType: event.type, workspaceId, amount, currency, creditsAdded, status: 'PROCESSED', payload } })`.
     - If Prisma throws `P2002` (unique constraint violation on `externalEventId`), catch it cleanly and return `200 { success: true, data: { received: true, duplicate: true } }` — zero credits added!
     - Inside the **same** transaction, validate `workspaceId` & `credits > 0` from session metadata, atomically increment `Workspace.auditCredits`, and insert `CreditTransaction` (`STRIPE_TOPUP`, `referenceId: event.id`).
  3. For non-target Stripe event types, record or ignore safely and return `200 { success: true, data: { received: true, ignored: true } }`.
  4. Validate `session.payment_status === 'paid'` before crediting so unpaid async sessions cannot grant free credits.
  5. **Verification:** Supertest test sends the exact same signed Stripe webhook payload twice (sequentially and via `Promise.all`) and verifies `auditCredits` increases exactly once.

---

### `RISK-04` — Stripe Raw-Body Signature Verification
- **Failure Modes:**
  1. Mounting `app.use(express.json())` globally before the Stripe webhook route converts `req.body` into a parsed JS object. Re-serializing with `JSON.stringify(req.body)` alters whitespace/key ordering and **always breaks** `stripe.webhooks.constructEvent()` HMAC verification!
  2. Missing `stripe-signature` header causing unhandled `TypeError` (`500`) instead of `400 Bad Request`.
- **Concrete Mitigation Strategy:**
  1. In `src/app.ts`, mount the Stripe webhook router **explicitly BEFORE** `express.json()`:
     ```ts
     app.use('/api/v1/webhooks', express.raw({ type: 'application/json', limit: '100kb' }), webhookRouter);
     app.use(express.json({ limit: '100kb' }));
     ```
  2. In `billing.controller.ts`, explicitly assert `Buffer.isBuffer(req.body)` and presence of `req.headers['stripe-signature']`; if missing or invalid, throw `ApiError(400, 'INVALID_WEBHOOK_SIGNATURE', ...)`.
  3. Catch `Stripe.errors.StripeSignatureVerificationError` and map to `400` (never `500`).
  4. **Verification:** Integration tests using `stripe.webhooks.generateTestHeaderString({ payload, secret })` verifying:
     - Valid raw payload + signature -> `200` + credits added.
     - 1-byte mutated payload -> `400`.
     - Missing signature header -> `400`.
     - Wrong webhook secret -> `400`.

---

### `RISK-05` — SSRF Protection & DNS Rebinding
- **Failure Modes:**
  1. **Naive string checks bypassed:** Blocking only `'localhost'` and `'127.0.0.1'` fails against `127.0.0.2`, `0.0.0.0`, `169.254.169.254` (cloud metadata), `10.0.0.1`, `172.16.0.1`, `192.168.1.1`, `[::1]`, `[::ffff:127.0.0.1]` (IPv4-mapped IPv6), decimal/octal IP notation (`2130706433`), or public DNS names pointing to `127.0.0.1` (e.g., `localtest.me`).
  2. **DNS Rebinding (TOCTOU):** Validating DNS once, then letting `fetch()`/`https.get()` resolve DNS a second time allows an attacker's authoritative DNS server with TTL=0 to return a public IP on check #1 and `169.254.169.254` on connection #2.
  3. **HTTP Redirect SSRF:** A public domain returning `302 Location: http://169.254.169.254/latest/meta-data/` tricks an auto-redirecting HTTP client into hitting internal hosts.
- **Concrete Mitigation Strategy:**
  1. **Strict Hostname Normalization & Allowlist:** Parse input via `new URL('https://' + sanitizedInput)`, enforce valid RFC-1123 domain syntax (reject raw IP literals, embedded credentials `user:pass@host`, non-standard ports, `localhost`, `*.localhost`, `*.local`, `*.internal`).
  2. **Mandatory Full DNS Resolution Check:** Call `dns.promises.lookup(hostname, { all: true, verbatim: true })`. Reject if 0 records or if **any** returned IPv4 or IPv6 address (after normalizing IPv4-mapped IPv6 `::ffff:a.b.c.d` via `ipaddr.js`) falls outside `'unicast'` public range (blocks loopback, private RFC1918, link-local, CGNAT `100.64.0.0/10`, unspecified, unique-local IPv6 `fc00::/7`, multicast, reserved, broadcast).
  3. **IP Pinning (DNS Rebinding Mitigation):** Pass the **already-validated resolved IP** (`address` & `family`) directly to `tls.connect({ host: resolvedIp, port: 443, servername: hostname })` and `https.request({ host: resolvedIp, port: 443, servername: hostname, headers: { Host: hostname } })` so the OS **never** performs a second DNS lookup!
  4. **No Blind Redirects:** Do not follow 3xx redirects automatically (record HTTP status cleanly, or if following max 2 redirects, re-run the full SSRF hostname + DNS + IP-pinning validator on every hop).
  5. **Verification:** Exhaustive unit test suite testing every private/reserved IPv4 & IPv6 range, IPv4-mapped IPv6, `localhost`, and mocked DNS returning `127.0.0.1` / `169.254.169.254`.

---

### `RISK-06` — Redis Cache Correctness, Performance & Fault Tolerance
- **Failure Modes:**
  1. **Cache key inconsistency:** `Example.com`, `https://example.com/`, and `example.com.` creating separate keys instead of canonical `audit:domain:example.com`.
  2. **Stale/corrupt cache payload:** Schema drift or manual Redis edits crashing the audit service on `JSON.parse`.
  3. **RBAC bypass on `forceRefresh`:** Allowing an `AGENT` to pass `?forceRefresh=true` to bypass the 24h cache and burn workspace credits/PageSpeed quota.
  4. **Redis connection crash taking down the Express server:** Unhandled `ioredis` `'error'` events crash Node.js processes.
- **Concrete Mitigation Strategy:**
  1. Canonicalize hostnames (`trim().toLowerCase()`, strip protocol/path/trailing dot) before forming exact key `audit:domain:${canonicalHostname}` with `EX 86400`.
  2. Validate cached JSON payloads via Zod (`CachedAuditPayloadSchema.safeParse(...)`). On parse/validation mismatch, log a warning, `DEL` the corrupt key, and transparently recompute a fresh audit.
  3. Explicitly check `if (forceRefresh && req.user.role === 'AGENT') throw new ApiError(403, 'FORBIDDEN', 'Only ADMIN or MANAGER can force-refresh cached audits')`.
  4. Attach structured Pino error listeners on the `ioredis` instance (`redis.on('error', ...)`), set `maxRetriesPerRequest: 2`, and ensure cache read/write errors fail open (log warning and proceed to live audit rather than crashing the API) while surfacing Redis health in `/health`.

---

### `RISK-07` — Google PageSpeed Insights API Failure Handling
- **Failure Modes:**
  1. PageSpeed API routinely takes 5–18 seconds and occasionally throws transient `429`, `500`, `502`, `503`, or socket timeouts.
  2. Target domains blocking automated crawlers can return Lighthouse responses missing `categories.performance.score` or returning `null`.
  3. Unbounded retries hang HTTP requests past client timeouts.
  4. `PAGESPEED_API_KEY` accidentally logged in Axios/fetch error messages containing the full request URL.
- **Concrete Mitigation Strategy:**
  1. Use `AbortController` with explicit per-attempt timeout (e.g., 15s) and bounded retries (max 2 retries with exponential backoff `500ms -> 1500ms` ONLY on network timeout, `429`, or `5xx`).
  2. Validate PageSpeed JSON using Zod (`nullable()` scores handled safely; if required Lighthouse scores are missing/errored, throw `ApiError(502, 'UPSTREAM_PAGESPEED_ERROR', ...)`).
  3. Strip/never log the raw query string containing `key=...` in error logs or `rawPayload` JSONB.
  4. On permanent failure, trigger the compensating credit refund (`RISK-02`) and return `502 Bad Gateway` in standard error format.
  5. For `POST /api/v1/leads/bulk-audit`, cap batch size at 10 leads and execute with bounded concurrency (e.g., 3 concurrent workers) using `Promise.allSettled`, returning structured per-lead `{ leadId, status: 'succeeded' | 'failed', report?, error? }`.

---

### `RISK-08` — Strict TypeScript Compatibility & Node 24 Environment Friction
- **Failure Modes:**
  1. `Express.Request.user` being optional (`user?: AuthUser`) forces awkward casts or `any` in protected controllers if not cleanly narrowed.
  2. `validate.middleware.ts` mutating `req.query` fails in Express 5 (where `req.query` is a getter) or loses inferred types in Express 4.
  3. Native C++ modules (`argon2`, `bcrypt`) can fail to compile on Windows with Node `v24.18.0` if prebuilt binaries aren't published for Node 24 ABI.
  4. Prisma JSON fields (`Prisma.JsonValue` vs `Prisma.InputJsonValue`) cause strict TS compile errors if cast lazily with `as any`.
- **Concrete Mitigation Strategy:**
  1. Pin **Express 4.x** (`express@^4.21.x` + `@types/express@^4.17.x`) for rock-solid compatibility with `swagger-ui-express`, `express-rate-limit`, `supertest`, and typed `req.query`/`req.params`.
  2. Provide a typed helper `requireAuthUser(req: Request): AuthenticatedUser` (throwing `ApiError(401)` if absent) and store validated payloads on typed `req.validated = { body, query, params }` or typed helper generics so zero `as any` or non-null `!` assertions are needed.
  3. Use **`bcryptjs`** (pure TypeScript/JS implementation of bcrypt with **12 salt rounds** + `@types/bcryptjs`), completely eliminating Windows Node 24 native-addon compilation risk while strictly satisfying "Argon2 (`argon2id`) or bcrypt (12+ salt rounds)".
  4. Serialize JSONB payloads cleanly via `Prisma.InputJsonValue` helper converters (no `as any`).
  5. Run `npx tsc --noEmit` in both `/backend` and `/frontend` as a hard gate at the end of every single phase.

---

### `RISK-09` — Frontend Concurrent Token Refresh Storm
- **Failure Modes:**
  1. When an access token expires and a dashboard page fires 3–4 parallel requests (`GET /auth/me`, `GET /leads`, `GET /billing/summary`, `GET /users`), all 4 return `401 Unauthorized` simultaneously.
  2. Without synchronization, Axios fires **4 concurrent `POST /api/v1/auth/refresh` requests** using the same refresh cookie.
  3. Request #1 rotates the refresh token; Requests #2, #3, #4 hit the backend with the now-revoked token, triggering **Token Reuse Detection (`RISK-01`)** and violently logging the legitimate user out!
  4. An interceptor retrying `401` on `/api/v1/auth/refresh` or `/api/v1/auth/login` itself creates an infinite loop.
- **Concrete Mitigation Strategy:**
  1. Implement a **single-flight refresh queue** in `frontend/src/api/client.ts`:
     - Maintain module-scoped `let refreshPromise: Promise<string> | null = null`.
     - Ignore `401` responses from `/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/logout`, and any request already marked `_retry = true`.
     - When a protected request receives `401`: if `!refreshPromise`, create ONE `refreshPromise = rawAxios.post('/auth/refresh').then(r => r.data.data.accessToken).finally(() => { refreshPromise = null })`.
     - All concurrent 401 requests `await refreshPromise`, attach the single new Bearer token, mark `_retry = true`, and replay cleanly.
     - If `refreshPromise` rejects, invoke the registered `onAuthFailure()` callback once to clear in-memory auth state and navigate to `/login`.
  2. Store access token strictly in memory (module/context variable), never in `localStorage` or `sessionStorage`. On app mount, run a single silent `refresh()` bootstrap to restore session from the HttpOnly cookie.
  3. **Verification:** Dedicated frontend Vitest unit test firing 4 concurrent 401 requests and asserting `/auth/refresh` is called **strictly 1 time** and all 4 callers resolve with retried responses.

---

### `RISK-10` — Workspace-Level Authorization & IDOR Prevention
- **Failure Modes:**
  1. Querying `prisma.lead.findUnique({ where: { id } })` without `workspaceId` allows a user in Workspace A to read, audit, email, or delete a lead in Workspace B by guessing/obtaining its UUID.
  2. `MANAGER` in Workspace A calling `POST /leads` or `PATCH /leads/:id` with `assignedToId` belonging to a user in Workspace B creates cross-tenant leakage.
  3. `AGENT` calling `POST /leads/:id/run-audit` or `POST /leads/:id/send-email` on a lead in their workspace that is assigned to a *different* agent.
- **Concrete Mitigation Strategy:**
  1. Every model helper in `src/models/` requires `workspaceId: string` as an explicit non-optional parameter on all tenant-scoped queries (`findByIdInWorkspace(id, workspaceId)`, `listInWorkspace(workspaceId, filters)`, `deleteInWorkspace(id, workspaceId)`).
  2. Centralized `assertLeadAccess(lead, user)` helper in `lead.service.ts` (reused by `auditEngine.service.ts` and `mail.service.ts`):
     - If `!lead` (not found in `user.workspaceId`) -> throw `ApiError(404, 'LEAD_NOT_FOUND', 'Lead not found')`.
     - If `user.role === 'AGENT' && lead.assignedToId !== user.id` -> throw `ApiError(403, 'FORBIDDEN', 'Agents can only access leads assigned to them')`.
  3. Whenever `assignedToId` is provided in `POST` or `PATCH`, verify via `userModel.findByIdInWorkspace(assignedToId, workspaceId)` before writing; reject with `400`/`404` if not in same workspace.
  4. **Verification:** Integration tests explicitly exercising cross-workspace `404` isolation and cross-agent `403` isolation across read, edit, audit, email, and delete endpoints.

---

### `RISK-11` — Native Windows Infrastructure Setup (No Docker) & External Credentials
- **Observed Environment Findings:**
  1. **Local Windows PostgreSQL 17 Verified Active:** Service `postgresql-x64-17` (`psql 17.11`) is `Running` (`Automatic`), listening on `0.0.0.0:5432` and `:::5432`, and `pg_isready -h 127.0.0.1 -p 5432` confirmed **`accepting connections`**. Note: `psql.exe` is at `C:\Program Files\PostgreSQL\17\bin\psql.exe` (not currently on `PATH`), and database credentials (`postgres` password) are stored locally by the user.
  2. **Redis Not Yet Installed on Windows:** Neither `redis-server`, `redis-cli`, nor `memurai` is installed yet, and WSL currently has no Linux distro installed (only stopped `docker-desktop`). However, `winget` is available and provides **`Memurai Developer` (`Memurai.MemuraiDeveloper` v4.1.2)** — a native Windows Redis-protocol server running on `127.0.0.1:6379`.
  3. **Live External Sandbox Keys:** Full live external runs require valid `PAGESPEED_API_KEY`, `STRIPE_SECRET_KEY` (Test Mode), `STRIPE_WEBHOOK_SECRET`, and `SMTP_*` credentials (e.g., Ethereal Email / Resend SMTP).
- **Concrete Mitigation Strategy:**
  1. **Zero Docker Dependency:** Remove Docker/Docker Compose completely from the project. Run PostgreSQL directly on the existing `postgresql-x64-17` Windows service (`postgresql://<user>:<password>@127.0.0.1:5432/leadpulse?schema=public`).
  2. **Real Native Windows Redis:** Target standard `REDIS_URL=redis://127.0.0.1:6379` using **Memurai Developer** (1-line PowerShell install via `winget install --id Memurai.MemuraiDeveloper -e`) or WSL2 Ubuntu `redis-server`, keeping `ioredis` caching and Redis rate limiting 100% genuine and unweakened.
  3. **Infra Preflight Script:** Ship `npm run check:infra` (`scripts/check-infra.mjs`) that safely probes TCP connectivity to PostgreSQL (`5432`) and Redis (`6379`) without exposing secrets and outputs exact Windows PowerShell remediation steps if either service is unreachable.
  4. **Deterministic Testing:** Unit tests mock external HTTP/SMTP/Redis boundaries cleanly, while integration tests exercise real local PostgreSQL 17 (`leadpulse_test`) and real local Redis (`127.0.0.1:6379`) with real Stripe SDK HMAC test signatures.

