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
    USERS ||--o{ TRADING_ACCOUNTS : owns
    USERS ||--o{ SESSIONS : holds
    USERS ||--o{ TRADES : owns
    USERS ||--o{ DAILY_JOURNALS : logs
    TRADING_ACCOUNTS ||--o{ TRADES : contains
    TRADES ||--o{ TRADE_IMAGES : has

    USERS {
        uuid id PK
        varchar email UK
        varchar password_hash
        varchar display_name
        varchar timezone
        timestamptz created_at
        timestamptz updated_at
    }

    SESSIONS {
        uuid id PK
        uuid user_id FK
        char token_hash UK
        timestamptz expires_at
        timestamptz created_at
        timestamptz last_used_at
        varchar user_agent
    }

    TRADING_ACCOUNTS {
        uuid id PK
        uuid user_id FK
        varchar name
        varchar broker
        char currency
        timestamptz created_at
        timestamptz updated_at
    }

    TRADES {
        uuid id PK
        uuid user_id FK
        uuid account_id FK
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
        text before_trade_notes
        text during_trade_notes
        text after_trade_notes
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

    DAILY_JOURNALS {
        uuid id PK
        uuid user_id FK
        date activity_date
        varchar activity_type
        varchar reason
        text reflection
        timestamptz created_at
        timestamptz updated_at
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

| display_name | VARCHAR(100) | Optional profile name *(added in Phase 2)* |
| timezone | VARCHAR(64) | Required, default `UTC`; IANA name used for daily/weekly/monthly boundaries *(added in Phase 2)* |

If an external identity provider manages authentication, adapt this table to store the provider's stable user identifier rather than storing a local password hash.

### 3.1b `sessions` *(added in Phase 3)*

Stores server-side session records for HTTP-only cookie authentication (`edgelio_sid`). Only the SHA-256 hex digest of the random session token is stored.

| Column | Type | Constraints / Notes |
|---|---|---|
| id | UUID | Primary key |
| user_id | UUID | Foreign key to `users.id`, `ON DELETE CASCADE` |
| token_hash | CHAR(64) | Required, unique; SHA-256 hex digest (`CHECK (token_hash ~ '^[0-9a-f]{64}$')`) |
| expires_at | TIMESTAMPTZ | Required; default TTL 14 days (`SESSION_TTL_DAYS`) |
| created_at | TIMESTAMPTZ | Required |
| last_used_at | TIMESTAMPTZ | Required; throttled updates every 5 minutes |
| user_agent | VARCHAR(255) | Optional truncated client `User-Agent` |

### 3.1a `trading_accounts` *(added in Phase 2)*

A user's trading account (e.g. a broker account or prop-firm account). It carries the currency for the P&L of its trades.

| Column | Type | Constraints / Notes |
|---|---|---|
| id | UUID | Primary key |
| user_id | UUID | Foreign key to users.id, ON DELETE CASCADE |
| name | VARCHAR(100) | Required; unique per user |
| broker | VARCHAR(100) | Optional |
| currency | CHAR(3) | Required, ISO 4217 uppercase code, default `USD` |
| created_at / updated_at | TIMESTAMPTZ | Required |

Additional unique key `(id, user_id)` exists only so `trades` can reference it with a composite foreign key (see 3.2).
### 3.2 `trades`

Stores individual trade records.

| Column | Type | Constraints / Notes |
|---|---|---|
| id | UUID | Primary key |
| user_id | UUID | Foreign key to users.id, ON DELETE CASCADE |
| account_id | UUID | Required. Composite FK `(account_id, user_id)` to `trading_accounts(id, user_id)` guarantees a trade's account belongs to the same user. NO ACTION on delete: an account that still has trades cannot be deleted. |
| instrument | VARCHAR(32) | Required, e.g. XAUUSD |
| direction | VARCHAR(4) | BUY or SELL |
| entry_price | NUMERIC(20,8) | Optional; positive when supplied |
| exit_price | NUMERIC(20,8) | Optional; positive when supplied |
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
| notes | TEXT | Optional legacy note field |
| before_trade_notes | TEXT | Optional pre-trade setup & plan notes |
| during_trade_notes | TEXT | Optional in-trade execution & management notes |
| after_trade_notes | TEXT | Optional post-trade review & lessons learned |
| created_at | TIMESTAMPTZ | Required |
| updated_at | TIMESTAMPTZ | Required |

**Closed-trade rule:** when `outcome` is `WIN`, `LOSS` or `BREAKEVEN`, `exit_time` and `pnl` are required (CHECK constraint). `entry_price`, `exit_price`, `stop_loss`, `take_profit`, and `position_size` are optional (must be positive when supplied). `OPEN` trades may leave `exit_time` and `pnl` null. `pnl` is expressed in the account's currency.

**Strategy:** remains free text (`VARCHAR(100)`) by decision; no `strategies` table in the MVP.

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

### 3.4 `daily_journals` *(added in Phase 8)*

Stores daily user-level consistency entries (No Trade Days and reconciled daily reflections), global per user across all trading accounts.

| Column | Type | Constraints / Notes |
|---|---|---|
| id | UUID | Primary key |
| user_id | UUID | Foreign key to `users.id`, `ON DELETE CASCADE` |
| activity_date | DATE | Required; calendar date in user's configured IANA timezone (`UNIQUE (user_id, activity_date)`) |
| activity_type | VARCHAR(16) | `NO_TRADE` or `TRADE` (`CHECK` constraint) |
| reason | VARCHAR(32) | Required when `NO_TRADE`, `NULL` when `TRADE`; one of `NO_VALID_SETUP`, `POOR_MARKET_CONDITIONS`, `RISK_LIMIT_REACHED`, `MARKET_CLOSED`, `OTHER` |
| reflection | TEXT | Optional daily reflection |
| created_at | TIMESTAMPTZ | Required |
| updated_at | TIMESTAMPTZ | Required |

## 4. Relationships and Cardinality

- One user can own many trading accounts: `USERS 1 — N TRADING_ACCOUNTS`.
- One user can hold many active sessions: `USERS 1 — N SESSIONS` (`ON DELETE CASCADE`).
- One trading account can contain many trades: `TRADING_ACCOUNTS 1 — N TRADES`.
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
- `sessions(token_hash)` unique index, `sessions(user_id)`, and `sessions(expires_at)` for session lookup and cleanup.
- `trading_accounts(user_id)` and unique `(user_id, name)`.
- `trades(account_id, entry_time DESC)` for per-account history.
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
- `strategies` — reusable strategy definitions.
- `trade_tags` and a join table — flexible trade labels.
- `psychology_entries` — emotions and discipline notes.
- `subscriptions` — plan and billing references.

Do not add these tables until requirements for the corresponding features are confirmed.
