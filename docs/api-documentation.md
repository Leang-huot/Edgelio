# Edgelio — API Documentation

**API style:** REST  
**Base path:** `/api/v1`  
**Content type:** `application/json` unless an endpoint specifies otherwise  
**Status:** Active MVP contract (Phases 3–4 implemented)

## 1. Conventions

### Authentication

Edgelio uses **server-side cookie sessions** backed by PostgreSQL (`sessions` table):

- **Cookie name:** `edgelio_sid`
- **Cookie attributes:** `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production (`NODE_ENV=production`), `Max-Age` from `SESSION_TTL_DAYS` (default 14 days).
- **Token storage:** 32 random bytes (`base64url`) sent in the cookie; only its SHA-256 hex hash is stored in `sessions.token_hash`.
- **Password hashing:** Node built-in `scrypt` (`N=32768, r=8, p=1`, 16-byte random salt, 64-byte derived key) with timing-safe comparison and dummy-hash verification for unknown emails.
- **Email normalization:** Emails are trimmed and lowercased on register/login, matching the database `CHECK` constraint.
- **CSRF protection:** `SameSite=Lax` plus an `Origin` header check rejecting state-changing requests whose `Origin` does not match `CORS_ORIGIN`.
- **Rate limiting:** `/auth/register` and `/auth/login` are rate-limited (default 20 requests per 15 minutes per IP, returning `429 RATE_LIMITED`).

The backend determines the current user exclusively from the verified session (`req.user`). Client-supplied `userId` fields are rejected.

### Common response format

Success example:

```json
{
  "data": {},
  "message": "Request completed"
}
```

Error example:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request contains invalid fields",
    "details": []
  }
}
```

### HTTP status codes

| Status | Meaning |
|---|---|
| 200 | Request successful |
| 201 | Resource created |
| 204 | Request successful with no response body |
| 400 | Invalid request |
| 401 | Not authenticated |
| 403 | Authenticated but not permitted |
| 404 | Resource not found |
| 409 | Conflict, such as duplicate email |
| 413 | Upload too large |
| 415 | Unsupported media type |
| 422 | Valid syntax but invalid business data |
| 500 | Unexpected server error |

## 2. Authentication Endpoints

### Register

`POST /auth/register`

Request:

```json
{
  "email": "trader@example.com",
  "password": "Use-a-strong-password",
  "displayName": "Trader One"
}
```

`displayName` is optional. Password must be 10–128 characters.

Success: `201 Created`

The server normalizes the email to lowercase, hashes the password, creates the user and a default `Main Account` (`USD`) trading account atomically, creates a session, sets the `edgelio_sid` cookie, and returns the public user object (`id`, `email`, `displayName`, `timezone`). Duplicate emails return `409 Conflict` (`EMAIL_TAKEN`).

### Login

`POST /auth/login`

Request:

```json
{
  "email": "trader@example.com",
  "password": "Use-a-strong-password"
}
```

Success: `200 OK`

Invalid credentials return `401 Unauthorized` with a generic message.

### Logout

`POST /auth/logout`

Requires authentication. Invalidates the session or refresh token as applicable.

Success: `204 No Content`

### Current user

`GET /auth/me`

Requires authentication.

Example response:

```json
{
  "data": {
    "id": "8f8f8f8f-1111-4444-8888-123456789abc",
    "email": "trader@example.com",
    "displayName": "Trader One",
    "timezone": "UTC"
  }
}
```

## 2b. Trading Account Endpoints

All trading account endpoints require authentication and enforce user ownership.

### List trading accounts

`GET /accounts`

Returns all trading accounts owned by the authenticated user, ordered by `createdAt ASC`, including each account's `tradeCount`.

### Create trading account

`POST /accounts`

Request:

```json
{
  "name": "FTMO 100k",
  "broker": "FTMO",
  "currency": "USD"
}
```

