# Health Monitoring Module

## Module Overview

The Health module is a cross-stack feature area for senior care covering **medications**, **appointments**, **drug interaction checking**, **simulated IoT telemetry**, and **Digital Health Vault** (document storage via the Profile module). It is mounted at `/api/health` on the backend and under `/health/*` routes on the frontend.

**Business goals:**

- Medication adherence with scheduled reminders
- Appointment tracking with pre-alert notifications
- Drug safety via category-based interaction rules
- Live vitals display for emergency readiness monitoring
- Secure health document storage

**Supported users:**

| Role | Capabilities |
|------|-------------|
| Senior (`elder`) | Full CRUD on medications and appointments; reminder popups; vault upload |
| Caregiver | Read-only access to linked senior's meds, appointments, vitals, vault |
| Volunteer | Blocked from meds/appointments; can use interaction checker |

**Maturity split:**

| Area | Status |
|------|--------|
| Medications | Production-ready |
| Appointments | Production-ready |
| Drug interactions | Functional (1,000-drug dataset + 24 category rules + optional LLM) |
| Telemetry | Simulated only — no DB persistence, no wearable ingestion |
| Health vault API | Placeholder; actual CRUD is under `/api/user/documents` |

**Mount point:** `server/src/app.js` → `app.use('/api/health', health.routes)`.

**Server bootstrap:** `startTelemetrySimulator()` and `startReminderWorker()` run after DB connect.

---

## Folder Structure

### Backend

```
server/src/modules/health/
├── health.routes.js              # Aggregator router
├── medications/
│   ├── medication.model.js
│   ├── medication.routes.js
│   ├── medication.controller.js
│   └── medication.service.js
├── appointments/
│   ├── appointment.model.js
│   ├── appointment.routes.js
│   ├── appointment.controller.js
│   └── appointment.service.js
├── vault/
│   ├── vault.routes.js
│   ├── vault.controller.js
│   └── vault.service.js          # Status stub only
├── telemetry/
│   ├── telemetry.model.js        # Placeholder schema
│   ├── telemetry.routes.js
│   ├── telemetry.controller.js
│   ├── telemetry.service.js      # Status stub
│   └── telemetry.simulator.js    # Live vitals simulator
└── interactions/
    ├── interaction.routes.js
    ├── interaction.controller.js
    ├── interaction.service.js    # Re-exports service/
    ├── service/interaction.service.js
    ├── rules/interaction.rules.js
    ├── llm/llm.service.js
    └── data/drugs.dataset.json   # 1000 drugs

server/src/modules/reminders/reminder.worker.js   # Uses health models
server/src/modules/profile/profile.service.js     # Actual vault CRUD
server/models/Document.js                         # Vault persistence
```

### Frontend

```
client/src/features/health/
├── components/HealthPlaceholder.jsx
├── medications/
│   ├── MedicationPage.jsx
│   ├── MedicationForm.jsx
│   ├── MedicationList.jsx
│   ├── MedicationReminder.jsx
│   └── medicationApi.js
├── appointments/
│   ├── AppointmentPage.jsx
│   ├── AppointmentCalendar.jsx
│   ├── AppointmentForm.jsx
│   ├── AppointmentList.jsx
│   ├── AppointmentNotification.jsx
│   └── appointmentApi.js
├── interactions/
│   ├── DrugInteractionPage.jsx
│   ├── DrugInteractionChecker.jsx
│   └── interactionApi.js
├── vault/HealthVaultPage.jsx     # Wrapper → DocumentVault
├── telemetry/TelemetryDashboard.jsx
├── iot/
│   ├── components/{IoTDashboard,VitalsCard}.jsx
│   ├── hooks/{useVitalsSource,useRealtimeVitals,useMockVitals}.js
│   └── types/vitals.contract.js
└── reminders/GlobalSeniorReminderPopups.jsx

client/src/pages/DocumentVault.jsx   # Actual vault UI
client/src/pages/dashboard/DashboardPanels.jsx  # Telemetry/reminder cards
```

---

## File Inventory

### Backend — Medications

