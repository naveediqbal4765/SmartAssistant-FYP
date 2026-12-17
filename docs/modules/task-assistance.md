# Task Assistance Module

## Module Overview

The Task module implements a **senior help-request lifecycle**: seniors create tasks describing needed assistance; volunteers discover, accept, start, and complete them; seniors verify completion with rating and feedback; caregivers monitor linked seniors' tasks in read-only mode.

**Business goals:**

- Connect seniors with nearby volunteers for practical help
- Geo-aware notification routing to volunteers and linked caregivers
- Full task lifecycle tracking with real-time updates
- Senior verification and feedback loop

**Supported users:**

| Role | Capabilities |
|------|-------------|
| Senior (`elder`) | Create, edit, delete pending tasks; verify completion; hide history |
| Volunteer | View available tasks, accept, ignore, start, complete; view history |
| Caregiver | Read-only view of linked senior's tasks |

**Mount point:** `server/src/app.js` → `app.use('/api/tasks', task.routes)`.

---

## Folder Structure

### Backend

```
server/src/modules/tasks/
├── task.model.js      → re-exports shared Task schema
├── task.routes.js     → Express routes (auth on all)
├── task.controller.js → HTTP → service delegation
└── task.service.js    → business logic, notifications, sockets

server/models/Task.js                    ← actual Mongoose schema
server/src/shared/models/Task.js         ← re-export bridge
server/src/modules/notifications/emergencyRouting.service.js  ← task alert routing
```

### Frontend

```
client/src/pages/TaskRequests.jsx
client/src/features/tasks/
├── taskApi.js
├── taskUiConfig.js
└── ActionableTaskNotifications.jsx
```

---

## File Inventory

| File | Purpose | Key Exports / Functions |
|------|---------|------------------------|
| `task.model.js` | Module import boundary | `Task` model |
| `task.routes.js` | 14 authenticated REST endpoints | `router` |
| `task.controller.js` | Try/catch wrappers | HTTP handlers |
| `task.service.js` | All task rules, permissions, notifications, sockets | `createTaskRequest`, `acceptTask`, `startTask`, `completeTask`, `verifyTask`, etc. |
| `Task.js` (models) | Mongoose schema, indexes, status enum | `Task` |
| `taskApi.js` | Axios client + normalization | `fetchTaskRequests`, `createTaskRequest`, `acceptTask`, etc. |
| `taskUiConfig.js` | Category/priority display config | `getTaskCategoryUi`, `getTaskPriorityUi` |
| `TaskRequests.jsx` | Full role-based UI | default export |
| `ActionableTaskNotifications.jsx` | Floating actionable popups | default export |

---

## Database Models

### Task (`server/models/Task.js`)

| Field | Type | Notes |
|-------|------|-------|
| `userId` | ObjectId → User | Required; task owner (senior) |
| `volunteerId` | ObjectId → User | Set on accept |
| `assignedVolunteerId` | ObjectId → User | Set on accept |
| `assignedVolunteerName` | String | Denormalized |
| `title` | String | Required |
| `description` | String | Required |
| `category` | enum | `medical`, `grocery`, `transport`, `household`, `companionship`, `emergency`, `other` |
| `priority` | enum | `low`, `medium`, `high`, `emergency` |
| `location` | subdoc | `address`, `lat`, `lng`, `googleMapsUrl`, `coordinates` |
| `pickupLocation` | subdoc | Same shape |
| `dropLocation` | subdoc | Same shape |
| `ignoredBy` | [ObjectId] | Volunteers who ignored |
| `status` | enum | See lifecycle below |
| `scheduledTime` | Date | Optional |
| `completionProof` | subdoc | `photo`, `note`, `completedAt` — frontend sends `note` only |
| `verification` | subdoc | `rating` (1–5), `feedback`, `verifiedAt` |
| `stateTimestamps` | subdoc | Lifecycle timestamps |
| `createdAt` | Date | Auto |

**Status enum:** `pending`, `accepted`, `in_progress`, `completed_pending_verification`, `verified_completed`, plus legacy: `completed`, `verified`, `closed`, `cancelled`.

