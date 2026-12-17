# Authentication Module

## Module Overview

The Authentication module is the identity and access foundation for the Smart Senior Assistant application. It handles user registration, email OTP verification, JWT-based sessions, password reset, OAuth sign-in (Google and Facebook), and senior–caregiver linking via permanent 6-digit invitation codes.

**Business goals:**

- Secure multi-role onboarding (senior, volunteer, caregiver)
- Verified email before full access
- Persistent caregiver–senior relationships established at registration
- Stateless API authentication shared across all feature modules

**Supported users:**

| Role | Backend value | Description |
|------|---------------|-------------|
| Senior | `elder` | Primary app user; receives caregiver link code |
| Volunteer | `volunteer` | Helps seniors with tasks |
| Caregiver | `caregiver` | Linked to a verified senior via link code |

**Major workflows:**

1. Register → OTP verify → JWT login
2. Login (blocked if `isVerified === false`)
3. Forgot password → reset OTP → reset token → new password
4. OAuth (Google/Facebook) → auto-create/link user → redirect with JWT
5. Caregiver registration with senior link code (senior must be verified first)
6. Senior caregiver code generation, view, and regenerate when authenticated

**Active entry point:** `server/src/app.js` mounts `/api/auth` → `server/src/modules/auth/auth.routes.js`.

**Note:** Legacy duplicate files exist under `server/routes/auth.js` and `server/controllers/authController.js` but are **not mounted** by the current application.

---

## Folder Structure

### Backend

```
server/src/modules/auth/
├── auth.routes.js       # Express router; all auth HTTP + OAuth routes
├── auth.controller.js   # Thin HTTP layer; delegates to service
├── auth.service.js      # Business logic: hashing, JWT, OTP, linking, OAuth
├── auth.validation.js   # Input normalization and validation helpers
└── user.model.js        # Re-export boundary for User schema

server/src/shared/jwt/
└── authMiddleware.js    # Bearer JWT verification; loads req.user

server/src/middleware/
└── auth.js              # Re-exports authMiddleware

server/src/config/
└── passport.js          # Google + Facebook Passport strategies

server/src/shared/
├── email/sendEmail.js
├── links/seniorCaregiverLink.js
└── models/User.js       # Re-exports server/models/User.js

server/models/
├── User.js              # Canonical Mongoose User schema
└── ActivityLog.js       # Login audit trail
```

### Frontend

```
client/src/pages/
├── Login.jsx            # Combined login + register UI, OAuth links, OTP handoff
├── VerifyOtp.jsx        # Registration OTP verification (embedded in Login flow)
├── ForgotPassword.jsx   # 3-step password reset
├── SocialLoginHandler.jsx  # OAuth callback: parse URL params, store session
└── Register.jsx         # Standalone register page — NOT routed in App.jsx

client/src/
└── App.jsx              # Auth state, PrivateRoute, route guards
```

There is **no dedicated auth service, hook, or context**. API calls use inline `axios`/`fetch` with hardcoded `http://localhost:5000`.

---

## File Inventory

### Backend

| File | Purpose | Key Exports |
|------|---------|-------------|
| `auth.routes.js` | Mounts all auth HTTP and OAuth routes | `router` |
| `auth.controller.js` | HTTP handlers; delegates to service | `register`, `login`, `verifyOTP`, `resendOTP`, `forgotPassword`, `verifyResetOTP`, `resetPassword`, `getCaregiverLinkCode`, `regenerateCaregiverLinkCode`, `handleOAuthCallback` |
| `auth.service.js` | Core auth business logic | Same handlers + `buildOAuthRedirectUrl` |
| `auth.validation.js` | Input validation | `normalizeEmail`, `normalizeRole`, `validateRegisterInput`, `validateVerifyOtpInput`, `validateLoginInput`, `validateEmailInput`, `validateResetPasswordInput` |
| `user.model.js` | Module import boundary | `User` model |
| `authMiddleware.js` | JWT verification middleware | `auth` (default) |
| `passport.js` | OAuth strategies | Google/Facebook Passport config |
| `sendEmail.js` | Email delivery | `sendOTPEmail`, `sendResetOTPEmail`, `sendSeniorWelcomeLinkEmail` |
| `seniorCaregiverLink.js` | Caregiver link codes | `findSeniorByLinkCode`, `refreshSeniorCaregiverLinkCode`, `ensureSeniorCaregiverLinkCode`, `linkCaregiverToSenior` |

### Frontend

