# Edgelio — Projoect Proposal

**Project type:**  web application  
**Category:** Trading technology / FinTech  
**Status:** Proposed  
**Initial delivery target:** Six weeks (estimated)

## 1. Executive Summary

Edgelio is a web-based platform that helps traders record, organize, and analyze their trading activity in one place. Users can create trade records, classify outcomes, attach chart screenshots, and review daily, weekly, and monthly performance.

The initial release will focus on a reliable minimum viable product (MVP). The architecture should leave room for future capabilities such as advanced analytics, AI-assisted performance reviews, broker integrations, and subscription plans.

**Primary objective:** Give traders a centralized and understandable record of their trading activity so they can evaluate performance using historical data.

## 2. Problem Statement

Traders may keep records in spreadsheets, screenshots, notes, or separate applications. This can lead to:
- Scattered or incomplete trade records.
- Time-consuming manual calculations.
- Limited visibility into daily, weekly, and monthly results.
- Difficulty reviewing chart screenshots alongside trade details.
- Difficulty identifying recurring performance patterns.

## 3. Proposed Solution

Edgelio will provide the following modules:

### 3.1 Authentication and user profiles
- User registration, login, and logout.
- Secure session management.
- A personal profile.
- Private, user-scoped trading records.

### 3.2 Trade management
Users can create, view, edit, and delete trade records. A trade may include:
- Instrument, such as XAUUSD, EURUSD, or BTCUSD.
- Direction: BUY or SELL.
- Entry and exit prices.
- Stop-loss and take-profit prices.
- Position size or lot size.
- Entry and exit timestamps.
- Outcome: WIN, LOSS, or BREAKEVEN.
- Profit and loss (P&L).
- Strategy, trading session, and notes.

### 3.3 Image attachments
Users can attach one or more chart screenshots to a trade. The image files will be stored in object storage; the database will store their metadata and storage paths.

### 3.4 Dashboard and analytics
The dashboard will show:
- Total trades.
- Winning, losing, and breakeven trades.
- Win rate.
- Total P&L.
- Daily, weekly, and monthly summaries.
- Trade history filtered by date range.

The win-rate definition for the MVP is:

`win rate = winning trades / (winning trades + losing trades) × 100`

Breakeven trades are excluded from the denominator. The interface should make this definition clear.

### 3.5 Calendar
A calendar view will display trading activity by date and allow users to open the trades recorded on a selected day.

## 4. Project Scope

### 4.1 In scope — MVP
- Registration, login, and logout.
- User profile basics.
- Trade create, read, update, and delete operations.
- WIN, LOSS, and BREAKEVEN outcomes.
- Multiple screenshot attachments per trade.
- Dashboard summary metrics.
- Daily, weekly, and monthly filtering.
- Trade history and calendar views.
- Responsive desktop and mobile-friendly interface.
- User-level authorization and data isolation.

### 4.2 Out of scope — MVP
- Automated trade execution.
- Broker or exchange synchronization.
- AI chart interpretation.
- AI-generated trading advice.
- Social feeds and leaderboards.
- Subscription billing.
- Native iOS or Android applications.

These items may be considered after the MVP is stable.

## 5. Implementation Plan

| Phase | Activities | Estimate |
|---|---|---|
| 1. Planning and design | Requirements, wireframes, ERD, architecture | Week 1 |
| 2. Backend foundation | Database, Prisma, authentication, API structure | Week 2 |
| 3. Frontend foundation | App layout, authentication screens, trade pages | Week 3 |
| 4. Integration | Connect APIs, image uploads, filters, analytics | Week 4 |
| 5. Testing | Functional, authorization, validation, and edge-case tests | Week 5 |
| 6. Deployment | Production configuration, deployment, smoke testing | Week 6 |

The timeline is an estimate and depends on available development time and the final scope.

## 6. Roles and Stakeholders

| Role | Responsibility |
|---|---|
| Project owner | Define requirements and priorities |
| Frontend developer | Build screens, forms, and visualizations |
| Backend developer | Build APIs, authentication, and business logic |
| Database designer | Design schema, constraints, and indexes |
| QA tester | Verify behavior, security, and calculations |
| End users | Use the journal and provide feedback |

One person may perform several roles in an individual project.

## 7. Budget and Revenue Considerations

Potential cost categories:
- Domain registration.
- Frontend and backend hosting.
- PostgreSQL hosting.
- Image storage and bandwidth.
- Monitoring, backups, and maintenance.
- AI API usage if AI features are introduced later.

Use free tiers or low-cost services for the prototype where appropriate. Confirm provider limits and pricing before production deployment.

Possible future revenue models include a free tier, premium analytics, AI-assisted reports, and multi-account features. Monetization is not part of the MVP.

## 8. Risks and Mitigation

| Risk | Mitigation |
|---|---|
| Unauthorized data access | Enforce authentication and ownership checks on every protected resource |
| Data loss | Configure database backups and test restoration |
| Image storage growth | Limit upload size and accepted file types; monitor storage usage |
| Incorrect statistics | Define metric formulas and test edge cases |
| Scope expansion | Keep a prioritized MVP backlog |
| Slow queries | Add indexes based on actual query patterns and monitor performance |

## 9. Success Criteria and Next Steps

The MVP is successful when:
- A user can register and authenticate.
- A user can create, edit, view, and delete their own trades.
- A user can attach and view screenshots.
- The dashboard shows correct trade counts, win rate, and P&L.
- Users can filter records by date period.
- One user cannot access another user's private trade records.
- The application is deployed and its core workflows pass testing.

### Next steps
1. Confirm requirements and metric definitions.
2. Review the system architecture.
3. Approve the database ERD.
4. Implement authentication and trade management.
5. Build the dashboard, calendar, and analytics.
6. Test, deploy, and collect feedback.

## Conclusion

Edgelio is intended to grow from a focused personal trading journal into a broader trading performance platform. Delivering a dependable MVP first will establish the data model and core workflows needed for future analytics and integrations.