**Legacy normalization:** Backend and frontend map `closed`/`verified` → `verified_completed`.

**Indexes:** `{ userId, createdAt }`, `{ status, createdAt }`, `{ volunteerId }`, `{ assignedVolunteerId }`, `{ ignoredBy }`.

**User model extension:** `hiddenHistoryTaskIds[]` — soft-hide verified tasks from senior view.

---

## API Endpoints

**Base:** `http://localhost:5000/api/tasks` — all require JWT auth.

| Method | Path | Handler | Role / Access |
|--------|------|---------|---------------|
| POST | `/request` | `createTaskRequest` | **elder only** |
| GET | `/available` | `getAvailableTasks` | **volunteer only** — all `pending` tasks |
| GET | `/my-requests` | `getMyRequests` | elder: own; caregiver: linked senior's; volunteer: assigned active |
| GET | `/history` | `getVolunteerHistory` | **volunteer only** |
| PATCH | `/history/clear` | `clearSeniorTaskHistory` | **elder only** |
| PATCH | `/history/:id/hide` | `hideSeniorHistoryTask` | **elder only** |
| PATCH | `/:id/accept` | `acceptTask` | **volunteer only** |
| PATCH | `/:id/ignore` | `ignoreTask` | **volunteer only** |
| PATCH | `/:id/start` | `startTask` | **volunteer only** — assigned |
| PATCH | `/:id/complete` | `completeTask` | **volunteer only** — assigned |
| PATCH | `/:id/verify` | `verifyTask` | **elder only** — owner |
| PUT | `/:id` | `updateTaskRequest` | **elder only** — pending only |
| DELETE | `/:id` | `deleteTaskRequest` | **elder only** — pending only |
| GET | `/:id` | `getTaskById` | Role-based read via `canReadTask` |

**Note:** `GET /:id` exists on backend but **no frontend caller** uses it.

**Frontend route aliases:** `/task-request`, `/request-help`, `/my-requests` → redirect to `/task-requests`.

**Query params:** `?view=available|my|completed|rewards|all` controls volunteer sections.

---

## Services

### `task.service.js` — key functions

| Function | Behavior |
|----------|----------|
| `createTaskRequest` | Validates, saves pending task, activity log, notifications, emergency routing, socket emit |
| `acceptTask` | Atomic accept (409 if taken), socket to all volunteers |
| `startTask` | `accepted` → `in_progress` |
| `completeTask` | → `completed_pending_verification`, notify senior |
| `verifyTask` | Rating 1–5 + feedback required → `verified_completed` |
| `ignoreTask` | Adds to `ignoredBy`, socket to self |
| `canReadTask` | Role-based read access |
| `emitTaskToAudience` | Socket emit to senior + caregivers + assigned volunteer |

### External dependencies

| Dependency | Usage |
|------------|-------|
| `emergencyRouting.service` | Volunteer/caregiver targeting on task create (`type: 'TASK'`) |
| `notification.dispatcher` | Safe notification dispatch with retries |
| `socket.manager` (`emitTaskEvent`) | Real-time task events |
| `location.service` | Nearby volunteer lookup (via emergency routing) |
| `ActivityLog` | `task_requested` on create |

### Emergency routing on task create

After save, `createEmergencyNotification({ type: 'TASK', ... })`:

1. Resolves location from task pickup/location or senior profile
2. Finds nearby volunteers (5 km → 10 km → all located)
3. Finds linked caregivers
4. Does **not** create an `EmergencyIncident` for TASK type
5. Dispatches notifications with `type: 'task'`, `taskAction: 'created'`, embedded `task`
6. Emits `task_created` socket to routing recipients

---

## Frontend Architecture

### Layering

```
TaskRequests.jsx (page)
  ├── taskApi.js          → REST + normalizeTask
  ├── taskUiConfig.js     → category/priority display
  ├── chat socket         → realtime task_* events
  ├── chatApi             → resolveConversation for "Message Senior"
  └── notificationConsumption → mark consumed on task page visit

App.jsx (global)
  └── ActionableTaskNotifications → overlay popups from notificationState
```

