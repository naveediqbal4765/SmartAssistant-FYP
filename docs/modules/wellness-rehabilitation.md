# Wellness & Rehabilitation Module

## Module Overview

The Wellness & Rehabilitation module provides guided exercise sessions with optional MediaPipe pose detection, nutrition logging with USDA FoodData Central search, daily wellness summaries, exercise streak tracking, and telemetry-informed suggestions. It was built in phases (Foundation through Audio Coaching).

**Business goals:**

- Encourage daily exercise for seniors through guided sessions
- Provide real-time form feedback via computer vision
- Track nutrition intake with searchable food database
- Surface wellness metrics and streaks for motivation
- Enable caregiver visibility into linked senior's wellness activity

**Supported users:**

| Role | Capabilities |
|------|-------------|
| Senior (`elder`) | Full access — dashboard, exercise library, active sessions, nutrition |
| Caregiver | Read-only wellness summary via dashboard card (30s polling) |
| Volunteer | Can navigate to `/wellness` if authenticated (no dashboard tile) |

**Mount point:** `server/src/app.js` → `app.use('/api/wellness', wellness-rehab router)`.

**Frontend routes:** `/wellness`, `/wellness/library`, `/wellness/session/active`, `/wellness/nutrition`.

---

## Folder Structure

### Backend

```
server/src/modules/wellness-rehab/
├── index.js
├── controllers/
│   └── wellness.controller.js
├── models/
│   ├── WellnessSession.model.js
│   ├── WellnessExercise.model.js
│   ├── ExerciseLibrary.model.js
│   ├── NutritionLog.model.js
│   └── AIRecommendations.model.js
├── routes/
│   └── wellness.routes.js
├── services/
│   └── foodSearch.service.js
└── seeders/
    └── exerciseLibrary.seed.js
```

### Frontend

```
client/src/features/wellness-rehab/
├── pages/
│   ├── WellnessDashboard.jsx
│   ├── ExerciseLibraryPage.jsx
│   ├── ActiveSessionPage.jsx
│   └── NutritionPage.jsx
├── components/
│   ├── WellnessIntelligenceCard.jsx
│   ├── ExerciseCard.jsx, RepCounter.jsx, PoseCamera.jsx
│   ├── CameraPermissionScreen.jsx, VoiceToggle.jsx
│   ├── SessionSummary.jsx, RestTimer.jsx
│   ├── MealSection.jsx, FoodSearchBar.jsx, FoodResultCard.jsx
│   ├── NutritionSummaryCard.jsx, NutritionSuggestions.jsx
│   └── ExerciseSuggestions.jsx          # Stub — returns null
├── pose/
│   ├── usePoseLandmarker.js, useAudioCoach.js
│   ├── correctionEngine.js, poseUtils.js
│   └── exercises/
│       ├── shoulderRaise.js, armExtension.js, neckStretch.js
│       ├── legRaise.js, sitToStand.js, seatedMarch.js
│       └── wallPush.js
└── services/
    └── wellnessService.js
```

---

## File Inventory

### Backend

| File | Purpose | Key Exports |
|------|---------|-------------|
| `index.js` | Module entry | `router`, models, seeder, `getStreak` |
| `wellness.routes.js` | 11 REST endpoints | `router` |
| `wellness.controller.js` | Session, nutrition, streak, library, recommendations | Controller functions |
| `foodSearch.service.js` | USDA FDC API proxy | `searchFood` |
| `exerciseLibrary.seed.js` | Upserts 10 exercises on library fetch | `seedExerciseLibrary` |
| `WellnessSession.model.js` | Session persistence | `WellnessSession` |
| `NutritionLog.model.js` | Nutrition log persistence | `NutritionLog` |
| `ExerciseLibrary.model.js` | Exercise catalog | `ExerciseLibrary` |
| `WellnessExercise.model.js` | Per-rep data (unused) | `WellnessExercise` |
| `AIRecommendations.model.js` | AI recs (unused) | `AIRecommendations` |

### Frontend — Pages

