# Edgelio — Project Update Log

Running record of what has been done, decisions made, and what is next. Newest phase last. Update this file at the end of each phase.

**Last updated:** 2026-12-17

---

## Status at a glance

| Phase | Scope | Status |
|---|---|---|
| 0 | Documentation (proposal, architecture, ERD, API) | Done |
| 1 | Project structure and development foundation | Done |
| 2 | Database implementation | Done |
| 3 | Authentication | Done |
| 4 | Trade management (CRUD) | Done |
| 5 | Images, analytics, dashboard, calendar | Done |
| 6 | Multi-account management | Done |
| 7 | 3-stage trade comment sections (Before, During, After) | Done |
| 8 | No Trade Day & Global Trading Consistency Streak | Done |

---

## Phase 1 — Project structure (2026-12-15)

**Done**
- Read all four docs in `/docs`; reported conflicts and gaps (see "Open questions").
- Created monorepo with independent `frontend/` and `backend/` packages, root scripts, `.gitignore`, `.env.example`, `README.md`.
- **Backend:** Express + TypeScript, `/api/v1` router with `GET /health`, zod-validated env config, error handler, modular folders (`auth`, `users`, `trades`, `analytics`, `images`, `reports`), Prisma.
- **Frontend:** React 19 + Vite + Tailwind 4, feature-based folders, API client (`lib/api-client.ts`), dev proxy `/api` to backend, health-check display in `App.tsx`.
- Backend dependencies installed. Backend `typecheck` and `build` pass.

**Not done**
- Frontend dependencies installed (`@types/node` added, `vite.config.ts` ESM path fixed); `tsc --noEmit` and `vite build` pass.
- Git repository initialized (`main`) with initial commit.
- GitHub Actions CI added in `.github/workflows/ci.yml` (backend typecheck/build/tests with Postgres service + frontend typecheck/build).

---

## Phase 2 — Database (2026-12-15)

**Environment:** PostgreSQL 19.0 (local service), Prisma 6.19.3. Databases `edgelio_dev` and `edgelio_test`, owned by a limited role `edgelio`. Credentials live only in the git-ignored `backend/.env`.

**ERD review findings and decisions**

| Topic | Decision |
|---|---|
| Trading accounts | **Added** `trading_accounts` (name, broker, currency) — needed for per-account currency and multi-account seed data |
| Trade-to-account integrity | Composite FK `(account_id, user_id)` so a trade's account must belong to the same user |
| Strategies | Kept as **free text** (no `strategies` table) |
| Auth tables | **Deferred**; no sessions or tokens tables yet |
| Profile | Added `users.display_name` and `users.timezone` (default `UTC`) |
| Closed trades | `WIN`/`LOSS`/`BREAKEVEN` require `exit_price`, `exit_time`, `pnl` (CHECK) |
| Email | Must be stored lowercase (CHECK), making the unique index case-insensitive. The app must normalize |
| Money | `NUMERIC(20,8)`, never float |

`docs/database-erd.md` was updated to match.

**Delivered**
- Schema: `backend/prisma/schema.prisma` (users, trading_accounts, trades, trade_images).
- Migration: `backend/prisma/migrations/20261215000000_init/migration.sql` (Prisma-generated tables plus hand-written CHECK constraints).
- Rollback: `backend/prisma/rollbacks/20261215000000_init.down.sql`, run via `npm run db:rollback` (only on `*_dev` / `*_test` databases).
- Seed: `backend/prisma/seed.ts`. 2 users, 3 accounts (USD and EUR), 14 trades (BUY/SELL, win/loss/breakeven/open, 4 strategies), 3 image records. Idempotent.
- Connection: `backend/src/config/prisma.ts`.
- Tests: `backend/tests/database.test.ts`.

**Verification:** 32 of 32 tests pass (connectivity, schema types and indexes, seed contents, CRUD, foreign keys and cascades, 16 invalid-data cases). Rollback and re-apply verified on the test database. Migration and seed applied to the dev database.