- `name` (nickname) is required (1–100 chars, unique per user; duplicates return `409 ACCOUNT_NAME_TAKEN`).
- `broker` is optional (max 100 chars, nullable).
- `currency` is optional (3-letter ISO code, normalized to uppercase, default `USD`).

Success: `201 Created`

### Get trading account

`GET /accounts/:accountId`

Returns `200 OK` with the account object or `404` if missing / owned by another user.

### Update trading account

`PATCH /accounts/:accountId`

Supports updating `name`, `broker`, and/or `currency`. Duplicate `name` for the same user returns `409 ACCOUNT_NAME_TAKEN`.

### Delete trading account

`DELETE /accounts/:accountId`

- Returns `409 ACCOUNT_HAS_TRADES` if the account still has trades (delete or reassign trades first).
- Returns `422 CANNOT_DELETE_LAST_ACCOUNT` if it is the user's only remaining trading account.
- Success: `204 No Content`.

## 3. Trade Endpoints

All trade endpoints require authentication and enforce ownership.

### List trades

`GET /trades`

Optional query parameters:
- `from`: inclusive start date/time (ISO-8601 with offset).
- `to`: exclusive end date/time (ISO-8601 with offset).
- `outcome`: `OPEN`, `WIN`, `LOSS`, or `BREAKEVEN`.
- `instrument`: instrument symbol (case-insensitive exact match).
- `accountId`: filter by trading account UUID.
- `page`: page number, starting at 1 (default `1`).
- `limit`: page size, 1–100 (default `20`).
- `sort`: one of `entryTime:desc` (default), `entryTime:asc`, `pnl:desc`, `pnl:asc`, `createdAt:desc`, `createdAt:asc`, `instrument:asc`, `instrument:desc`.

Example:

`GET /api/v1/trades?from=2026-12-01T00:00:00Z&to=2027-01-01T00:00:00Z&page=1&limit=20`

Example response:

```json
{
  "data": [
    {
      "id": "a1a1a1a1-1111-4444-8888-123456789abc",
      "accountId": "b2b2b2b2-1111-4444-8888-123456789abc",
      "accountName": "Main Account",
      "currency": "USD",
      "instrument": "XAUUSD",
      "direction": "BUY",
      "entryPrice": "2650.5",
      "exitPrice": "2660.5",
      "stopLoss": "2645.5",
      "takeProfit": "2665.5",
      "positionSize": "0.1",
      "outcome": "WIN",
      "pnl": "100",
      "riskReward": "2",
      "entryTime": "2026-12-10T09:30:00.000Z",
      "exitTime": "2026-12-10T10:15:00.000Z",
      "tradingSession": "LONDON",
      "strategy": "Liquidity Sweep",
      "notes": null,
      "beforeTradeNotes": "Asian low sweep setup with bullish H4 structure.",
      "duringTradeNotes": "Held through minor M5 pullback without moving stop early.",
      "afterTradeNotes": "Clean 2R execution following plan.",
      "createdAt": "2026-12-10T10:16:00.000Z",
      "updatedAt": "2026-12-10T10:16:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 1
  }
}
```

Use decimal values as strings in JSON where precision matters.

### Create trade

`POST /trades`

Request:

```json
{
  "accountId": "b2b2b2b2-1111-4444-8888-123456789abc",
  "instrument": "XAUUSD",
  "direction": "BUY",
  "entryPrice": "2650.50",
  "exitPrice": "2660.50",
  "stopLoss": "2645.50",
  "takeProfit": "2665.50",
  "positionSize": "0.10",
  "outcome": "WIN",
  "pnl": "100.00",
  "riskReward": "2.00",
  "entryTime": "2026-12-10T09:30:00Z",
  "exitTime": "2026-12-10T10:15:00Z",
  "tradingSession": "LONDON",
  "strategy": "Liquidity Sweep",
  "beforeTradeNotes": "Asian low sweep setup with bullish H4 structure.",
  "duringTradeNotes": "Held through minor M5 pullback without moving stop early.",
  "afterTradeNotes": "Clean 2R execution following plan."
}
```