| File | Purpose | Key Exports |
|------|---------|-------------|
| `medication.model.js` | Mongoose schema | `Medication` |
| `medication.routes.js` | 8 authenticated routes | `router` |
| `medication.controller.js` | HTTP handlers | CRUD + reminder status handlers |
| `medication.service.js` | Schedule validation, occurrence sync, CRUD, socket emits | Service functions |

### Backend — Appointments

| File | Purpose | Key Exports |
|------|---------|-------------|
| `appointment.model.js` | Mongoose schema | `Appointment` |
| `appointment.routes.js` | 6 authenticated routes | `router` |
| `appointment.controller.js` | HTTP handlers | CRUD + dismiss handler |
| `appointment.service.js` | Timezone-aware UTC, reminder lifecycle | Service functions |

### Backend — Interactions

| File | Purpose | Key Exports |
|------|---------|-------------|
| `interaction.service.js` | Drug mapping, pairwise rule lookup, optional LLM | `checkInteractions` |
| `interaction.rules.js` | 24 category-pair rules | Rule definitions |
| `llm.service.js` | Gemini explanation | `explainInteraction` |
| `drugs.dataset.json` | 1,000 drug entries | Static dataset |

### Backend — Telemetry

| File | Purpose | Key Exports |
|------|---------|-------------|
| `telemetry.simulator.js` | Every 7s vitals per elder; emits socket | `startTelemetrySimulator`, `stopTelemetrySimulator` |
| `telemetry.model.js` | Placeholder schema (unused by simulator) | `Telemetry` |
| `telemetry.service.js` | Static status response | `getTelemetryModuleStatus` |

### Frontend

| File | Purpose |
|------|---------|
| `MedicationPage.jsx` | Senior CRUD; caregiver read-only |
| `AppointmentPage.jsx` | Calendar + form + list |
| `DrugInteractionChecker.jsx` | Multi-drug selection + conflict display |
| `IoTDashboard.jsx` | Live vitals page |
| `useVitalsSource.js` | Single swap point for vitals source |
| `useRealtimeVitals.js` | Socket listener for `SENIOR_TELEMETRY_UPDATED` |
| `GlobalSeniorReminderPopups.jsx` | Portal overlays for all reminder types |
| `medicationApi.js` / `appointmentApi.js` / `interactionApi.js` | Axios clients |

---

## Database Models

### Medication

| Field | Type | Notes |
|-------|------|-------|
| `seniorId` | ObjectId → User | Required, indexed |
| `name`, `dosage` | String | Required |
| `frequency`, `time` | String | Legacy/display |
| `scheduleType` | enum | `once_daily`, `multiple_times_daily`, `interval_hours`, `weekly`, `as_needed` |
| `reminderTimes` | [String] | HH:mm times |
| `intervalHours` | Number | 1–24 |
| `daysOfWeek` | [Number] | 0–6 |
| `startDate`, `endDate` | String | YYYY-MM-DD |
| `reminderOccurrences[]` | embedded | `occurrenceKey`, `scheduledFor`, `status`, timestamps |
| `notes` | String | |
| `createdAt` | Date | |

**Occurrence statuses:** `pending`, `active`, `dismissed`, `taken`, `skipped`, `expired`

### Appointment

| Field | Type | Notes |
|-------|------|-------|
| `seniorId` | ObjectId → User | Required |
| `title`, `date`, `time` | String | Required |
| `timezone` | String | Default `UTC` |
| `appointmentAtUTC` | Date | Computed UTC instant |
| `notes` | String | |
| `reminderStatus` | enum | `pending`, `active`, `dismissed`, `expired` |
| `reminderVersion` | String | `{date}T{time}:{timezone}` |
| `reminderActiveAt` | Date | 30 min before appointment |
| `reminderExpiresAt` | Date | 60 min after appointment |
| `reminderDismissedAt`, `lastReminderShownAt` | Date | |
| `nextReminderAt` | Date | Repeat cycle anchor |
| `createdAt` | Date | |

**Reminder timing:** pre-alert 30 min; expire 60 min after; popup visible 1 min; repeat every 5 min.

### Telemetry (placeholder)

| Field | Type |
|-------|------|
| `userId` | ObjectId |
| `metricType` | String |
| `recordedAt`, `createdAt` | Date |

Not written by the simulator. Referenced by wellness recommendations controller.

### Document (Profile module)

See User Management documentation. Vault CRUD is under `/api/user/documents`.