| File | Purpose |
|------|---------|
| `WellnessDashboard.jsx` | Summary, streak banner, suggested exercises/nutrition cards |
| `ExerciseLibraryPage.jsx` | Exercise grid; auto-start via `?start=ExerciseName` |
| `ActiveSessionPage.jsx` | Timer, pose camera, rep counter, vitals warnings, complete session |
| `NutritionPage.jsx` | Meal sections, food search, delete/clear all |

### Frontend — Components

| File | Purpose |
|------|---------|
| `WellnessIntelligenceCard.jsx` | Stats grid + weekly bar chart (recharts) |
| `PoseCamera.jsx` | MediaPipe loop, skeleton overlay, correction banner |
| `RepCounter.jsx` | Rep count, phase badge, form score, joint angle |
| `correctionEngine.js` | Stateful sequence coach with voice triggers |
| `useAudioCoach.js` | Web Speech API TTS |
| `MealSection.jsx` | Per-meal food list with delete/clear all |
| `FoodSearchBar.jsx` | Debounced USDA search + manual entry form |
| `SessionSummary.jsx` | Post-session modal with stats |

### Frontend — Pose

| File | Purpose |
|------|---------|
| `usePoseLandmarker.js` | MediaPipe PoseLandmarker initialization |
| `poseUtils.js` | `calculateAngle`, `calculatePoseScore`, `getLandmark` |
| `exercises/*.js` | Per-exercise detection logic (7 exercises) |

### Frontend — Services

| File | Purpose |
|------|---------|
| `wellnessService.js` | Axios API client for all wellness endpoints |

---

## Database Models

### WellnessSession (actively used)

| Field | Type | Notes |
|-------|------|-------|
| `senior_id` | ObjectId → User | Required, indexed |
| `exercise_type` | String | Exercise name |
| `status` | enum | `active`, `completed`, `cancelled` |
| `started_at` | Date | Default now |
| `ended_at` | Date | Set on complete |
| `duration` | Number (min ≥ 0) | Minutes |
| `calories_burned` | Number | |
| `avg_pose_score` | Number | 0–100 |
| `corrections_count` | Number | Default 0 |
| `created_at` | Date | Default now |

### NutritionLog (actively used)

| Field | Type | Notes |
|-------|------|-------|
| `senior_id` | ObjectId → User | Required, indexed |
| `meal_type` | enum | `breakfast`, `lunch`, `dinner`, `snack` |
| `food_name` | String | Required |
| `quantity` | String | Optional |
| `calories`, `protein`, `carbs`, `fat` | Number | min 0 |
| `logged_at` | Date | Default now |

### ExerciseLibrary (actively used)

| Field | Type | Notes |
|-------|------|-------|
| `name` | String | Unique, required |
| `category` | enum | `mobility`, `strength`, `balance`, `breathing`, `stretching` |
| `difficulty` | enum | `beginner`, `intermediate`, `advanced` |
| `target_area` | String | |
| `instructions` | [String] | |
| `thumbnail`, `video_url` | String | Empty in seed data |
| `estimated_duration` | Number (minutes) | |

### WellnessExercise (defined, **not written by controllers**)

| Field | Type |
|-------|------|
| `session_id` | ObjectId → WellnessSession |
| `senior_id` | ObjectId → User |
| `exercise_type` | String |
| `duration`, `calories_burned` | Number |
| `pose_score` | Number (0–100) |
| `timestamp` | Date |

### AIRecommendations (defined, **not written by controllers**)

| Field | Type |
|-------|------|
| `senior_id` | ObjectId → User |
| `recommendation_type` | enum: `exercise`, `nutrition`, `rest`, `hydration` |
| `title`, `description` | String |
| `source` | enum: `telemetry`, `history`, `manual` |
| `created_at` | Date |

---

## API Endpoints

Base: **`/api/wellness`**