`accountId` is optional (defaults to the user's oldest trading account; if supplied, must belong to the current user). `entryPrice`, `exitPrice`, `stopLoss`, `takeProfit`, and `positionSize` are optional (must be positive when supplied). `outcome` defaults to `OPEN`. Closed trades (`WIN`, `LOSS`, `BREAKEVEN`) require `exitTime` and `pnl` (returns `422 BUSINESS_RULE_VIOLATION` otherwise).

Success: `201 Created`

The server sets the trade owner from the authenticated user context. It validates the outcome, timestamps, numeric values, and business rules.

### Get one trade

`GET /trades/:tradeId`

Returns the trade and its authorized image metadata. Return `404` when the record does not exist or is not accessible to the current user.

### Update trade

`PATCH /trades/:tradeId`

Accepts the editable fields from the create request. Only the owner can update the trade.

Success: `200 OK`

### Delete trade

`DELETE /trades/:tradeId`

Only the owner can delete the trade. Coordinate deletion of image objects in storage.

Success: `204 No Content`

## 3b. Daily Journal & Consistency Streak Endpoints

All daily journal endpoints require authentication and are scoped globally to the authenticated user (across all trading accounts), evaluated in `user.timezone`.

### Log a No Trade Day

`POST /daily-journals/no-trade`

Request:

```json
{
  "activityDate": "2026-12-17",
  "reason": "NO_VALID_SETUP",
  "reflection": "Price stayed choppy inside mid-range; preserved capital."
}
```

- `activityDate` is optional (`YYYY-MM-DD`, defaults to today in `user.timezone`; future dates return `422 FUTURE_ACTIVITY_DATE`).
- `reason` is required: `NO_VALID_SETUP`, `POOR_MARKET_CONDITIONS`, `RISK_LIMIT_REACHED`, `MARKET_CLOSED`, or `OTHER`.
- `reflection` is optional (`max 5000` chars).
- Duplicate submissions for `(userId, activityDate)` return `409 DAILY_JOURNAL_EXISTS`.
- Dates that already have recorded trades across any user account return `409 TRADE_ALREADY_RECORDED`.
- If a trade is recorded *after* submitting a No Trade Day for the same date, the record is automatically promoted to `activityType: "TRADE"` (`reason: null`) while preserving `reflection`, without creating duplicate streak activity.

Success: `201 Created`

### List daily journals

`GET /daily-journals?from=2026-12-01&to=2026-12-31`

Returns the user's daily journal entries ordered by `activityDate DESC` within the optional inclusive `from`/`to` (`YYYY-MM-DD`) bounds.

### Update or delete daily journal entry

- `PATCH /daily-journals/:journalId` — updates `reason` (for `NO_TRADE` entries) and/or `reflection`.
- `DELETE /daily-journals/:journalId` — deletes the entry (`204 No Content`).

### Global consistency streak

`GET /daily-journals/streak?historyDays=30`

Computes the user's global Trading Consistency Streak across all trading accounts + No Trade Days (multiple trades and/or a journal entry on one date count as 1 day; win/loss outcomes do not break streaks). Returns `currentStreak`, `longestStreak`, `totalQualifyingDays`, `totalTradeDays`, `totalNoTradeDays`, `today`, `timezone`, `todayStatus` (`TRADE`, `NO_TRADE`, or `NONE`), and a per-day `history` array.

## 4. Image Upload Endpoints

The implementation should use a controlled upload flow. One option is a signed upload URL.

### Request upload authorization

`POST /images/upload-url`

Request:

```json
{
  "tradeId": "a1a1a1a1-1111-4444-8888-123456789abc",
  "filename": "xauusd-entry.png",
  "contentType": "image/png",
  "fileSize": 524288
}
```

The backend verifies trade ownership, validates the file type and size, and returns a short-lived upload URL and storage key.

Example response:

```json
{
  "data": {
    "uploadUrl": "https://storage-provider.example/signed-upload-url",
    "storageKey": "users/user-id/trades/trade-id/image-id.png",
    "expiresIn": 300
  }
}
```

The URL above is illustrative, not a real endpoint.

### Confirm uploaded image

`POST /images/confirm`

Request:

```json
{
  "tradeId": "a1a1a1a1-1111-4444-8888-123456789abc",
  "storageKey": "users/user-id/trades/trade-id/image-id.png",
  "filename": "xauusd-entry.png",
  "contentType": "image/png",
  "fileSize": 524288
}
```

The backend verifies that the uploaded object exists and belongs to the authorized upload request, then stores the metadata.

### Delete image

`DELETE /images/:imageId`

Checks ownership through the associated trade, deletes the storage object, and removes its metadata.

## 5. Analytics Endpoints

### Dashboard overview

`GET /analytics/overview`

Optional query parameters:
- `from`: inclusive start date/time.
- `to`: exclusive end date/time.

Example response:

```json
{
  "data": {
    "totalTrades": 20,
    "wins": 12,
    "losses": 6,
    "breakeven": 2,
    "openTrades": 0,
    "winRate": 66.67,
    "netPnl": "425.50",
    "currency": "USD"
  }
}
```

The example uses the documented win-rate formula: wins divided by wins plus losses. Open and breakeven trades are excluded from the denominator.

### Performance time series

`GET /analytics/performance?period=day&from=2026-12-01&to=2027-01-01`

Supported period values:
- `day`
- `week`
- `month`

Example response:

```json
{
  "data": [
    {
      "periodStart": "2026-12-01T00:00:00Z",
      "totalTrades": 3,
      "wins": 2,
      "losses": 1,
      "breakeven": 0,
      "netPnl": "75.00"
    }
  ],
  "meta": {
    "period": "day",
    "timezone": "UTC"
  }
}
```

The production implementation should support a defined user reporting timezone so calendar boundaries match the user's expectations.

## 6. Validation Rules

At minimum:
- Instrument is required and length-limited.
- Direction must be `BUY` or `SELL`.
- Outcome must be `OPEN`, `WIN`, `LOSS`, or `BREAKEVEN`.
- Optional prices (`entryPrice`, `exitPrice`, `stopLoss`, `takeProfit`) and `positionSize` must be positive when supplied.
- Exit time cannot be earlier than entry time.
- Closed-trade fields must follow the application's agreed rules.
- P&L currency and calculation source must be consistent.
- Uploaded files must use an allowlisted image type and obey size limits.
- All resource lookups and mutations must enforce user ownership.

## 7. Date and Reporting Rules

- Store timestamps in UTC.
- Use inclusive `from` and exclusive `to` boundaries to avoid overlapping adjacent periods.
- Apply a defined reporting timezone when generating daily, weekly, and monthly summaries.
- Document which day starts a week (for example, Monday) and use that convention consistently.
- Ensure all analytics endpoints use the same metric definitions.

## 8. Security Requirements

- Require authentication for private endpoints.
- Enforce ownership checks in the backend, not only in the frontend.
- Rate-limit authentication and upload authorization endpoints.
- Validate and sanitize inputs.
- Do not expose private storage objects through permanent public URLs.
- Keep secrets and provider credentials out of source control.
- Avoid returning password hashes, session secrets, or internal error traces.
- Log security-relevant events without recording credentials or tokens.

## 9. Versioning and Future API Extensions

All current endpoints use `/api/v1`. Breaking changes should be introduced through a planned versioning strategy.

Possible future endpoint groups:
- `/accounts` for multiple trading accounts.
- `/strategies` for reusable strategy definitions.
- `/tags` for trade labels.
- `/psychology` for discipline and emotion tracking.
- `/ai/reviews` for AI-assisted summaries.
- `/integrations` for broker or platform imports.

These endpoints are not part of the MVP contract.