### Drug dataset entry

| Field | Example |
|-------|---------|
| `name` | `"Abacavir"` |
| `aliases` | `["ziagen"]` |
| `category` | `"Antiviral"` |
| `subCategory` | `"NRTI"` |
| `riskLevel` | `"MEDIUM"` |
| `seniorRelevance` | `"LOW"` |
| `useTags` | `["daily use"]` |

**Count:** 1,000 drugs.

---

## API Endpoints

### Mount structure

```
GET  /api/health/                          → module status stub
/api/health/medications/*                  → medication.routes
/api/health/vault/*                        → vault.routes (stub)
/api/health/appointments/*                 → appointment.routes
/api/health/telemetry/*                    → telemetry.routes (stub)
/api/health/interactions/*                 → interaction.routes
```

### Medications (auth required)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/medications` | List (senior or caregiver read) |
| GET | `/medications/reminders/eligible` | Active reminders (senior only) |
| POST | `/medications` | Create (senior only) |
| PUT | `/medications/:id` | Update (senior only; resets occurrences) |
| PATCH | `/medications/:id/reminder/dismiss` | Dismiss occurrence |
| PATCH | `/medications/:id/reminder/taken` | Mark taken |
| PATCH | `/medications/:id/reminder/skip` | Mark skipped |
| DELETE | `/medications/:id` | Delete (senior only) |

### Appointments (auth required)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/appointments` | List |
| GET | `/appointments/reminders/eligible` | Active popups (senior only) |
| POST | `/appointments` | Create |
| PUT | `/appointments/:id` | Update (rebuilds reminder lifecycle) |
| PATCH | `/appointments/:id/reminder/dismiss` | Dismiss (requires `reminderVersion`) |
| DELETE | `/appointments/:id` | Delete |

### Interactions (no auth)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/interactions` | Module status + dataset size |
| POST | `/interactions/check` | Body: `{ medications: string[] }` → conflicts + optional LLM |

### Vault / Telemetry stubs (no auth)

| Method | Path | Response |
|--------|------|----------|
| GET | `/vault` | "Feature under development" |
| GET | `/telemetry` | "Feature under development" |

### Document Vault (profile module — actual storage)

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/api/user/documents` | yes | Senior's own vault |
| GET | `/api/user/documents/:targetUserId` | yes | Caregiver read-only |
| POST | `/api/user/documents` | yes | Upload (senior only) |
| DELETE | `/api/user/documents/:id` | yes | Delete own document |

---

## Services

| Service | Responsibilities |
|---------|------------------|
| `medication.service.js` | Schedule validation, occurrence sync, CRUD, role checks, socket emits, schedules reminder worker |
| `appointment.service.js` | Timezone-aware UTC conversion, reminder lifecycle, CRUD, eligible reminders |
| `interaction.service.js` | Maps drugs → categories; pairwise rule lookup; optional LLM explanation |
| `interaction.rules.js` | 24 category-pair rules (HIGH/MODERATE/LOW) |
| `llm.service.js` | Gemini Interactions API (`gemini-3.8-flash` by default), 60s total timeout with one retry after a first-attempt timeout or HTTP 503, requires `GEMINI_API_KEY` in `server/.env` |
| `telemetry.simulator.js` | In-memory vitals drift; emits `SENIOR_TELEMETRY_UPDATED` every 7s |
| `reminder.worker.js` | Background scheduler for call + appointment + medication due events |
| `profile.service.js` | Document CRUD, vault access control |

---

## Frontend Architecture

### Routing (`App.jsx`)

| Path | Component | Guard |
|------|-----------|-------|
| `/health/medications` | `MedicationPage` | PrivateRoute |
| `/health/appointments` | `AppointmentPage` | PrivateRoute |
| `/health/vault`, `/health/vault/:targetUserId` | `HealthVaultPage` → `DocumentVault` | PrivateRoute |
| `/health/telemetry` | `TelemetryDashboard` → `IoTDashboard` | PrivateRoute |
| `/health/interactions` | `DrugInteractionPage` | PrivateRoute |
| `/documents` | Redirect → `/health/vault` | — |

### API clients

| File | Base URL |
|------|----------|
| `medicationApi.js` | `http://localhost:5000/api/health/medications` |
| `appointmentApi.js` | `http://localhost:5000/api/health/appointments` |
| `interactionApi.js` | `http://localhost:5000/api/health/interactions/check` |
| `DocumentVault.jsx` | `http://localhost:5000/api/user/documents` |

