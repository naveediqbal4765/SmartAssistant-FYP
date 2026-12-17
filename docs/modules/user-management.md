# User Management (Profile) Module

## Module Overview

The User Management module (implemented as the **Profile** module) covers authenticated user identity management beyond login: editable profile fields, privacy toggles, emergency contacts, senior–caregiver relationship display and management, activity logging, Digital Health Vault (document storage via Cloudinary), account deletion, and role-specific read-only views (caregiver viewing linked senior, senior viewing nearby volunteer profiles).

**Business goals:**

- Self-service profile maintenance for all roles
- Caregiver–senior relationship visibility and management
- Emergency contact storage for seniors
- Privacy preference storage (enforcement is partial — see limitations)
- Document vault for health records
- Audit trail via activity logs

**Supported users:** All authenticated roles (`elder`, `volunteer`, `caregiver`) with role-specific capabilities.

**Major workflows:**

1. Profile load and save
2. Senior ↔ caregiver linking (initiated at auth registration; managed in Profile)
3. Caregiver read-only view of linked senior profile and vault
4. Emergency contact CRUD
5. Privacy settings update
6. Document vault upload/list/delete
7. Volunteer public profile (senior, proximity-gated)
8. Account deletion with cascade cleanup

**Active entry point:** `server/src/app.js` mounts `/api/user` → `server/src/modules/profile/profile.routes.js`.

**Note:** Legacy duplicate routes exist in `server/routes/user.js` but are **not mounted** by the current application.

---

## Folder Structure

### Backend

```
server/src/modules/profile/
├── profile.routes.js      # Express router + multer upload config
├── profile.controller.js  # HTTP handlers (delegates to services)
└── profile.service.js     # Core profile/vault/contact/privacy logic

server/models/
├── User.js                # Canonical User schema
├── Document.js            # Vault document model
└── ActivityLog.js         # Audit trail

server/src/shared/
├── models/                # Re-exports of above models
├── jwt/authMiddleware.js
├── links/seniorCaregiverLink.js
├── links/userLinks.js
└── cloudinary.js

server/src/modules/auth/           # Caregiver linking at registration
server/src/modules/location/       # Location update (PUT /api/user/location)
```

### Frontend

```
client/src/pages/
├── Profile.jsx
├── PrivacySettings.jsx
├── DocumentVault.jsx
├── ActivityLogs.jsx
├── VolunteerProfileView.jsx
└── dashboard/
    ├── dashboardRoleConfig.jsx
    ├── DashboardHome.jsx
    └── DashboardPanels.jsx

client/src/features/
├── health/vault/HealthVaultPage.jsx   # Thin wrapper → DocumentVault
└── location/                          # Location UI on Profile
    ├── LocationStatusCard.jsx
    ├── NearbyVolunteers.jsx
    ├── useLocationUpdater.js
    └── useAutoLocationSync.js
```

---

## File Inventory

### Backend

| File | Purpose | Key Exports |
|------|---------|-------------|
| `profile.routes.js` | Route definitions + multer Cloudinary config | `router` |
| `profile.controller.js` | HTTP layer | 16 handler functions |
| `profile.service.js` | Business rules | Same handlers minus `updateLocation` delegation |
| `seniorCaregiverLink.js` | Link code generation/lookup | `findSeniorByLinkCode`, `refreshSeniorCaregiverLinkCode`, etc. |
| `userLinks.js` | Relationship cleanup | `unlinkUserRelationships`, `normalizeUserDocuments` |
| `location.service.js` | Location update + socket emit | `updateUserLocation` |

### Frontend

| File | Purpose | API Endpoints Used |
|------|---------|-------------------|
| `Profile.jsx` | Full profile CRUD, contacts, caregiver link UI, location | `/api/user/profile`, `/api/auth/senior/caregiver-link-code` |
| `PrivacySettings.jsx` | Five privacy toggles | GET/PUT `/api/user/privacy` |
| `DocumentVault.jsx` | Vault list/upload/delete/view | `/api/user/documents` |
| `ActivityLogs.jsx` | Activity history | GET `/api/user/activities` |
| `VolunteerProfileView.jsx` | Public volunteer profile | GET `/api/user/volunteers/:id` |
| `HealthVaultPage.jsx` | Route wrapper for DocumentVault | — |
| `AppHeader.jsx` | Profile menu link | — |