| File | Purpose | Used By |
|------|---------|---------|
| `Login.jsx` | Login, register, OAuth entry | `/login` route |
| `VerifyOtp.jsx` | OTP verification UI | Embedded in Login |
| `ForgotPassword.jsx` | Password reset flow | `/forgot-password` |
| `SocialLoginHandler.jsx` | OAuth token capture | `/social-login` |
| `App.jsx` | `PrivateRoute`, session bootstrap, logout | All protected routes |
| `Profile.jsx` | Caregiver link code fetch/regenerate | Auth endpoints |

---

## Database Models

### User (`server/models/User.js`)

Re-exported via `server/src/shared/models/User.js` and `server/src/modules/auth/user.model.js`.

| Field group | Fields |
|-------------|--------|
| Identity | `name`, `email` (unique), `password`, `role` enum: `elder`, `volunteer`, `caregiver` |
| Profile | `phone`, `address`, `dateOfBirth` |
| Emergency | `emergencyContacts[]` — `{ name, phone, relation, priority }` |
| Privacy | `privacySettings` — five boolean toggles |
| Location | GeoJSON `Point`: `coordinates [lng, lat]`, `lastUpdated` |
| Auth/OTP | `isVerified`, `otp`, `resetOtp`, `resetVerified` |
| OAuth | `googleId`, `facebookId` |
| Caregiver link | `caregiverLinkCode.code`, `linkedSeniorId`, `linkedCaregivers[]` |
| Presence | `isOnline`, `lastSeenAt` |
| Other | `hiddenHistoryTaskIds[]`, `createdAt` |

**Indexes:** `location` (2dsphere), `{ role, 'caregiverLinkCode.code' }`, `linkedSeniorId`.

### ActivityLog (`server/models/ActivityLog.js`)

| Field | Type |
|-------|------|
| `userId` | ObjectId → User |
| `action` | enum (see below) |
| `details` | String |
| `ipAddress` | String |
| `createdAt` | Date |

**Allowed actions:** `login`, `logout`, `profile_view`, `profile_update`, `privacy_update`, `contact_added`, `contact_deleted`, `document_uploaded`, `document_deleted`, `task_requested`, `task_completed`, `medication_added`, `volunteer_profile_view`.

Auth login writes `action: 'login'`.

---

## API Endpoints

**Base path:** `/api/auth`

| Method | Endpoint | Controller | Auth | Purpose |
|--------|----------|------------|------|---------|
| POST | `/register` | `register` | None | Create user, send OTP, link caregiver if code provided |
| POST | `/verify-otp` | `verifyOTP` | None | Verify registration OTP; return JWT + user |
| POST | `/login` | `login` | None | Email/password login; return JWT + user (+ linkedSenior for caregivers) |
| POST | `/resend-otp` | `resendOTP` | None | Resend registration OTP |
| POST | `/forgot-password` | `forgotPassword` | None | Send password reset OTP |
| POST | `/verify-reset-otp` | `verifyResetOTP` | None | Verify reset OTP; return short-lived `resetToken` JWT |
| POST | `/reset-password` | `resetPassword` | None | Set new password using `resetToken` |
| GET | `/senior/caregiver-link-code` | `getCaregiverLinkCode` | JWT | Get senior's invitation code (elder only) |
| POST | `/senior/caregiver-link-code/regenerate` | `regenerateCaregiverLinkCode` | JWT | Regenerate code + email (elder only) |
| GET | `/google` | Passport | Session | Start Google OAuth |
| GET | `/google/callback` | Passport → `handleOAuthCallback` | Session | OAuth callback → redirect to frontend |
| GET | `/facebook` | Passport | Session | Start Facebook OAuth |
| GET | `/facebook/callback` | Passport → `handleOAuthCallback` | Session | OAuth callback → redirect |
| GET | `/test` | inline | None | Health/list routes |

**JWT details:**

- Login/verify OTP: `{ userId, id, role }`, expires **7 days**, secret `process.env.JWT_SECRET || 'smart-senior-secret-2026'`
- Reset token: `{ email, purpose: 'password-reset' }`, expires **10 minutes**

**Auth middleware:** reads `Authorization: Bearer <token>`, verifies JWT, loads full User document into `req.user`. Does **not** re-check `isVerified`.

---

## Services

### `auth.service.js`