| Method | Path | Auth | Handler | Purpose |
|--------|------|------|---------|---------|
| GET | `/exercises/library` | No | `getExerciseLibrary` | Seeds DB, returns sorted exercises |
| GET | `/food/search?name=` | No | `searchFood` | USDA proxy |
| POST | `/sessions/start` | Yes | `startSession` | Body: `{ senior_id, exercise_type }` |
| PUT | `/sessions/:sessionId/complete` | Yes | `completeSession` | Body: duration, calories, pose score, corrections |
| GET | `/sessions/:seniorId` | Yes | `getSessionsBySenior` | Returns `{ success, sessions }` |
| GET | `/streak/:seniorId` | Yes | `getStreak` | `{ streak, exercisedToday }` |
| POST | `/nutrition/log` | Yes | `logNutrition` | Log food entry |
| DELETE | `/nutrition/log/:logId` | Yes | `deleteNutritionLog` | Delete single log |
| DELETE | `/nutrition/clear/:seniorId?date=&meal_type=` | Yes | `clearNutritionLogs` | Clear logs for date/meal |
| GET | `/nutrition/:seniorId?date=` | Yes | `getNutritionBySenior` | Grouped by meal + totals |
| GET | `/recommendations/:seniorId` | Yes | `getRecommendationsBySenior` | Live telemetry rules |

**Response shape:** `{ success: true, ... }` or `{ success: false, msg }`.

---

## Services

### `foodSearch.service.js` (USDA FoodData Central)

- Requires `process.env.USDA_API_KEY`; returns `[]` if missing
- Calls `https://api.nal.usda.gov/fdc/v1/foods/search` with `pageSize=5`
- Maps to: `food_name`, `calories`, `protein`, `carbs`, `fat`
- No caching layer

### Seeder `exerciseLibrary.seed.js`

Upserts 10 exercises: Shoulder Raise, Arm Extension, Neck Stretch, Leg Raise, Sit To Stand, Deep Breathing, Seated March, Wrist Rotation, Ankle Circles, Wall Push.

### `wellness.controller.js`

| Function | Behavior |
|----------|----------|
| `getSessionsBySenior` | Fetch sessions for senior, sorted by date |
| `startSession` | Create active session |
| `completeSession` | Update session with stats, set status completed |
| `getExerciseLibrary` | Trigger seed, return exercises |
| `searchFood` | Delegate to foodSearch service |
| `logNutrition` | Create nutrition log entry |
| `getNutritionBySenior` | Group logs by meal type with totals |
| `deleteNutritionLog` | Delete single log by ID |
| `clearNutritionLogs` | Delete logs for senior/date/meal |
| `getStreak` | Calculate consecutive UTC days with completed sessions |
| `getRecommendationsBySenior` | Rule-based on latest Telemetry document |

---

## Frontend Architecture

### Routing (`App.jsx`)

| Route | Page | Guard |
|-------|------|-------|
| `/wellness` | `WellnessDashboard` | PrivateRoute |
| `/wellness/library` | `ExerciseLibraryPage` | PrivateRoute |
| `/wellness/session/active` | `ActiveSessionPage` | PrivateRoute |
| `/wellness/nutrition` | `NutritionPage` | PrivateRoute |

No role-specific route guard — any authenticated user can navigate.

### API client (`wellnessService.js`)

- Base URL: `http://localhost:5000/api/wellness` (hardcoded)
- JWT from `localStorage.token` on protected calls
- Exports: `getSessions`, `startSession`, `completeSession`, `getStreak`, `getExerciseLibrary`, `searchFood`, `logNutrition`, `getNutritionLogs`, `deleteNutritionLog`, `clearNutritionLogs`, `getRecommendations`, `getNutritionSuggestions`

### MediaPipe Pose (`usePoseLandmarker.js`)

- Package: `@mediapipe/tasks-vision`
- WASM from jsDelivr CDN; model: `pose_landmarker_lite` from Google Storage
- Mode: `VIDEO`, 1 pose, GPU delegate, confidence thresholds 0.5

### Pose pipeline (`PoseCamera.jsx`)

1. Load landmarker → request camera (`getUserMedia`)
2. `requestAnimationFrame` loop → `detectForVideo`
3. Route landmarks to exercise-specific detector
4. `getCorrectionMessage` every 2.5s (sequence coach)
5. Draw skeleton overlay (color by pose score) + correction banner
6. Emit `{ count, poseScore, angle, phase, correctionCount }` to parent

### Exercise detectors (7 with pose support)

| Library name | Slug | Detector file |
|--------------|------|---------------|
| Shoulder Raise | `shoulder-raise` | `shoulderRaise.js` |
| Arm Extension | `arm-extension` | `armExtension.js` |
| Neck Stretch | `neck-stretch` | `neckStretch.js` |
| Leg Raise | `leg-raise` | `legRaise.js` |
| Sit To Stand | `sit-to-stand` | `sitToStand.js` |
| Seated March | `seated-march` | `seatedMarch.js` |
| Wall Push | `wall-push` | `wallPush.js` |