---

## Database Models

### User (`server/models/User.js`)

See Authentication module documentation for full field list. Profile-relevant fields:

| Field group | Fields |
|-------------|--------|
| Profile | `name`, `phone`, `address`, `dateOfBirth` |
| Emergency | `emergencyContacts[]` — `{ name, phone, relation, priority }` |
| Privacy | `privacySettings` — five boolean toggles |
| Location | GeoJSON Point with `lastUpdated` |
| Caregiver link | `caregiverLinkCode.code`, `linkedSeniorId`, `linkedCaregivers[]` |
| Presence | `isOnline`, `lastSeenAt` |

**Note:** `profile.service.js` selects `avatar` / `profilePicture` for volunteer profiles, but these fields are **not defined** on the User schema.

### Document (`server/models/Document.js`)

| Field | Type | Notes |
|-------|------|-------|
| `userId` | ObjectId → User | Owner (senior) |
| `title` | String | Required |
| `type` | enum | `prescription`, `report`, `id_card`, `insurance`, `other` |
| `fileName`, `fileUrl` | String | Cloudinary URLs |
| `notes` | String | |
| `createdAt` | Date | |

**Index:** `{ userId, createdAt }`

### ActivityLog (`server/models/ActivityLog.js`)

| Field | Type |
|-------|------|
| `userId` | ObjectId → User |
| `action` | enum |
| `details` | String |
| `ipAddress` | String |
| `createdAt` | Date |

**Gap:** Service logs `caregiver_unlinked` and `linked_senior_profile_view`, which are **not** in the enum — entries are dropped silently.

---

## API Endpoints

**Base:** `/api/user` — all routes require JWT auth.

| Method | Path | Handler | Role / Access |
|--------|------|---------|---------------|
| GET | `/profile` | `getProfile` | Any user; returns linked senior/caregivers by role |
| GET | `/profile/:userId` | `getLinkedSeniorProfile` | Caregiver only; `userId` must equal `linkedSeniorId` |
| GET | `/volunteers/:volunteerId` | `getPublicVolunteerProfile` | Elder only; volunteer within 10 km |
| PUT | `/profile` | `updateProfile` | Updates `name`, `phone`, `address`, `dateOfBirth` |
| PUT | `/location` | `updateLocation` | Delegates to location service; emits socket for elders |
| GET | `/privacy` | `getPrivacy` | Returns `privacySettings` |
| PUT | `/privacy` | `updatePrivacy` | Replaces all five privacy booleans |
| GET | `/contacts` | `getContacts` | Returns `emergencyContacts` |
| POST | `/contacts` | `addContact` | Requires `name`, `phone` |
| DELETE | `/contacts/:id` | `deleteContact` | Removes subdocument by `_id` |
| DELETE | `/caregiver/:caregiverId` | `unlinkCaregiver` | **Elder only** |
| GET | `/activities` | `getActivities` | Query `limit` (default 50) |
| GET | `/documents` | `getDocuments` | Elder's own vault |
| GET | `/documents/:targetUserId` | `getDocuments` | Elder self or caregiver read-only |
| POST | `/documents` | `uploadDocument` | Multipart; owner only |
| DELETE | `/documents/:id` | `deleteDocument` | Owner only; deletes Cloudinary file |
| DELETE | `/account` | `deleteAccount` | Permanent deletion cascade |

### Related endpoints (auth module)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/auth/senior/caregiver-link-code` | Elder fetches link code |
| POST | `/api/auth/senior/caregiver-link-code/regenerate` | Elder regenerates code |

### Location (separate module)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/location/nearby-volunteers` | Geo query for map |

---

## Services

### `profile.service.js`

