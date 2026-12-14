# TradeJournal — API Documentation

**API style:** REST  
**Base path:** `/api/v1`  
**Content type:** `application/json` unless an endpoint specifies otherwise  
**Status:** Proposed MVP contract

## 1. Conventions

### Authentication

Protected endpoints require an authenticated user session. The implementation may use secure HTTP-only cookies or bearer tokens. Choose one approach and document its exact configuration before implementation.

The backend must determine the current user from the verified authentication context. Do not accept a client-supplied `userId` as authorization.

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
  "password": "Use-a-strong-password"
}
```

Success: `201 Created`

The server validates the email and password, creates the account, and establishes authentication according to the chosen session strategy.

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
    "email": "trader@example.com"
  }
}
```

## 3. Trade Endpoints

All trade endpoints require authentication and enforce ownership.

### List trades

`GET /trades`

Optional query parameters:
- `from`: inclusive start date/time.
- `to`: exclusive end date/time.
- `outcome`: `OPEN`, `WIN`, `LOSS`, or `BREAKEVEN`.
- `instrument`: instrument symbol.
- `page`: page number, starting at 1.
- `limit`: page size, subject to a server maximum.
- `sort`: supported sort field and direction.

Example:

`GET /api/v1/trades?from=2026-12-01T00:00:00Z&to=2027-01-01T00:00:00Z&page=1&limit=20`

Example response:

```json
{
  "data": [
    {
      "id": "a1a1a1a1-1111-4444-8888-123456789abc",
      "instrument": "XAUUSD",
      "direction": "BUY",
      "entryPrice": "2650.50",
      "exitPrice": "2660.50",
      "outcome": "WIN",
      "pnl": "100.00",
      "entryTime": "2026-12-10T09:30:00Z"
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
  "instrument": "XAUUSD",
  "direction": "BUY",
  "entryPrice": "2650.50",
  "exitPrice": "2660.50",
  "stopLoss": "2645.50",
  "takeProfit": "2665.50",
  "positionSize": "0.10",
  "outcome": "WIN",
  "pnl": "100.00",
  "entryTime": "2026-12-10T09:30:00Z",
  "exitTime": "2026-12-10T10:15:00Z",
  "tradingSession": "LONDON",
  "strategy": "Liquidity Sweep",
  "notes": "Example journal note"
}
```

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
- Entry price must be positive.
- Optional prices and position size must be positive when supplied.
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