**No pose detectors:** Deep Breathing, Wrist Rotation, Ankle Circles — timer-only sessions.

### Audio coach (`useAudioCoach.js`)

- Web Speech API (`SpeechSynthesisUtterance`)
- Persisted prefs: `wellness_voice_enabled` (default on), `wellness_speech_rate` (default 0.85)
- `VoiceToggle` component for on/off + speed slider

### Vitals integration (`ActiveSessionPage`)

- Uses `useVitalsSource` from health IoT module
- Blocks exercise warnings for low O₂ (<95), high HR (>100), fever (≥37.5°C)
- Does not auto-stop session

---

## User Workflows

### Exercise session

```
WellnessDashboard or ExerciseLibrary
  → User picks exercise
  → POST /sessions/start { senior_id, exercise_type }
  → Navigate to ActiveSessionPage (route state + sessionStorage)
  → Optional: Camera permission → PoseCamera + RepCounter
  → Timer runs; pose detection if supported
  → Complete Session → PUT /sessions/:id/complete
    { duration, calories_burned (4 × minutes), avg_pose_score, corrections_count }
  → SessionSummary modal → navigate /wellness
```

Auto-start: `ExerciseLibraryPage` supports `?start=ExerciseName` query param.

### Nutrition

```
/wellness/nutrition
  → GET /nutrition/:seniorId?date=YYYY-MM-DD
  → Per meal section: debounced USDA search (600ms, min 2 chars) or manual entry
  → POST /nutrition/log on select/submit
  → Delete single log or clear meal/day via DELETE endpoints
  → GlobalDialogProvider for confirmation dialogs
```

### Streak

- Backend: consecutive **UTC calendar days** with `status: 'completed'` sessions, keyed on `started_at`
- Returns `{ streak, exercisedToday }`
- `WellnessDashboard` shows evening banner (UTC hour ≥ 18) if not exercised today

### Recommendations

- `GET /recommendations/:seniorId` reads latest `Telemetry` document
- Rule-based on heartRate, oxygenLevel, temperature, activityStatus
- Always appends hydration + nutrition tips
- **Not saved** to `AIRecommendations` collection

---

## Realtime Architecture

**None in this module.** No socket.io events, no server push.

`CaregiverWellnessCard` polls REST every **30 seconds** (`setInterval(load, 30000)`).

Health telemetry (`SENIOR_TELEMETRY_UPDATED`) is consumed indirectly via `useVitalsSource` on `ActiveSessionPage` for safety warnings only.

---

## Module Dependencies

| Layer | Dependency | Usage |
|-------|------------|-------|
| Client | `@mediapipe/tasks-vision` | Pose landmarker |
| Client | `recharts` | Weekly bar chart in WellnessIntelligenceCard |
| Client | `axios` | API calls |
| Client | Health IoT | `useVitalsSource` hook on ActiveSessionPage |
| Server | `mongoose` | Models |
| Server | `express` | Router |
| Server | `fetch` (native) | USDA API |
| Server | Health Telemetry model | Recommendations controller reads latest Telemetry |
| Env | `USDA_API_KEY` | Food search |
| Env | `JWT_SECRET` | Auth middleware |
| External CDN | jsDelivr WASM, Google Storage model | MediaPipe assets |

---

## Permissions & Roles

### Frontend

- All wellness routes behind `PrivateRoute`
- **No role check** — any authenticated user can hit `/wellness`
- Senior module tile in `dashboardRoleConfig.jsx`: route `/wellness`
- Caregiver has **no** wellness module tile; sees `CaregiverWellnessCard` in dashboard

### Backend

- `auth` middleware validates JWT and loads `req.user`
- **No ownership checks** — authenticated caller can read/write any `seniorId` in URL/body (IDOR risk)
- Two **public** endpoints: exercise library, food search

---

## Dashboard Integrations

### `WellnessDashboard` (`/wellness`)