### `taskApi.js`

- Base URL: `http://localhost:5000/api/tasks`
- Auth via `Bearer ${localStorage.token}`
- Normalizes legacy statuses and location shapes client-side

### `TaskRequests.jsx` role views

| Role | UI |
|------|-----|
| `elder` | Create/edit form (map picker, voice input), active tasks, verification, history |
| `caregiver` | Read-only banner + linked senior's tasks |
| `volunteer` | Available / My Tasks / Completed (or Rewards via `?view=rewards`) |

### `ActionableTaskNotifications.jsx`

- Fixed overlay (max 2 unread task notifications)
- **Volunteer:** `taskAction === 'created'` → Accept / Ignore / Message Senior
- **Elder:** `taskAction === 'completed'` → Review Task
- Requires `notification.task` embedded object (socket-time; may not persist on reload)

---

## User Workflows

### Create (senior)

```
elder POST /request
  → validate title + description
  → status: pending
  → ActivityLog: task_requested
  → notification to senior
  → socket task_created → audience
  → emergencyRouting (TASK) → nearby volunteers + caregivers
  → socket task_created → routing recipients
```

Editable fields (pending only): title, description, category, priority, locations, scheduledTime.

### Accept (volunteer)

```
volunteer PATCH /:id/accept
  → atomic findOneAndUpdate where status=pending (409 if taken)
  → status: accepted
  → socket task_accepted → ALL volunteers
  → notification to senior (taskAction: accepted)
```

### Start → Complete → Verify

```
PATCH /:id/start (accepted → in_progress)
PATCH /:id/complete (→ completed_pending_verification)
  → socket task_completed
  → notification to senior (taskAction: completed)
PATCH /:id/verify (owner, rating 1–5 + feedback required)
  → status: verified_completed
  → socket task_verified
```

### Other flows

| Action | Who | Effect |
|--------|-----|--------|
| Edit | elder, pending | `task_updated` socket |
| Delete | elder, pending | `task_deleted` socket |
| Ignore | volunteer, pending | `ignoredBy` updated, `task_ignored` to self |
| Hide/clear history | elder | `hiddenHistoryTaskIds` on User |

**No implemented workflow** sets `cancelled` despite enum presence.

---

## Realtime Architecture

Emitter: `emitTaskEvent({ userIds, event, task })` → `{ task }` to `user:{userId}` rooms.

| Event | When emitted | Recipients |
|-------|--------------|------------|
| `task_created` | Create (+ routing) | Senior, caregivers, routing targets |
| `task_updated` | Edit; also on start | Task audience |
| `task_deleted` | Delete pending | Task audience |
| `task_accepted` | Accept; also on start | Task audience + **all volunteers** on accept |
| `task_ignored` | Ignore | Ignoring volunteer only |
| `task_completed` | Complete | Task audience |
| `task_verified` | Verify | Task audience |

**Task audience:** senior, linked caregivers, assigned volunteer.

**Frontend listeners:**

- `TaskRequests.jsx` — all 7 events
- `DashboardPanels.jsx` (`CaregiverTaskRequestsCard`) — 6 events, silent reload
- `ActionableTaskNotifications.jsx` — `task_accepted`, `task_ignored`
- `useNotifications.js` — `task_accepted` marks matching notifications read

Related: `newNotification` socket carries `task`, `taskAction`, `taskId` for actionable popups.

---

## Module Dependencies

| Module | Dependency type |
|--------|-----------------|
| Authentication | JWT auth on all routes |
| User Management | `linkedSeniorId`, `linkedCaregivers`, `hiddenHistoryTaskIds` |
| Notifications | `dispatchNotificationSafely`, Notification model |
| Emergency Routing | `createEmergencyNotification` for TASK alerts |
| Location | Nearby volunteer lookup |
| Communication | `resolveConversation` for "Message Senior"; chat integration |
| ActivityLog | Task request audit |

---

## Permissions & Roles