**Commands** (run in `backend/`)

| Command | Purpose |
|---|---|
| `npm run db:migrate` | Apply migrations to the dev database |
| `npm run db:seed` | Load sample data into the dev database |
| `npm run db:rollback` | Roll back the latest migration (dev/test only; destroys data) |
| `npm test` | Migrate the test database and run the database tests |

---

## Phase 3 — Authentication (2026-12-15)

**Decision:** Server-side **HTTP-only cookie sessions** (`edgelio_sid`) stored in PostgreSQL (`sessions` table). Chosen over JWT+refresh for instant server-side revocation on logout, zero token storage in `localStorage`, and direct alignment with `frontend/src/lib/api-client.ts` (`credentials: 'include'`).

**Delivered**
- Database: `Session` model in `backend/prisma/schema.prisma`, migration `20261215100000_add_sessions`, rollback `20261215100000_add_sessions.down.sql` (SHA-256 hex `token_hash` CHECK constraint, cascade delete on user).
- Security & utilities: `backend/src/utils/password.ts` (Node `scrypt` + timing-safe verify + dummy hash), `backend/src/utils/app-error.ts`, `backend/src/utils/validate.ts`, `backend/src/middleware/origin-guard.ts` (CSRF `Origin` check), `express-rate-limit` on `/auth/register` and `/auth/login`.
- Auth module: `backend/src/modules/auth/` (`auth.schemas.ts`, `auth.service.ts`, `auth.middleware.ts`, `auth.routes.ts`) implementing `POST /api/v1/auth/register` (creates default `Main Account` USD atomically), `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`, plus `requireAuth` middleware.
- Seed updated (`backend/prisma/seed.ts`) to hash `dev-only-password` with `hashPassword` so seeded users can log in locally.
- Docs updated: `docs/database-erd.md`, `docs/api-documentation.md` (title fixed to Edgelio), `.env.example` (`SESSION_TTL_DAYS`).

---

## Phase 4 — Trade Management CRUD (2026-12-15)

**Delivered**
- Trades module: `backend/src/modules/trades/` (`trades.schemas.ts`, `trades.repository.ts`, `trades.service.ts`, `trades.routes.ts`).
- Endpoints: `GET /api/v1/trades` (filters: `from`, `to`, `outcome`, `instrument`, `accountId`; pagination: `page`, `limit`; allowlisted `sort`), `POST /api/v1/trades`, `GET /api/v1/trades/:tradeId`, `PATCH /api/v1/trades/:tradeId`, `DELETE /api/v1/trades/:tradeId`.
- Ownership & validation: `requireAuth` on all trade routes, `requireTradeOwnership` middleware on `/:tradeId` (returns `404` when missing or owned by another user), user-scoped repository queries, decimal precision serialized as strings, `riskReward` and `accountId`/`currency` included in payloads, and `422` business-rule checks (`exitTime >= entryTime` and closed-trade required fields on both create and merged patch).
- **Verification:** `npm run typecheck`, `npm run build`, and `npm test` pass (**48 of 48** tests across `database.test.ts`, `auth.test.ts`, and `trades.test.ts`).

---

## Phase 5 — Frontend Core, Analytics Overview & Calendar (2026-12-15)