| Function | Behavior |
|----------|----------|
| `getProfile` | Loads linked senior (caregiver) or linked caregivers (elder) |
| `getLinkedSeniorProfile` | Read-only senior snapshot for matched caregiver |
| `getPublicVolunteerProfile` | Haversine distance ≤ 10 km; task statistics |
| `resolveVaultSubject` | Access control for document vault |
| `deleteAccount` | Unlinks relationships, deletes Cloudinary files, Documents, ActivityLogs, Tasks, User |
| `logActivity` | Writes ActivityLog entries (swallows enum mismatches) |

### `seniorCaregiverLink.js`

- 6-digit numeric codes; `findSeniorByLinkCode` requires `role: elder`, `isVerified: true`
- Codes are **permanent until manually regenerated**
- `linkCaregiverToSenior` sets bidirectional link fields

### `userLinks.js`

- **`unlinkUserRelationships`:** Used on account deletion
- **`normalizeUserDocuments`:** Runs on DB connect — ensures link arrays exist

### `location.service.js` (profile integration)

- `PUT /api/user/location` updates GeoJSON
- For elders, calls `emitSeniorLocationUpdated` → WebSocket `SENIOR_LOCATION_UPDATED`

---

## Frontend Architecture

### Routing (`App.jsx`)

| Route | Component |
|-------|-----------|
| `/profile` | `Profile` |
| `/profile/:profileUserId` | `Profile` (caregiver linked-senior view) |
| `/privacy` | `PrivacySettings` |
| `/activity-logs` | `ActivityLogs` |
| `/documents` | Redirect → `/health/vault` |
| `/health/vault` | `HealthVaultPage` → `DocumentVault` |
| `/health/vault/:targetUserId` | Caregiver read-only vault |
| `/volunteers/:volunteerId` | `VolunteerProfileView` |

### State management

- Token and user cached in `localStorage`
- No dedicated profile context or Redux store
- Profile save syncs `localStorage.user`
- `Profile.jsx` handles 401 by clearing storage and redirecting to login

### API consumption

No dedicated profile API module — pages call `axios` directly with hardcoded `http://localhost:5000`.

**Exception:** `taskApi.js` exports `fetchCurrentUserProfile()` → `GET /api/user/profile`.

---

## User Workflows

### Profile load and save

```
Profile.jsx → GET /api/user/profile
  → Display fields + linked relations
  → User edits → PUT /api/user/profile
  → Sync localStorage.user
```

### Senior ↔ Caregiver linking

```
Senior registers (auth) → link code generated
Caregiver registers with code (auth) → linkedSeniorId set
Senior Profile → view/regenerate code via /api/auth endpoints
Senior Profile → unlink caregiver via DELETE /api/user/caregiver/:id
Caregiver Profile → click linked senior card → /profile/:seniorId (read-only)
```

### Digital Health Vault

```
Senior: /health/vault → GET/POST/DELETE /api/user/documents
Caregiver: /health/vault/:seniorId → GET /api/user/documents/:targetUserId (read-only)
Upload: multipart to Cloudinary folder smart-assistant/chat/documents, max 5 MB
```

### Account deletion

```
Profile → triple confirmation
  → DELETE /api/user/account
  → Cascade: unlink, purge documents, activity logs, tasks, user
  → Clear localStorage → redirect login
```

### Volunteer public profile

```
Senior map (NearbyVolunteers) → click marker → /volunteers/:id
Server validates elder role, distance ≤ 10 km
Returns limited public fields + task statistics
```

---

## Realtime Architecture

The profile module has **no direct WebSocket handlers**.

| Event | Trigger | Consumers |
|-------|---------|-----------|
| `SENIOR_LOCATION_UPDATED` | Elder updates location via `PUT /api/user/location` | Senior + linked caregivers |

Profile/contact/privacy/document changes are **REST-only**.

---

## Module Dependencies

| From profile | Depends on |
|--------------|------------|
| `profile.routes.js` | `auth` middleware, `cloudinary`, `profile.controller` |
| `profile.service.js` | `User`, `ActivityLog`, `Document`, `Task`, `userLinks`, `cloudinary` |
| `auth.service.js` | `seniorCaregiverLink` (linking at registration) |
| Frontend location | `useLocationUpdater`, `useAutoLocationSync` → `PUT /api/user/location` |

### External services