### Hooks

| Hook | Source | Used by |
|------|--------|---------|
| `useVitalsSource` | Wraps `useRealtimeVitals` | `IoTDashboard`, `DashboardPanels`, `ActiveSessionPage` (wellness) |
| `useRealtimeVitals` | Listens `SENIOR_TELEMETRY_UPDATED` | Primary live vitals |
| `useMockVitals` | Client-side mock | **Not imported anywhere** (dead code) |

### Vitals contract (`vitals.contract.js`)

```javascript
{
  deviceId, seniorId, timestamp,
  vitals: {
    heartRate,
    bloodPressure: { systolic, diastolic },
    oxygenLevel,
    temperature,
    activityStatus
  }
}
```

---

## User Workflows

### Medication lifecycle

```
Senior creates medication (POST)
  → Occurrences synced
  → emitSeniorReminderChanged(action: 'created')
  → Reminder worker activates due occurrences
  → GlobalSeniorReminderPopups shows popup (senior only)
  → User: taken / skipped / dismiss (PATCH)
  → emitMedicationReminderStatusUpdated + emitSeniorReminderChanged
Caregiver: read-only via GET (403 on write)
```

### Appointment lifecycle

```
Senior creates with browser timezone
  → Server computes appointmentAtUTC, reminderActiveAt (T−30m), reminderExpiresAt (T+60m)
  → Worker + eligible endpoint manage repeat popups
  → Dismiss requires matching reminderVersion
Caregiver: read-only
```

### Drug interaction check

```
User selects drugs from dataset (frontend imports drugs.dataset.json)
  → POST /interactions/check
  → Server maps names → categories; tests all pairs against 24 rules
  → Optional Gemini explanation if GEMINI_API_KEY is set and rules detect a conflict
  → Returns severity, conflicts, unknownMedications
```

### Telemetry (simulated)

```
startTelemetrySimulator() on server boot
  → Every 7s: drift vitals in memory per elder
  → Emit SENIOR_TELEMETRY_UPDATED to senior + linkedCaregivers
  → useRealtimeVitals filters by targetSeniorId
  → Dashboard TelemetryReadinessCard shows Safe/Warning/Critical
No DB writes to Telemetry model
```

### Digital Health Vault

```
Health /api/health/vault is placeholder
Real flow: DocumentVault.jsx → /api/user/documents
Senior uploads; caregiver views linked senior read-only
```

---

## Realtime Architecture

| Event | Emitter | Payload (key fields) | Listeners |
|-------|---------|----------------------|-----------|
| `SENIOR_TELEMETRY_UPDATED` | `telemetry.simulator.js` | `userId`, `heartRate`, `bloodPressure`, `oxygenLevel`, `activityStatus`, `temperature`, `updatedAt` | `useRealtimeVitals.js`, dashboard cards |
| `SENIOR_REMINDER_CHANGED` | medication/appointment services + worker | `seniorId`, `reminderType`, `action`, `item` | `GlobalSeniorReminderPopups`, health pages, `DashboardPanels` |
| `MEDICATION_REMINDER_STATUS_UPDATED` | `medication.service` | `seniorId`, `medicationId`, `reminder` | `MedicationPage` |

All health socket emits go through `socket.manager.js` to senior room + each `linkedCaregivers` entry.

### Readiness thresholds (`DashboardPanels.jsx`)

| State | Conditions |
|-------|------------|
| Critical | HR ≥100 or ≤55, SpO₂ <95, temp ≥37.5 |
| Warning | No vitals yet, or vitals OK but no location |
| Safe | Vitals in range + location present |

**Note:** Readiness is display-only — does not trigger emergency alerts.

---

## Module Dependencies

| Dependency | Usage |
|------------|-------|
| `mongoose` | Medication, Appointment, Telemetry models |
| `auth` middleware | Medications/appointments routes |
| `reminder.worker` | Cross-module scheduler |
| `socket.manager` | Real-time updates |
| `User` model | Role, `linkedSeniorId`, `linkedCaregivers` |
| Gemini API | Optional explanation (`GEMINI_API_KEY`) |
| Profile module | Document model, Cloudinary upload |
| Wellness module | Imports `Telemetry` model; uses `useVitalsSource` hook |