**Delivered**
- **Optional trade prices:** Migration `20261215120000_optional_trade_prices` + rollback made `entry_price` nullable and updated `trades_closed_requires_exit_chk` so `entryPrice`, `exitPrice`, `positionSize`, `stopLoss`, and `takeProfit` are all optional.
- **Backend analytics (`backend/src/modules/analytics/`):** `GET /api/v1/analytics/overview` (win rate excluding open/breakeven, exact Decimal net P&L, profit factor, avg R, counts) and `GET /api/v1/analytics/performance` (`day`/`week`/`month` buckets in user timezone, Monday week start, cumulative P&L).
- **Frontend UI (`frontend/src/`):** Styled with `UI.zip` design tokens (`Outfit`, `Geist`, `Geist Mono`, `Material Symbols Outlined`, `#0B0F17`/`#141923`/`#8B7CFF`/`#4ADE80`/`#F87171`).
  - Auth (`AuthContext`, `AuthPage`) + collapsible `AppShell`.
  - Overview Dashboard (`DashboardPage`) with range presets, 4 KPI cards, Recharts Equity Curve & Period P&L BarChart, and Recent Trades preview.
  - Trades Journal (`TradesPage`, `TradeFormModal`, `TradeDetailDrawer`) with search, outcome filter, sorting, pagination, and full CRUD.
  - Trading Calendar (`CalendarPage`) redesigned to match `docs/Design_reference/photo_2026-12-15_13-24-57.jpg` (TopstepX-style): centered `Monthly P/L` header, `< Mon YYYY >` + `Today` controls, full 6×7 bordered Monday-start grid with dimmed overflow days, weekly P&L & trade count summaries in the `Sa` column, bottom Trades table (full month or filtered by clicked day), and a Monthly Summary tab.
- **Trade Screenshots (`backend/src/modules/images/` + `TradeDetailDrawer.tsx`):**
  - Endpoints: `POST /api/v1/images/upload-url` (rate-limited, allowlists `image/png`, `image/jpeg`, `image/webp`, 5 MB max), `POST /api/v1/images/confirm`, `DELETE /api/v1/images/:imageId`, plus authenticated `GET /api/v1/images/:imageId/file`.
  - Storage driver (`storage.ts`): uses Supabase Storage signed URLs automatically when `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` are set, with an HMAC-signed local dev fallback (`backend/uploads/`, git-ignored) so uploads work out-of-the-box locally.
  - Deleting a trade also removes its stored image objects.
  - Frontend: screenshot upload button, thumbnail cards with `View Chart` full-screen lightbox, and per-image delete inside `TradeDetailDrawer`.
- **Verification:** **55 of 55** backend tests pass (`database`, `auth`, `trades`, `analytics`, `images`), and both `backend/` and `frontend/` production builds pass.

---

## Phase 6 — Multi-Account Management (2026-12-15)

