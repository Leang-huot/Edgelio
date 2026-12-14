# Edgelio

A trading journal web application: record trades, attach chart screenshots, and review performance by day, week, and month.

Status: **project foundation only**. Auth, trade CRUD, and analytics are not implemented yet.

## Repository layout

```text
edgelio/
├── frontend/   React + TypeScript + Vite + Tailwind CSS (independent package)
├── backend/    Node + Express + TypeScript REST API + Prisma (independent package)
├── docs/       Proposal, architecture, ERD, API contract (source of truth)
├── .github/    CI / repository automation
├── .env.example
└── README.md
```

Frontend and backend have their own `package.json` and can be installed, run, and built independently. There is no shared workspace.

## Prerequisites

- Node.js 20+ and npm
- PostgreSQL 15+ (needed once the Prisma models are added; not needed for the health check)

## Setup

```bash
# 1. Install dependencies
npm run install:all          # or: npm --prefix backend install && npm --prefix frontend install

# 2. Configure environment (see .env.example for both sections)
#    Copy the BACKEND section to backend/.env, the FRONTEND section to frontend/.env
```

## Run in development

Two terminals:

```bash
npm run dev:backend    # http://localhost:4000/api/v1/health
npm run dev:frontend   # http://localhost:5173
```

## Build and type-check

```bash
npm run typecheck
npm run build
```

## Frontend ↔ backend communication

- All API routes live under `/api/v1`.
- In development the Vite dev server proxies `/api/*` to `VITE_DEV_PROXY_TARGET` (default `http://localhost:4000`), so the browser makes same-origin requests.
- In production set `VITE_API_BASE_URL` to the deployed API origin and set the backend `CORS_ORIGIN` to the frontend origin.
- Frontend code calls the API only through `frontend/src/lib/api-client.ts`, via feature services in `frontend/src/services`.

## Backend architecture

Modular monolith. Each module under `backend/src/modules/<name>/` will contain `routes`, `controller`, `service`, `repository`, `validation`, and `types` files:

- controllers handle HTTP only
- services hold business logic
- repositories are the only code that touches Prisma
- the authenticated user id always comes from the verified session/token, never from request input, and every repository query is scoped by it

## Security

Never commit `.env` files or real credentials. Only `.env.example` is tracked. `SUPABASE_SERVICE_ROLE_KEY` is backend-only.

## Docs

See [docs/](docs/) for the proposal, architecture, database ERD, and API contract.
