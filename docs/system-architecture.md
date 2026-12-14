# Edgelio — System Architecture

**Status:** Proposed architecture  
**Architecture style:** Modular monolith with a three-tier application structure

## 1. Architecture Overview

Edgelio is organized into three main layers:

1. **Presentation layer:** the browser-based user interface.
2. **Application layer:** API endpoints, authentication, validation, and business logic.
3. **Data layer:** relational database and object storage for screenshots.

The frontend communicates with the backend through HTTPS REST APIs. The backend accesses PostgreSQL through Prisma and stores image files in object storage.

## 2. High-Level Architecture

```mermaid
flowchart TB
    U[Trader / Browser]
    FE[Frontend<br/>React + TypeScript + Vite]
    API[Backend REST API<br/>Node.js + Express + TypeScript]
    AUTH[Authentication and Authorization]
    TRADE[Trade Management Module]
    ANALYTICS[Analytics Module]
    MEDIA[Image Management Module]
    DB[(PostgreSQL)]
    STORE[(Object Storage<br/>Trade screenshots)]

    U <--> FE
    FE <-->|HTTPS / JSON| API
    API --> AUTH
    API --> TRADE
    API --> ANALYTICS
    API --> MEDIA
    AUTH <--> DB
    TRADE <--> DB
    ANALYTICS --> DB
    MEDIA --> DB
    MEDIA <--> STORE
```

## 3. Proposed Technology Stack

| Area | Technology | Responsibility |
|---|---|---|
| Frontend | React + TypeScript | User interface |
| Frontend tooling | Vite | Development server and build |
| Styling | Tailwind CSS | UI styling |
| Backend | Node.js + Express + TypeScript | REST API and application logic |
| API format | REST / JSON | Frontend-backend communication |
| Database | PostgreSQL | Users, trades, and metadata |
| ORM | Prisma | Database access and migrations |
| Image storage | Supabase Storage or compatible object storage | Screenshot files |
| Charts | Recharts | Performance visualizations |
| Version control | Git + GitHub | Source control |
| Deployment | Vercel and a Node hosting provider | Application hosting |

The exact hosting providers can be selected during deployment.

## 4. Frontend Structure

The frontend is organized by feature so related pages, components, hooks, and types stay together.

```text
frontend/
├── public/
└── src/
    ├── assets/
    ├── components/
    │   ├── ui/
    │   └── shared/
    ├── features/
    │   ├── auth/
    │   ├── dashboard/
    │   ├── trades/
    │   ├── calendar/
    │   ├── analytics/
    │   └── profile/
    ├── hooks/
    ├── layouts/
    ├── lib/
    ├── services/
    ├── types/
    ├── utils/
    ├── App.tsx
    └── main.tsx
```

## 5. Backend Structure

The backend uses a modular monolith. Each business feature owns its routes, controller, service, validation, and data-access code.

```text
backend/
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── src/
│   ├── config/
│   ├── middleware/
│   ├── modules/
│   │   ├── auth/
│   │   ├── users/
│   │   ├── trades/
│   │   ├── analytics/
│   │   ├── images/
│   │   └── reports/
│   ├── routes/
│   ├── utils/
│   ├── app.ts
│   └── server.ts
└── tests/
```

Example trade module:

```text
modules/trades/
├── trade.routes.ts
├── trade.controller.ts
├── trade.service.ts
├── trade.repository.ts
├── trade.validation.ts
└── trade.types.ts
```

- **Routes:** map HTTP methods and paths to handlers.
- **Controller:** handles request and response details.
- **Service:** applies business rules.
- **Repository:** performs database operations.
- **Validation:** validates request input.
- **Types:** defines module-specific TypeScript types.

## 6. Request Lifecycle

Example: creating a trade.

```mermaid
sequenceDiagram
    actor User
    participant UI as React Frontend
    participant API as Express API
    participant Auth as Auth Middleware
    participant Service as Trade Service
    participant Repo as Trade Repository
    participant DB as PostgreSQL

    User->>UI: Submit trade form
    UI->>API: POST /api/v1/trades
    API->>Auth: Verify session/token
    Auth-->>API: Authenticated user
    API->>Service: Validate and create trade
    Service->>Repo: Save trade for authenticated user
    Repo->>DB: INSERT trade
    DB-->>Repo: Created record
    Repo-->>Service: Trade data
    Service-->>API: Result
    API-->>UI: 201 Created
    UI-->>User: Show saved trade
```

The backend must derive the owner from the authenticated session or verified token. It must not trust a `userId` supplied by the client as proof of ownership.

## 7. Image Upload Flow

1. The authenticated user requests permission to upload an image.
2. The backend verifies that the trade belongs to the user.
3. The backend issues a short-lived signed upload URL or accepts the file through a controlled upload endpoint.
4. The browser uploads the file to object storage.
5. The backend records the storage key, URL or object reference, and metadata in the database.
6. Image retrieval is authorized against the owning trade.

Do not store raw image binaries in PostgreSQL for this application. Store file metadata and object references in the database.

## 8. Security and Reliability

- Use HTTPS in production.
- Hash passwords with a suitable password-hashing algorithm if the application manages passwords itself.
- Prefer secure, HTTP-only cookies for browser sessions where appropriate; configure CSRF protection when using cookie-based authentication.
- Validate request bodies, query parameters, and uploaded files.
- Enforce user ownership in backend queries and authorization checks.
- Keep secrets in environment variables, not source control.
- Restrict image size and MIME types; do not trust the filename or browser-provided content type alone.
- Configure database backups and test restoration.
- Log operational errors without logging passwords, tokens, or sensitive user data.

## 9. Scalability Strategy

Start with a modular monolith. It is simpler to develop, test, and deploy than microservices and is suitable for the expected MVP.

As usage grows:
- Add database indexes based on query patterns.
- Paginate trade-history endpoints.
- Use date-range filtering and database aggregation for analytics.
- Add caching only for measured performance bottlenecks.
- Move slow report generation to background jobs if needed.
- Monitor database, API, and storage usage.
- Consider splitting services only when independent scaling or team ownership justifies the complexity.

## 10. Future Modules

Potential additions include:
- AI-assisted performance summaries.
- Broker and exchange imports.
- Multiple trading accounts.
- Strategy and psychology analytics.
- Notifications.
- Subscription and billing.

These are future extensions, not requirements for the initial MVP.