**Decisions**
- **Account deletion guardrail:** Block deleting any account that still has trades (`409 ACCOUNT_HAS_TRADES`, matching the DB's `ON DELETE NO ACTION` composite FK) and prevent deleting a user's last remaining account (`422 CANNOT_DELETE_LAST_ACCOUNT`).
- **Editable fields:** Customizable nickname (`name`) plus optional `broker` and 3-letter ISO `currency` (reusing existing `trading_accounts` columns with zero DB migrations).

**Delivered**
- **Database:** Zero schema migrations required (`trading_accounts` and composite FK `(account_id, user_id)` on `trades` were already in place from Phase 2).
- **Backend Accounts API (`backend/src/modules/accounts/`):** `GET /api/v1/accounts` (with `tradeCount`), `POST /api/v1/accounts`, `GET /api/v1/accounts/:accountId`, `PATCH /api/v1/accounts/:accountId`, `DELETE /api/v1/accounts/:accountId` with ownership checks, duplicate-nickname `409`, block-delete-with-trades `409`, and last-account `422` guardrails.
- **Isolation hardening:** Added `accountName` to `SerializedTrade` and enforced `accountId` ownership checks (`404` on unknown/foreign UUID) in `GET /trades`, `GET /analytics/overview`, and `GET /analytics/performance`.
- **Frontend (`frontend/src/features/accounts/`):** Added `accounts.service.ts`, `AccountContext.tsx` (user-scoped `localStorage` persistence + auto-reconciliation), `AccountSwitcher` in `AppShell`, and `AccountManagerModal` (create, rename nickname, edit broker/currency, delete with guardrails).
- **Scoped views:** Wired `activeAccountId` into `DashboardPage`, `TradesPage`, `TradeFormModal` (with account selector), `TradeDetailDrawer`, and `CalendarPage`.
- **Docs:** Added Section `2b. Trading Account Endpoints` and `accountName` response field to `docs/api-documentation.md`.
- **Verification:** **64 of 64** backend tests pass (`database`, `auth`, `accounts`, `trades`, `analytics`, `images`), and both `backend/` and `frontend/` typecheck and production builds pass.

---

## Phase 7 — 3-Stage Trade Comment Notes (2026-12-17)

**Delivered**
- **Database:** Added `before_trade_notes`, `during_trade_notes`, and `after_trade_notes` (`TEXT`, nullable) to `trades` via migration `20261217000000_add_trade_note_sections` (with non-destructive backfill of existing `notes` and rollback `20261217000000_add_trade_note_sections.down.sql`). Kept `notes` column for backward compatibility.
- **Backend (`backend/src/modules/trades/`):** Added `beforeTradeNotes`, `duringTradeNotes`, and `afterTradeNotes` validation (max 10,000 chars each, nullable) and serialization across `POST /trades`, `GET /trades`, `GET /trades/:tradeId`, and `PATCH /trades/:tradeId`. Updated `seed.ts` with multi-stage trade comments.
- **Frontend (`TradeFormModal.tsx`, `TradeDetailDrawer.tsx`, `CalendarPage.tsx`):** Replaced the single notes box with three dedicated sections — **1. Before Trade**, **2. During Trade**, and **3. After Trade** — in both the trade log/edit modal and the trade detail drawer (including editing directly from the calendar drawer).
- **Docs & Tests:** Updated `docs/database-erd.md`, `docs/api-documentation.md`, `backend/tests/database.test.ts`, and `backend/tests/trades.test.ts`.

---

## Phase 8 — No Trade Day & Global Consistency Streak (2026-12-17)

**Delivered**
- **Database:** Created `daily_journals` table (`20261217100000_add_daily_journals` + rollback `.down.sql`) with `UNIQUE (user_id, activity_date)`, `ON DELETE CASCADE` to `users`, and `CHECK` constraints for `activity_type` (`NO_TRADE`, `TRADE`), the 5 allowlisted reasons, and `activity_type`/`reason` consistency.
- **Backend (`backend/src/modules/daily-journals/` & `backend/src/utils/timezone.ts`):** Added `POST /api/v1/daily-journals/no-trade`, `GET /api/v1/daily-journals`, `PATCH /api/v1/daily-journals/:journalId`, `DELETE /api/v1/daily-journals/:journalId`, and `GET /api/v1/daily-journals/streak`, plus automatic `NO_TRADE` -> `TRADE` reconciliation in `trades.service.ts` when a trade is logged after a No Trade Day.
- **Frontend (`frontend/src/features/daily-journal/`):** Built `NoTradeDayModal` and `ConsistencyStreakCard` (with 14-day heatmap & 30-day streak history) and wired No Trade Day actions, confirmations, and calendar cell badges into `TradesPage`, `DashboardPage`, and `CalendarPage`.
- **Tests:** Added `backend/tests/daily-journals.test.ts` and `daily_journals` constraint checks in `backend/tests/database.test.ts` covering duplicate submissions, IANA timezone boundaries, trade-day conflicts in both directions, and global multi-account streak calculations.

---

## Open questions and known issues

- **Reports module** has no API spec yet (calendar is served via `GET /analytics/performance` + `GET /trades`).
- **Prisma 7 warning:** `package.json#prisma` is deprecated; move seed config to `prisma.config.ts` when upgrading.
- **npm install scripts** for Prisma and esbuild were skipped by npm; a fresh clone may need `npm install-scripts approve`.
- `backend/.env` contains an `ADMIN_DATABASE_URL` (superuser) used only for provisioning; remove when no longer needed.

---

## Next steps

1. Push to GitHub (`git push origin main`) and verify the CI workflow passes.
2. Optional polish: user profile / timezone settings.
3. Production deployment & Supabase Storage credentials (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`).