| Function | Behavior |
|----------|----------|
| `register` | Validates role; rejects duplicate email; caregiver requires valid link code; bcrypt hash; 6-digit OTP (10 min); elder gets link code; links caregiver to senior's `linkedCaregivers`; sends OTP email |
| `verifyOTP` | Marks `isVerified`, clears OTP, returns JWT |
| `login` | Rejects unverified users; bcrypt compare; logs ActivityLog; returns linked senior snapshot for caregivers |
| `resendOTP` | New OTP if not yet verified |
| `forgotPassword` | Sets `resetOtp`, clears `resetVerified` |
| `verifyResetOTP` | Sets `resetVerified`, returns reset JWT |
| `resetPassword` | Verifies reset JWT purpose; requires `resetVerified`; updates password |
| `getCaregiverLinkCode` / `regenerateCaregiverLinkCode` | Elder-only (403 otherwise) |
| `buildOAuthRedirectUrl` | Signs JWT, redirects to frontend `/social-login?token=...&user=...` |

### `seniorCaregiverLink.js`

| Export | Behavior |
|--------|----------|
| `findSeniorByLinkCode` | Match 6-digit code on verified elder |
| `refreshSeniorCaregiverLinkCode` | New code + welcome email |
| `ensureSeniorCaregiverLinkCode` | Create if missing |
| `linkCaregiverToSenior` | Sets caregiver link fields |

### `passport.js`

- **Google:** find by email or create with `role: 'elder'`, `isVerified: true`, random password
- **Facebook:** same; synthetic email `{profile.id}@facebook.user` if no email
- OAuth users always default to **elder**; no caregiver/volunteer OAuth path

---

## Frontend Architecture

### Routing (`App.jsx`)

| Route | Component | Guard |
|-------|-----------|-------|
| `/login` | `Login` | Redirects to `/dashboard` if authenticated |
| `/forgot-password` | `ForgotPassword` | Public |
| `/social-login` | `SocialLoginHandler` | Public (no PrivateRoute) |
| All feature routes | Various | `PrivateRoute` — requires `token` + `user` in localStorage |

### Token storage

| Key | Storage | Contents |
|-----|---------|----------|
| `token` | `localStorage` | JWT string |
| `user` | `localStorage` | JSON user object |
| `navigation:authEntry` | `sessionStorage` | Page transition animation flag |

**Logout:** removes `token` and `user`, disconnects chat socket.

### API consumption pattern

No shared auth client. Every feature module reads:

```javascript
Authorization: `Bearer ${localStorage.getItem('token') || ''}`
```

Files using this pattern include `taskApi.js`, `chatApi.js`, `medicationApi.js`, `notificationApi.js`, `wellnessService.js`, and others.

### Components

| Component | Role |
|-----------|------|
| `AppShell.jsx` | Wraps protected pages; receives `role`, `onLogout` |
| `AppHeader.jsx` | Role label; logout button |
| `Profile.jsx` | Caregiver link code fetch/regenerate via auth endpoints |

---

## User Workflows

### Registration + verification

```
User fills register form (role, optional seniorLinkCode)
  → POST /api/auth/register
  → User created (isVerified=false, otp sent)
  → VerifyOtp UI shown
  → POST /api/auth/verify-otp
  → isVerified=true, JWT returned
  → localStorage updated → navigate /dashboard
```

### Login

```
POST /api/auth/login
  → If unverified: show OTP flow (requiresVerification)
  → Else: store token/user → /dashboard
  → Caregiver receives linkedSenior snapshot in response
```

### Password reset

```
/forgot-password
  → POST /forgot-password (email)
  → POST /verify-reset-otp (OTP)
  → POST /reset-password (resetToken + new password)
  → Redirect to login
```

### OAuth

```
Click Google/Facebook on login page
  → Backend Passport flow
  → Redirect /social-login?token=...&user=...
  → SocialLoginHandler stores session
  → Navigate /dashboard
```

### Caregiver linking

```
Senior registers as elder → link code generated + emailed
Senior verifies OTP (required before code is usable)
Caregiver registers with 6-digit code
  → linkedSeniorId set; senior.linkedCaregivers updated
Senior can view/regenerate code in Profile
```

---

## Realtime Architecture

The Auth module itself has **no WebSocket or realtime code**.

Post-auth realtime uses the same JWT:

| Mechanism | File | Auth |
|-----------|------|------|
| Socket.IO | `client/src/features/communication/chat/services/socket.js` | `auth: { token }` from localStorage |
| Socket middleware | `server/src/modules/communication/sockets/socket.auth.js` | JWT verify |
| Presence | `communication.socket.js` | `user:presence:active/inactive`, `user:online/offline` |

`App.jsx` emits presence on `document.visibilitychange` when authenticated.

