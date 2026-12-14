# Edgelio — Database ERD and Data Dictionary

**Database:** PostgreSQL  
**ORM:** Prisma  
**Status:** Proposed MVP schema

## 1. Design Goals

The database should:
- Store each user's trades separately.
- Support multiple screenshots per trade.
- Support daily, weekly, and monthly queries.
- Preserve timestamps for accurate date filtering.
- Allow future additions such as accounts, strategies, and tags.

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ TRADES : owns
    TRADES ||--o{ TRADE_IMAGES : has

    USERS {
        uuid id PK
        varchar email UK
        varchar password_hash
        timestamptz created_at
        timestamptz updated_at
    }

    TRADES {
        uuid id PK
        uuid user_id FK
        varchar instrument
        varchar direction
        numeric entry_price
        numeric exit_price
        numeric stop_loss
        numeric take_profit
        numeric position_size
        varchar outcome
        numeric pnl
        numeric risk_reward
        timestamptz entry_time
        timestamptz exit_time
        varchar trading_session
        varchar strategy
        text notes
        timestamptz created_at
        timestamptz updated_at
    }

    TRADE_IMAGES {
        uuid id PK
        uuid trade_id FK
        varchar storage_key
        varchar original_filename
        varchar mime_type
        bigint file_size
        timestamptz created_at
    }
```

## 3. Table Definitions

### 3.1 `users`

Stores account and authentication information.

| Column | Type | Constraints / Notes |
|---|---|---|
| id | UUID | Primary key |
| email | VARCHAR(255) | Required, unique |
| password_hash | VARCHAR(255) | Required if managing passwords locally |
| created_at | TIMESTAMPTZ | Required |
| updated_at | TIMESTAMPTZ | Required |

If an external identity provider manages authentication, adapt this table to store the provider's stable user identifier rather than storing a local password hash.

### 3.2 `trades`

Stores individual trade records.

| Column | Type | Constraints / Notes |
|---|---|---|
| id | UUID | Primary key |
| user_id | UUID | Foreign key to users.id |
| instrument | VARCHAR(32) | Required, e.g. XAUUSD |
| direction | VARCHAR(4) | BUY or SELL |
| entry_price | NUMERIC(20,8) | Required |
| exit_price | NUMERIC(20,8) | Optional until closed |
| stop_loss | NUMERIC(20,8) | Optional |
| take_profit | NUMERIC(20,8) | Optional |
| position_size | NUMERIC(20,8) | Optional |
| outcome | VARCHAR(12) | WIN, LOSS, BREAKEVEN, or OPEN |
| pnl | NUMERIC(20,8) | Optional; define account currency |
| risk_reward | NUMERIC(12,4) | Optional realized R multiple or documented metric |
| entry_time | TIMESTAMPTZ | Required |
| exit_time | TIMESTAMPTZ | Optional |
| trading_session | VARCHAR(32) | Optional |
| strategy | VARCHAR(100) | Optional |
| notes | TEXT | Optional |
| created_at | TIMESTAMPTZ | Required |
| updated_at | TIMESTAMPTZ | Required |

**Design note:** Include `OPEN` as an outcome so a trade can be recorded before it is closed. Only closed trades should contribute to win/loss/breakeven performance metrics.

### 3.3 `trade_images`

Stores metadata for images attached to a trade. The actual file is stored in object storage.

| Column | Type | Constraints / Notes |
|---|---|---|
| id | UUID | Primary key |
| trade_id | UUID | Foreign key to trades.id |
| storage_key | VARCHAR(512) | Required object-storage key |
| original_filename | VARCHAR(255) | Optional display name |
| mime_type | VARCHAR(100) | Required; allowlisted image MIME type |
| file_size | BIGINT | Required; enforce upload limit |
| created_at | TIMESTAMPTZ | Required |

## 4. Relationships and Cardinality

- One user can own many trades: `USERS 1 — N TRADES`.
- Each trade belongs to one user.
- One trade can have many image attachments: `TRADES 1 — N TRADE_IMAGES`.
- Each image attachment belongs to one trade.

Use foreign keys to enforce referential integrity. Consider cascading deletion from a user to their trades and from a trade to its image metadata. When deleting records, also remove corresponding objects from storage through a reliable cleanup process.

## 5. Important Constraints and Indexes

Recommended constraints:
- `users.email` must be unique.
- `trades.direction` must be `BUY` or `SELL`.
- `trades.outcome` must be one of `OPEN`, `WIN`, `LOSS`, or `BREAKEVEN`.
- Prices and position size should be positive when provided.
- `exit_time` must not be earlier than `entry_time`.
- `trade_images.file_size` must be positive and within the configured upload limit.

Recommended indexes:
- `trades(user_id, entry_time DESC)` for a user's chronological history.
- `trades(user_id, outcome)` for outcome filters.
- `trades(user_id, instrument, entry_time DESC)` for instrument-specific history.
- `trade_images(trade_id)` for retrieving a trade's attachments.

Create indexes based on actual query patterns and verify them with query plans as the dataset grows.

## 6. Analytics Definitions

Use a consistent definition across the API and interface.

- **Total trades:** number of trades in the selected period, with the response clearly stating whether open trades are included.
- **Wins:** closed trades with outcome `WIN`.
- **Losses:** closed trades with outcome `LOSS`.
- **Breakeven:** closed trades with outcome `BREAKEVEN`.
- **Win rate:** `wins / (wins + losses) × 100`; breakeven and open trades are excluded.
- **Net P&L:** sum of recorded P&L values for the selected period, using a consistent currency.
- **Average R:** average of valid realized R-multiple values, if recorded.

For zero wins and zero losses, return a null win rate rather than dividing by zero. Define the reporting timezone for date boundaries; store timestamps in UTC and convert the user's selected reporting period into UTC boundaries.

## 7. Future Schema Extensions

Potential future tables:
- `trading_accounts` — multiple accounts per user.
- `strategies` — reusable strategy definitions.
- `trade_tags` and a join table — flexible trade labels.
- `psychology_entries` — emotions and discipline notes.
- `subscriptions` — plan and billing references.

Do not add these tables until requirements for the corresponding features are confirmed.