---

## Permissions & Roles

| Feature | elder | caregiver | volunteer |
|---------|-------|-----------|-----------|
| Medications CRUD | Yes | Read linked senior | Blocked (403) |
| Medication reminders | Yes (popups) | No | No |
| Appointments CRUD | Yes | Read linked senior | Blocked |
| Drug interactions | Yes | Yes | Yes (no backend check) |
| Telemetry view | Own vitals | Linked senior | Own userId only |
| Vault upload | Yes | Read-only linked | Own vault if elder |
| Dashboard modules | 4 health tiles | Panel cards only | No health modules |

---

## Dashboard Integrations

### Senior (`dashboardRoleConfig.jsx`)

- **Panel:** `seniorReadiness` → `TelemetryReadinessCard` + `NearbyVolunteers`
- **Module tiles:** Medications, Digital Health Vault, Appointments, Drug Interaction Checker

### Caregiver (`DashboardPanels.jsx` — `CaregiverAlertCenter`)

- `TelemetryReadinessCard` — linked senior vitals + readiness badge
- `CaregiverRemindersCard` — upcoming appointments/medications
- `CaregiverHealthVaultCard` — document count → `/health/vault/:seniorId`

### Global

- `GlobalSeniorReminderPopups` in `App.jsx` when `userRole === 'elder'`
- `AutoNotificationConsumer` suppresses notifications when on health routes

---

## Known Extension Points

| Location | Intended extension |
|----------|-------------------|
| `useVitalsSource.js` | Swap to API, device feed, or hardware |
| `vitals.contract.js` | `VITALS_SOURCE_MODE` enum + validation |
| `telemetry.model.js` | Persist telemetry readings |
| `telemetry.service.js` / `vault.service.js` | Replace stubs with real implementations |
| `interaction.rules.js` | Add category-pair rules |
| `drugs.dataset.json` | Expand drug coverage |
| `llm.service.js` | Swap model/provider |
| `medication.service` | New schedule types |
| `reminder.worker.js` | Central scheduler hook |

---

## Architecture Summary

### Current capabilities

- Rich medication scheduling (5 schedule types, occurrence tracking, taken/skipped/dismissed)
- Timezone-aware appointments with repeating reminder cycles
- Real-time UI updates via sockets for reminders and vitals
- Caregiver observability (read meds/appts, live vitals, vault count)
- Drug interaction checker with 1,000-drug dataset and 24 category rules
- Optional AI plain-language explanation (Gemini)
- Unified vitals abstraction for dashboard, telemetry page, and wellness active session

### Limitations

- **Telemetry is simulated only** — no wearable ingestion, no persistence
- **Health vault API under `/api/health/vault` is non-functional** — real vault is profile `/api/user/documents`
- **Interactions API unauthenticated** — potential abuse vector
- **Drug rules are category-based only** — many pairs return no conflict
- **LLM requires env key** — silently omitted if missing
- **Hardcoded localhost API URLs** on frontend
- **Module root status** still says "Feature under development"
- **Readiness thresholds do not trigger emergencies**
- **`useMockVitals` unused**

### Important files

- `server/src/modules/health/medications/medication.service.js`
- `server/src/modules/health/appointments/appointment.service.js`
- `server/src/modules/health/telemetry/telemetry.simulator.js`
- `server/src/modules/reminders/reminder.worker.js`
- `client/src/features/health/iot/hooks/useVitalsSource.js`
- `client/src/features/health/reminders/GlobalSeniorReminderPopups.jsx`
- `client/src/pages/dashboard/DashboardPanels.jsx` (TelemetryReadinessCard)

### Recommended starting points for future developers

1. **Replace telemetry simulator** — implement `useVitalsSource` device/API mode before adding hardware
2. **Persist telemetry** — write to `Telemetry` model or time-series store
3. **Wire readiness to emergency module** — optional auto-trigger from critical vitals
4. **Add auth to interactions API** before production deployment
5. **Implement `/api/health/vault`** or remove stub and document profile dependency clearly