---

## Module Dependencies

### Backend imports (auth module)

| Dependency | Use |
|------------|-----|
| `bcryptjs` | Password hashing |
| `jsonwebtoken` | JWT sign/verify |
| `express` | Router |
| `passport` | OAuth |
| `User` model | Persistence |
| `ActivityLog` | Login audit |
| `sendEmail` | OTP/link emails |
| `seniorCaregiverLink` | Caregiver codes |
| `authMiddleware` | Protected routes |

### App-level (`app.js`)

- `express-session` + `passport` initialized before auth routes
- CORS: `http://localhost:5173`, `credentials: true`

### Downstream consumers

All modules using `auth` middleware: profile, location, tasks, reminders, health, wellness, communication, emergency.

---

## Permissions & Roles

### Role enum

`elder` | `volunteer` | `caregiver`

Frontend dashboard normalizes `elder` → `senior` via `normalizeDashboardRole()`.

### Auth-module role gates

| Action | Allowed roles |
|--------|---------------|
| View/regenerate caregiver link code | `elder` only |
| Caregiver registration | Requires valid senior link code |
| OAuth auto-registration | Always `elder` |

**No centralized RBAC middleware** — role checks are per-service/route in downstream modules.

---

## Dashboard Integrations

| Integration | Location | Auth tie-in |
|-------------|----------|-------------|
| Role-based dashboard config | `dashboardRoleConfig.jsx` | Uses `role` from JWT user in localStorage |
| Caregiver linked senior | `Dashboard.jsx` | `GET /api/user/profile` with Bearer token |
| Profile caregiver code UI | `Profile.jsx` | Auth endpoints for code get/regenerate |
| App shell/header | `AppShell`, `AppHeader` | Role label, logout |

---

## Known Extension Points

| Area | How to extend |
|------|---------------|
| New role | Add to `VALID_ROLES` in `auth.validation.js`, User schema enum, frontend Login role buttons, `dashboardRoleConfig.jsx` |
| New auth endpoint | Add service function → controller → route in `auth.routes.js` |
| Stricter JWT middleware | Extend `authMiddleware.js` (e.g. check `isVerified`, role allowlist) |
| New OAuth provider | Add Passport strategy in `passport.js` + routes + frontend link |
| Frontend auth layer | Introduce `authService.js` + optional `AuthContext` (currently absent) |
| Environment URLs | Replace hardcoded `localhost:5000` / `localhost:5173` |
| Password policy | `validateResetPasswordInput` (min 6 chars only today) |
| Session duration | `signUserToken` `expiresIn: '7d'` |

---

## Architecture Summary

### Current capabilities

- Multi-role registration with email OTP verification
- JWT-based API auth (7-day tokens) used across all modules
- Password reset via OTP + short-lived reset JWT
- Google and Facebook OAuth with account linking by email
- Senior–caregiver linking via permanent 6-digit codes with email delivery
- Login activity logging
- Caregiver login returns linked senior snapshot
- Socket.IO auth using same JWT

### Limitations

| Limitation | Detail |
|------------|--------|
| No refresh tokens | Single 7-day JWT; no rotation/revocation |
| JWT middleware ignores `isVerified` | Verified only enforced at login |
| Hardcoded URLs | OAuth redirects, frontend API calls use `localhost` |
| Default JWT secret fallback | `'smart-senior-secret-2026'` if env unset |
| OAuth role fixed to `elder` | No volunteer/caregiver OAuth |
| No dedicated frontend auth service | Duplicated token/header logic |
| `Register.jsx` orphaned | Not in router; wrong role casing |
| Legacy duplicate code | `server/routes/auth.js` may confuse maintainers |
| No rate limiting | OTP/login endpoints unprotected |
| Password rules minimal | Only 6-character minimum |

### Important files

- `server/src/modules/auth/auth.service.js` — core business logic
- `server/src/shared/jwt/authMiddleware.js` — JWT gate used everywhere
- `server/src/shared/links/seniorCaregiverLink.js` — caregiver linking
- `client/src/pages/Login.jsx` — primary auth UI
- `client/src/App.jsx` — route guards and session management

### Recommended starting points for future developers

1. **Add auth service layer on frontend** — consolidate token/header logic before adding new features
2. **Extend `authMiddleware.js`** if stricter session validation is needed
3. **Add new roles** via `auth.validation.js` + User schema + dashboard config in one pass
4. **OAuth expansion** — start in `passport.js` and mirror in `auth.routes.js`
