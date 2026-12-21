# ShadowBoard Authentication API

Base path: `/api/auth`. All bodies are JSON. Every response uses one envelope:

```json
{ "success": true, "data": { } }
```

```json
{
  "success": false,
  "error": { "code": "ERROR_CODE", "message": "Human readable", "details": [{ "field": "email", "message": "..." }], "requestId": "uuid" }
}
```

`details` is present only on `VALIDATION_ERROR`. Every response carries an `X-Request-Id` header.

## Token model

| Token | Format | Lifetime | Transport | Storage |
| --- | --- | --- | --- | --- |
| Access token | HS256 JWT (`sub`, `role`, `jti`, `iss`, `aud`, `iat`, `exp`) | `ACCESS_TOKEN_TTL_SECONDS` (default 15 min) | `Authorization: Bearer <token>` | Browser memory only |
| Refresh token | 48 random bytes, base64url, opaque | `REFRESH_TOKEN_TTL_DAYS` (default 7 days) | `HttpOnly` cookie `sb_refresh`, `Path=/api/auth` | HMAC-SHA256 hash in `refresh_sessions` |

Each login starts a new refresh token family. Each refresh rotates the token in one `BEGIN IMMEDIATE` transaction: the old session is revoked and linked to its replacement. If a rotated token is presented again, the server revokes the entire family (`REFRESH_TOKEN_REUSED`).

Authenticated requests re-read the user from the database. A deactivated account or a changed role takes effect immediately, before the access token expires.

## CSRF model

The refresh cookie is `HttpOnly`, `SameSite=Strict` by default and scoped to `/api/auth`. The two endpoints that act on the cookie (`/refresh`, `/logout`) also require:

- the header `X-CSRF-Protection: 1`. A cross-site page cannot send it without a CORS preflight, which the origin allowlist rejects.
- an `Origin` header, when present, that appears in `CORS_ORIGINS`.

Failures return `403 CSRF_REJECTED`.

## Rate limits

Limits are per IP. Some are also counted per IP and email ("account").

| Endpoint | Limits |
| --- | --- |
| register | 5 / hour / IP |
| login | 20 / 15 min / IP, 5 / 15 min / account |
| verify-email | 20 / 15 min / IP, 10 / 15 min / account |
| resend-verification | 10 / hour / IP, 5 / hour / account, plus a 60 s per-user cooldown |
| refresh | 60 / 15 min / IP |

Exceeded limits return `429 RATE_LIMITED` with a `Retry-After` header.

---

## POST /api/auth/register

```json
{ "name": "John Doe", "email": "john@example.com", "password": "StrongPassword123" }
```

Password: 12–128 characters, with at least one uppercase letter, one lowercase letter and one digit. Unknown fields such as `role` are rejected with `400 VALIDATION_ERROR`. New accounts are always `USER`.

`202 Accepted`. The response is identical whether or not the email is already registered. An existing account receives an "account already exists" notice by email instead.

```json
{
  "success": true,
  "data": {
    "message": "Registration received. If the email address can be used, a verification email has been sent.",
    "email": "john@example.com"
  }
}
```

The verification email contains both a link (`APP_URL/verify-email?token=...`, default 24 h) and a 6-digit code (default 10 min, 5 attempts). No session is created.

## POST /api/auth/verify-email

Token form:

```json
{ "token": "verification-token-from-link" }
```

OTP form:

```json
{ "email": "john@example.com", "otp": "123456" }
```

`200 OK`

```json
{ "success": true, "data": { "message": "Email verified. You can now sign in.", "verified": true } }
```

Errors (`400`):

| Code | When |
| --- | --- |
| `INVALID_VERIFICATION_TOKEN` | Unknown token, or token superseded by a resend |
| `VERIFICATION_TOKEN_EXPIRED` | Token past its expiry |
| `VERIFICATION_TOKEN_USED` | Token already consumed |
| `INVALID_OTP` | Wrong, expired, consumed or locked code, or an unknown email. These cases share one code so the response does not reveal whether an account exists. |