- **MongoDB** — persistence
- **Cloudinary** — document storage (`CLOUDINARY_*` env vars)
- **Email** — senior welcome link code

---

## Permissions & Roles

| Action | Elder | Volunteer | Caregiver |
|--------|-------|-----------|-----------|
| Edit own profile | Yes | Yes | Yes |
| Emergency contacts CRUD | Yes | Yes* | Yes* |
| Privacy settings | Yes | Yes | Yes |
| View own activity logs | Yes | Yes | Yes |
| Upload/delete own documents | Yes | No UI | No UI |
| View linked senior profile | — | — | Yes (matched ID, read-only) |
| View senior vault | — | — | Read-only if linked |
| Unlink caregiver | Yes | — | — |
| View/regenerate caregiver code | Yes | — | — |
| View volunteer public profile | Yes (≤10 km) | — | — |
| Delete own account | Yes | Yes | Yes |

\*No backend role restriction on contact routes.

**Privacy settings:** Stored but **not enforced** when serving data to other modules.

---

## Dashboard Integrations

| Integration | Location | Behavior |
|-------------|----------|------------|
| Senior vault tile | `dashboardRoleConfig.jsx` | "Digital Health Vault" → `/health/vault/{ownId}` |
| Caregiver alert center | `DashboardPanels.jsx` | `CaregiverHealthVaultCard` — document count, navigates to vault |
| Caregiver linked senior | `Dashboard.jsx` | `GET /api/user/profile` on load; `SENIOR_LOCATION_UPDATED` socket |
| App header | `AppHeader.jsx` | Profile menu → `/profile` |
| Nearby volunteers | `NearbyVolunteers.jsx` | Navigates to `/volunteers/:id` |

---

## Known Extension Points

| Layer | How to extend |
|-------|---------------|
| Business rules | Add functions to `profile.service.js` |
| Caregiver linking | Extend `seniorCaregiverLink.js` |
| Privacy enforcement | Filter fields in consumers based on `privacySettings` |
| User schema | Add fields to `server/models/User.js` (e.g. `avatar`) |
| Frontend API layer | Introduce `features/profile/profileApi.js` (currently absent) |
| Activity auditing | Extend ActivityLog enum + `logActivity` calls |
| Vault | `/api/health/vault` stub intended to wrap document flow later |

---

## Architecture Summary

### Current capabilities

- JWT-protected CRUD for core profile fields
- Role-aware linked senior/caregiver relationship display and management
- 6-digit caregiver invitation codes (permanent until regenerated)
- Emergency contact management with priority ordering
- Privacy preference storage (5 toggles)
- Activity audit trail
- Digital Health Vault with Cloudinary storage and caregiver read-only access
- Public volunteer profile with proximity gate (10 km)
- Account deletion with relationship cleanup and data purge
- Location update with realtime caregiver notifications

### Limitations

1. **Legacy duplication** — `server/routes/user.js` not mounted but may drift
2. **Privacy not enforced** downstream
3. **ActivityLog enum mismatch** — some actions silently dropped
4. **Caregiver code UI shows expiry** but backend has no expiry (permanent codes)
5. **Upload MIME mismatch** — frontend accepts `.docx`; backend filter may reject
6. **Volunteer avatar fields** queried but not on schema
7. **No profile API abstraction** on frontend — hardcoded localhost URLs
8. **Caregiver cannot upload** on behalf of senior (by design)
9. **Health module vault route** (`/api/health/vault`) is placeholder; actual CRUD is under `/api/user/documents`

### Important files

- `server/src/modules/profile/profile.service.js` — core business logic
- `server/models/User.js` — canonical user schema
- `server/models/Document.js` — vault persistence
- `server/src/shared/links/seniorCaregiverLink.js` — caregiver linking
- `client/src/pages/Profile.jsx` — primary profile UI
- `client/src/pages/DocumentVault.jsx` — vault UI

### Recommended starting points for future developers

1. **Create `profileApi.js`** on frontend before adding new profile features
2. **Enforce privacy settings** in volunteer profile and caregiver senior view
3. **Extend ActivityLog enum** before adding new audit actions
4. **Add avatar support** — extend User schema + profile service + Profile UI together