- Loads sessions, today's nutrition totals, streak, first nutrition suggestion
- Renders `WellnessIntelligenceCard`, suggested exercise/nutrition cards, streak banner
- Suggested exercises navigate to `/wellness/library?start=ExerciseName`

### `CaregiverWellnessCard` (`DashboardPanels.jsx`)

- Shown in caregiver panel when `linkedSenior` exists
- Parallel fetch: sessions, nutrition, streak for linked senior ID
- Reuses `WellnessIntelligenceCard` + meal log preview (up to 3 items per meal)
- 30s polling refresh with "Updated HH:MM" timestamp
- Date filtering uses `ended_at || created_at` (matches senior dashboard logic)

### `WellnessIntelligenceCard`

Shared summary widget: exercise minutes, sessions today, calories burned/consumed, protein, streak — with weekly bar chart (recharts) for last 7 days.

---

## Known Extension Points

| Area | How to extend |
|------|---------------|
| New exercise (pose) | Add to seeder + create `pose/exercises/*.js` + map in ActiveSessionPage + PoseCamera + correctionEngine |
| New exercise (no pose) | Seeder only — session works timer-only |
| Persist per-rep data | Wire `WellnessExercise` in `completeSession` |
| Real recommendations | Write to `AIRecommendations` model; replace rule block in controller |
| Auth hardening | Validate `req.user._id === seniorId` or caregiver linkage |
| Config | Externalize API_BASE_URL, calories formula, streak timezone |
| Realtime caregiver view | Socket events on session complete / nutrition log |
| Thumbnails/video | Populate `thumbnail` / `video_url` in ExerciseLibrary |
| MET-based calories | Replace client formula (`4 × minutes`) |

---

## Architecture Summary

### Current capabilities

- Full nutrition logging for today with USDA assist and delete/clear
- 7 exercises with real-time pose feedback, rep counting, voice coaching
- Exercise streak tracking (UTC-based)
- Telemetry-cross-module safety warnings during exercise
- Caregiver read-only monitoring with 30s polling
- Weekly activity bar chart (exercise minutes + calories burned)
- Graceful degradation: no camera, no USDA key, no pose model → manual/timer flows

### Limitations

- **`WellnessExercise` and `AIRecommendations` models unused** at runtime
- **3 seeded exercises lack pose detection** (Deep Breathing, Wrist Rotation, Ankle Circles)
- **No `cancelled` session flow** in UI/API usage
- **Calories burned** is fixed client formula (`4 × minutes`), not MET-based
- **Streak uses UTC dates** on `started_at`, may mismatch local "today"
- **No senior_id authorization** — IDOR risk for authenticated users
- **Hardcoded API URL** (`localhost:5000`)
- **USDA search is public** (no auth) — potential abuse vector
- **No websocket realtime** for wellness events
- **Session summary** does not show pose score or corrections
- **Exercise library** `thumbnail`/`video_url` empty; instructions not shown in ExerciseCard UI
- **`ExerciseSuggestions.jsx` and `NutritionSuggestions.jsx`** are dead stubs
- **IoT personalization** explicitly marked as future work in UI

### Important files

- `server/src/modules/wellness-rehab/controllers/wellness.controller.js` — all API logic
- `server/src/modules/wellness-rehab/routes/wellness.routes.js` — route definitions
- `server/src/modules/wellness-rehab/services/foodSearch.service.js` — USDA integration
- `client/src/features/wellness-rehab/pages/ActiveSessionPage.jsx` — session orchestration
- `client/src/features/wellness-rehab/components/PoseCamera.jsx` — MediaPipe integration
- `client/src/features/wellness-rehab/pose/correctionEngine.js` — sequence coach
- `client/src/features/wellness-rehab/services/wellnessService.js` — API client
- `client/src/pages/dashboard/DashboardPanels.jsx` — CaregiverWellnessCard

### Recommended starting points for future developers

1. **Add authorization checks** in controller before any new endpoints
2. **Wire `WellnessExercise` model** if per-rep analytics are needed
3. **Replace calories formula** with MET-based calculation using exercise metadata
4. **Add socket events** for realtime caregiver updates instead of 30s polling
5. **Populate exercise instructions/thumbnails** in seeder before building richer library UI
6. **Fix streak timezone** — use senior-local date keys instead of UTC