## POST /api/auth/resend-verification

```json
{ "email": "john@example.com" }
```

`202 Accepted`, always with the same body:

```json
{
  "success": true,
  "data": { "message": "If an account with that email exists and still needs verification, a new verification email has been sent." }
}
```

A resend invalidates all outstanding verification tokens and OTP challenges. During the cooldown no email is sent.

## POST /api/auth/login

```json
{ "email": "john@example.com", "password": "StrongPassword123" }
```

`200 OK` and a `Set-Cookie: sb_refresh=...; Path=/api/auth; HttpOnly; SameSite=Strict[; Secure]` header.

```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "tokenType": "Bearer",
    "expiresIn": 900,
    "user": { "id": "uuid", "name": "John Doe", "email": "john@example.com", "role": "USER", "isEmailVerified": true }
  }
}
```

| Status | Code | When |
| --- | --- | --- |
| 401 | `INVALID_CREDENTIALS` | Unknown email or wrong password (same message, equalized timing) |
| 403 | `ACCOUNT_DISABLED` | Correct password, `is_active = 0` |
| 403 | `EMAIL_NOT_VERIFIED` | Correct password, email not verified |

## POST /api/auth/refresh

Headers: the `sb_refresh` cookie and `X-CSRF-Protection: 1`. No body.

`200 OK` with a rotated cookie:

```json
{ "success": true, "data": { "accessToken": "eyJ...", "tokenType": "Bearer", "expiresIn": 900 } }
```

`401` codes: `REFRESH_TOKEN_MISSING`, `REFRESH_TOKEN_INVALID`, `REFRESH_TOKEN_EXPIRED`, `REFRESH_TOKEN_REVOKED`, `REFRESH_TOKEN_REUSED`. Every `401` also clears the cookie.

## POST /api/auth/logout

Headers: `X-CSRF-Protection: 1`. The cookie is optional. The call is idempotent: it revokes the current session and clears the cookie.

```json
{ "success": true, "data": { "message": "Logged out" } }
```

## POST /api/auth/logout-all

Headers: `Authorization: Bearer <accessToken>`. Revokes every active refresh session of the user.

```json
{ "success": true, "data": { "message": "Logged out of all sessions", "revokedSessions": 3 } }
```

## GET /api/auth/me

Headers: `Authorization: Bearer <accessToken>`.

```json
{
  "success": true,
  "data": { "id": "uuid", "name": "John Doe", "email": "john@example.com", "role": "USER", "isEmailVerified": true }
}
```

`401` codes: `TOKEN_MISSING`, `TOKEN_INVALID`, `TOKEN_EXPIRED`.

## Supporting endpoints

| Method | Path | Access |
| --- | --- | --- |
| GET | `/api/system/health` | Public |
| GET | `/api/system/admin/overview` | `ADMIN` only (`403 FORBIDDEN` for `USER`) |

```json
{ "success": true, "data": { "users": { "total": 12, "admins": 1, "verified": 10, "active": 12 } } }
```

## Admin accounts

Admins are never created through the API. To create one with the seed script:

```bash
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='AdminPassword123' npm run seed:admin
```

To promote an existing user:

```bash
ADMIN_EMAIL=user@example.com ADMIN_PASSWORD='AnyValidPassword1' npm run seed:admin -- --promote
```

## Deployment notes

- **Same-site deployment** (recommended): serve the SPA and API from one site, or proxy `/api` as Vite does in development. Keep `COOKIE_SAMESITE=strict`.
- **Cross-site deployment**: SPA and API on different registrable domains. Set `COOKIE_SAMESITE=none`, which requires `COOKIE_SECURE=true`, and list the SPA origin in `CORS_ORIGINS`.
- **Behind a reverse proxy**: set `TRUST_PROXY=true` so rate limits use the client IP.
- **Production**: the backend refuses to start with `COOKIE_SECURE=false`, `EMAIL_TRANSPORT=memory`, or identical JWT and hash secrets.