| Capability | elder | caregiver | volunteer |
|------------|-------|-----------|-----------|
| Create task | ✅ | ❌ | ❌ |
| Edit/delete pending | ✅ (owner) | ❌ | ❌ |
| View tasks | ✅ own | ✅ linked senior | ✅ assigned |
| View available | ❌ | ❌ | ✅ |
| Accept/ignore/start/complete | ❌ | ❌ | ✅ |
| Verify with rating | ✅ (owner) | ❌ | ❌ |
| Hide/clear history | ✅ | ❌ | ❌ |
| Actionable popups | completed tasks | ❌ | new tasks |

Backend role string is **`elder`**; frontend normalizes to `senior` for display.

---

## Dashboard Integrations

### Senior (`dashboardRoleConfig.jsx`)

- Module tile: **Task Requests** → `/task-requests`

### Volunteer

- **Available Tasks** → `/task-requests?view=available`
- **My Tasks** → `/task-requests?view=my`
- **Completed Tasks** → `/task-requests?view=completed`
- **My Rewards** → `/task-requests?view=rewards` (same data; shows ratings)

### Caregiver

- **`CaregiverTaskRequestsCard`** in `CaregiverAlertCenter`:
  - Fetches tasks for linked senior
  - Shows up to 4 active tasks
  - Subscribes to realtime events
  - Navigates to `/task-requests` on click

### Other

- **`NotificationBell`**: task notifications navigate to `/task-requests`
- **`ActionableTaskNotifications`**: global floating accept/ignore banner
- **`VolunteerProfileView`**: displays completed task count from profile API

---

## Known Extension Points

| Area | How to extend |
|------|---------------|
| Schema | Edit `server/models/Task.js` |
| Editable fields | `EDITABLE_FIELDS` in `task.service.js` |
| Status lifecycle | Service functions + enum + routes |
| Categories/priorities | Model enum + `taskUiConfig.js` + form options |
| Volunteer targeting | `emergencyRouting.service` + `location.service` |
| Notifications | `dispatchTaskNotification` payload |
| Realtime | `emitTaskToAudience` / `emitTaskEvent` |
| Actionable alerts | `ActionableTaskNotifications.jsx` filter on `taskAction` |
| Dashboard widgets | Pattern in `CaregiverTaskRequestsCard` |

---

## Architecture Summary

### Current capabilities

- Full lifecycle with optimistic concurrency on accept (`409` if already taken)
- Location support: address, lat/lng, Google Maps URL, map picker (Leaflet + Nominatim)
- Voice-to-text for description (Web Speech API)
- Real-time multi-party updates (senior, caregivers, volunteers)
- Geo-aware volunteer notification routing
- Senior verification with 1–5 star rating + required feedback
- Soft history management for seniors
- Chat integration: volunteers can message senior from task card

### Limitations

1. **`ignoredBy` filtered client-side only** — `GET /available` returns all pending tasks
2. **`completionProof.photo` unused** — no upload flow
3. **`cancelled` status unused** — no cancel endpoint or UI
4. **`GET /:id` unused** on frontend
5. **No separate reward entity** — "My Rewards" is verified tasks with ratings
6. **`taskAction` and embedded `task` not in Notification schema** — actionable popups may fail after page reload
7. **Hardcoded API URL** in `taskApi.js`
8. **Caregivers cannot act** on tasks — monitor only
9. **Volunteer available list is global** — no distance filter on listing endpoint
10. **Start emits `task_accepted` again** — may confuse consumers

### Important files

- `server/src/modules/tasks/task.service.js` — all business logic
- `server/models/Task.js` — schema
- `server/src/modules/notifications/emergencyRouting.service.js` — alert routing
- `client/src/pages/TaskRequests.jsx` — primary UI
- `client/src/features/tasks/ActionableTaskNotifications.jsx` — global alert banner pattern

### Recommended starting points for future developers

1. **Fix notification persistence** — store `taskAction` and embedded `task` in Notification schema for reload-safe actionable popups
2. **Server-side ignore filtering** — filter `ignoredBy` in `GET /available`
3. **Add cancel workflow** — endpoint + UI using existing `cancelled` enum
4. **Mirror pattern for emergency alerts** — `ActionableEmergencyNotifications` based on `ActionableTaskNotifications`
