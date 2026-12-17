# Care Connect (Communication) Module

## Module Overview

**Care Connect** is the product-facing name for the Communication module. It provides private 1:1 chat, group chat, audio/video calls (WebRTC), media/voice uploads, and a shared notification system — all over a single JWT-authenticated Socket.io connection plus REST APIs.

**Business goals:**

- Keep seniors connected with caregivers, volunteers, and community members
- Enable real-time messaging with read receipts and reactions
- Support audio/video calls with call logs in chat threads
- Group coordination for community volunteers
- Unified notification delivery across chat, tasks, and reminders

**Supported users:** All authenticated roles with role-based communication permissions.

**Major workflows:**

1. Private chat — conversation list → message exchange → read receipts
2. 1:1 audio/video calls — WebRTC signaling via sockets
3. Group chat — create/discover/join → group messaging → admin management
4. Group calls — mesh WebRTC with invite flow
5. Notifications — bell dropdown + actionable task popups

**Mount point:** `/api/communication` in `server/src/app.js`.

Also mounted: `/api/messages` (legacy message reactions), `/api/voice-notes` (legacy voice note reactions).

**Socket init:** `initializeCommunicationSockets(httpServer)` in `server/src/server.js`.

**Frontend entry:** `/communication` hub → `/chat`, `/groups`, `/calls`.

---

## Folder Structure

### Backend

```
server/src/modules/communication/
├── communication.routes.js      # Root router
├── conversation.controller.js   # Unified conversation delete (private + group)
├── README.md                    # STALE — claims module not mounted
├── chat/
│   ├── chat.model.js
│   ├── conversation.model.js
│   ├── chat.routes.js
│   ├── conversation.routes.js
│   ├── messageReaction.routes.js
│   ├── voiceNoteReaction.routes.js
│   ├── chat.controller.js
│   ├── conversation.controller.js
│   ├── chat.service.js
│   ├── conversation.service.js
│   └── chat.socket.js
├── calls/
│   ├── call.model.js            # Placeholder
│   ├── call.routes.js           # Placeholder (empty)
│   ├── call.controller.js
│   ├── call.service.js
│   └── call.socket.js
├── groups/
│   ├── group.model.js
│   ├── group.routes.js
│   ├── group.controller.js
│   ├── group.service.js
│   └── group.socket.js
├── notifications/
│   ├── notification.model.js
│   ├── notification.routes.js
│   ├── notification.controller.js
│   └── notification.service.js
├── uploads/
│   ├── upload.model.js          # Placeholder
│   ├── upload.routes.js
│   ├── upload.controller.js
│   ├── upload.service.js
│   └── upload.socket.js         # Placeholder (empty)
├── permissions/
│   └── communicationPermission.service.js
└── sockets/
    ├── socket.server.js
    ├── socket.manager.js
    ├── socket.auth.js
    └── communication.socket.js
```

### Frontend

```
client/src/features/communication/
├── CommunicationHub.jsx
├── DEV_NOTES.md
├── audio/audioFeedback.js
├── chat/
│   ├── pages/ChatPage.jsx
│   ├── components/ (ChatWindow, MessageBubble, ConversationList, etc.)
│   ├── hooks/useChatSocket.js
│   ├── services/ (chatApi.js, socket.js)
│   └── utils/ (replyPreview.js, reactionEmojiMap.js)
├── calls/
│   ├── CallsPage.jsx, CallScreen.jsx, CallButton.jsx
│   ├── CallStateContext.jsx, GlobalCallHandler.jsx, IncomingCallModal.jsx
│   ├── callSocket.js, useWebRTC.js
├── groups/
│   ├── GroupPage.jsx, GroupChat.jsx, GroupList.jsx
│   ├── CreateGroupModal.jsx, GroupSettingsModal.jsx, etc.
│   ├── groupApi.js, useGroupCall.js, GroupCallInviteHandler.jsx
└── notifications/
    ├── NotificationContext.jsx, NotificationBell.jsx, NotificationDropdown.jsx
    ├── useNotifications.js, notificationApi.js, AutoNotificationConsumer.jsx
    └── ReminderNotificationPopup.jsx, notificationConsumption.js
```

---

## File Inventory

### Backend — Chat

| File | Purpose | Key Exports |
|------|---------|-------------|
| `chat.model.js` | ChatMessage schema | `ChatMessage` |
| `conversation.model.js` | 2-participant threads | `Conversation` |
| `chat.service.js` | Send/get/delete messages, reactions, delivery/seen | Service functions |
| `conversation.service.js` | CRUD conversations, search, hide, permission-filtered lists | Service functions |
| `chat.controller.js` | HTTP handlers | Controller functions |
| `conversation.controller.js` | Conversation HTTP handlers | Controller functions |
| `chat.socket.js` | Socket handlers for chat events | Socket registration |
| `chat.routes.js` | Chat REST routes | `router` |
| `conversation.routes.js` | Conversation REST routes | `router` |

### Backend — Calls

| File | Purpose | Key Exports |
|------|---------|-------------|
| `call.service.js` | `assertCanCall` → permission check | Service functions |
| `call.socket.js` | WebRTC signaling handlers | Socket registration |
| `call.model.js` | Placeholder `{}` | No persisted call sessions |
| `call.routes.js` | Empty placeholder router | — |

### Backend — Groups

| File | Purpose | Key Exports |
|------|---------|-------------|
| `group.model.js` | Group, GroupJoinRequest, GroupMessage schemas | Models |
| `group.service.js` | Full group lifecycle | Service functions |
| `group.controller.js` | HTTP handlers | Controller functions |
| `group.socket.js` | Group messaging + group call sockets | Socket registration |
| `group.routes.js` | Group REST routes | `router` |

### Backend — Notifications

| File | Purpose | Key Exports |
|------|---------|-------------|
| `notification.model.js` | Notification schema | `Notification` |
| `notification.service.js` | Create + socket emit; consume/read/delete | Service functions |
| `notification.controller.js` | HTTP handlers | Controller functions |
| `notification.routes.js` | Notification REST routes | `router` |

### Backend — Uploads

| File | Purpose | Key Exports |
|------|---------|-------------|
| `upload.service.js` | MIME validation, Cloudinary response | Service functions |
| `upload.controller.js` | Upload handlers | Controller functions |
| `upload.routes.js` | `/uploads/audio`, `/uploads/media` | `router` |

### Backend — Sockets

| File | Purpose | Key Exports |
|------|---------|-------------|
| `socket.server.js` | Socket.io initialization | `initializeCommunicationSockets` |
| `socket.manager.js` | Central emit helpers, online user tracking | `emitNotification`, `emitNewMessage`, `emitTaskEvent`, etc. |
| `socket.auth.js` | JWT auth on socket handshake | Middleware |
| `communication.socket.js` | Presence handlers | Socket registration |

### Backend — Permissions

| File | Purpose | Key Exports |
|------|---------|-------------|
| `communicationPermission.service.js` | `canCommunicate` / `assertCanCommunicate` | Permission checks |

### Frontend

| File | Purpose |
|------|---------|
| `CommunicationHub.jsx` | Navigation cards to chat/groups/calls |
| `ChatPage.jsx` | Main chat UI with mobile panel switching |
| `ConversationList.jsx` | Conversation sidebar |
| `useChatSocket.js` | Chat-specific socket hooks |
| `socket.js` | Singleton Socket.io client (shared app-wide) |
| `chatApi.js` | REST API for chat/conversations |
| `groupApi.js` | REST API for groups |
| `notificationApi.js` | REST API for notifications |
| `useNotifications.js` | Notification state + socket listener |
| `NotificationBell.jsx` | Header notification dropdown |
| `GlobalCallHandler.jsx` | Incoming 1:1 call modal |
| `useWebRTC.js` | 1:1 WebRTC logic |
| `useGroupCall.js` | Mesh group call signaling |
| `GroupCallInviteHandler.jsx` | Incoming group call modal |

---

## Database Models

### ChatMessage (`chat/chat.model.js`)

| Field | Type | Notes |
|-------|------|-------|
| `senderId`, `receiverId` | ObjectId → User | |
| `message` | String | |
| `messageType` | enum | `text`, `image`, `video`, `file`, `document`, `voice`, `call` |
| `mediaUrl`, `fileName`, `fileSize` | String/Number | Media attachments |
| `replyTo`, `forwardedFrom` | ObjectId | Threading |
| `reactions[]` | embedded | `{ userId, emoji }` |
| `deletedFor[]` | [ObjectId] | Per-user soft delete |
| `status` | enum | `sent`, `delivered`, `seen` |
| `createdAt` | Date | |

### Conversation (`chat/conversation.model.js`)

| Field | Type | Notes |
|-------|------|-------|
| `participants[]` | [ObjectId] | Exactly 2 users |
| `lastMessage` | ObjectId → ChatMessage | |
| `hiddenFor[]` | [ObjectId] | Soft delete per user |
| `createdAt`, `updatedAt` | Date | |

### Group (`groups/group.model.js`)

| Field | Type | Notes |
|-------|------|-------|
| `name`, `description` | String | |
| `createdBy` | ObjectId → User | |
| `members[]` | embedded | `{ userId, role: admin|member, joinedAt }` |
| `hiddenFor[]`, `mutedFor[]` | [ObjectId] | Per-user settings |
| `createdAt` | Date | |

### GroupJoinRequest (`groups/group.model.js`)

| Field | Type | Notes |
|-------|------|-------|
| `groupId`, `userId` | ObjectId | |
| `status` | enum | `pending`, `approved`, `rejected` |
| `createdAt` | Date | |

### GroupMessage (`groups/group.model.js`)

Same media types as ChatMessage plus `deliveredTo[]`, `seenBy[]`.

### Notification (`notifications/notification.model.js`)

| Field | Type | Notes |
|-------|------|-------|
| `userId` | ObjectId → User | Required, indexed |
| `type` | enum | `chat`, `chat_message`, `group_message`, `task`, `system` |
| `conversationId`, `messageId`, `groupId` | ObjectId | Context refs |
| `taskId`, `callSessionId`, `emergencyId` | ObjectId | Entity refs |
| `entityType`, `entityId` | String/ObjectId | Generic entity |
| `fromUserId`, `toUserId` | ObjectId | |
| `title`, `message` | String | Required |
| `isRead` | Boolean | Default false, indexed |
| `createdAt` | Date | |

**Indexes:** Multiple compound indexes on `userId` + context fields.

### Placeholder models

- `call.model.js` — `{}` (no persisted call sessions)
- `upload.model.js` — `{}` (media in Cloudinary only)

---

## API Endpoints

Base: **`/api/communication`**. All routes use `auth` middleware unless noted.

### Root

| Method | Path | Handler |
|--------|------|---------|
| DELETE | `/conversation/:id` | `deleteConversation` — hides private conversation or group |

### Chat — `/chat`

| Method | Path | Handler |
|--------|------|---------|
| GET | `/chat/conversations` | List conversations |
| POST | `/chat/conversations` | Create conversation |
| POST | `/chat/conversations/resolve` | Resolve by ID or participant pair |
| GET | `/chat/conversations/:conversationId` | Get one conversation |
| GET | `/chat/search-users?query=` | Search allowed users |
| POST | `/chat/message` | Send message (REST — primary client path) |
| DELETE | `/chat/message/:id` | Delete message |
| POST | `/chat/message/:id/reaction` | React to message |
| POST | `/chat/voice-note/:id/reaction` | React to voice note |
| GET | `/chat/:userId` | Get messages with user |

### Legacy reaction mounts

| Method | Path | Handler |
|--------|------|---------|
| POST | `/api/messages/:id/reaction` | `reactToMessage` |
| POST | `/api/voice-notes/:id/reaction` | `reactToVoiceNote` |

### Calls — `/calls`

**Empty placeholder router** — all call logic is socket-only.

### Groups — `/groups` and `/group` (alias)

| Method | Path | Handler |
|--------|------|---------|
| POST | `/groups` | Create group (min 3 members) |
| GET | `/groups` | My groups |
| GET | `/groups/discover` | Discover groups (caregivers get `[]`) |
| GET | `/groups/create/search-users?query=` | Search users for initial members |
| POST | `/groups/add-member` | Direct add member |
| DELETE | `/groups/message/:id` | Delete group message |
| POST | `/groups/message/:id/reaction` | React to group message |
| PATCH | `/groups/requests/:requestId/approve` | Approve join request |
| PATCH | `/groups/requests/:requestId/reject` | Reject join request |
| GET | `/groups/:groupId/messages` | Fetch messages |
| POST | `/groups/:groupId/messages` | Send message (REST) |
| PATCH | `/groups/:groupId` | Update group details |
| DELETE | `/groups/:groupId` | Delete group |
| POST | `/groups/:groupId/exit` | Exit group |
| POST | `/groups/:groupId/transfer-admin-exit` | Transfer admin and exit |
| PATCH | `/groups/:groupId/mute` | Mute/unmute |
| POST | `/groups/:groupId/join-request` | Request to join |
| DELETE | `/groups/:groupId/join-request` | Cancel join request |
| GET | `/groups/:groupId/requests` | List pending requests (admin) |
| GET | `/groups/:groupId/search-users?query=` | Search addable users |
| DELETE | `/groups/:groupId/members/:userId` | Remove member |

### Notifications — `/notifications`

| Method | Path | Handler |
|--------|------|---------|
| GET | `/notifications` | List (limit 50) |
| DELETE | `/notifications` | Clear all for user |
| PATCH | `/notifications/consume` | Mark consumed by context |
| PATCH | `/notifications/:id/read` | Mark read |
| DELETE | `/notifications/:id` | Delete one |

### Uploads — `/uploads`

| Method | Path | Limits |
|--------|------|--------|
| POST | `/uploads/audio` | webm/mp3/wav, 10 MB, Cloudinary |
| POST | `/uploads/media` | image 8 MB, video 50 MB, file 15 MB |

---

## Services

| Service | Key responsibilities |
|---------|---------------------|
| `communicationPermission.service` | Role-based 1:1 communication rules |
| `conversation.service` | CRUD conversations, search, hide, permission-filtered lists |
| `chat.service` | Send/get/delete messages, reactions, delivery/seen markers |
| `call.service` | `assertCanCall` → permission check only |
| `group.service` | Full group lifecycle: create (min 3), discover, join requests, admin ops, messages |
| `notification.service` | Create + socket emit; consume/read/delete |
| `upload.service` | MIME validation, Cloudinary response shaping |
| `socket.manager` | Central emit helpers, online user tracking (`user:{userId}` rooms) |

---

## Frontend Architecture

```
App.jsx
├── NotificationProvider → useNotifications (REST + newNotification socket)
├── AuthenticatedGlobalOverlays
│   ├── CallStateProvider → GlobalCallHandler (incoming 1:1 calls)
│   ├── GroupCallInviteHandler (incoming group calls)
│   ├── AutoNotificationConsumer (auto-mark read on route)
│   └── ActionableTaskNotifications
└── Routes: /communication, /chat, /chat/:id, /groups, /groups/:id, /calls

Shared socket singleton: chat/services/socket.js → io('http://localhost:5000')
Used by: chat, calls, groups, notifications, dashboard, health, tasks, wellness
```

| Layer | Role |
|-------|------|
| Hub | `CommunicationHub.jsx` — navigation cards |
| API | `chatApi.js`, `groupApi.js`, `notificationApi.js` — Axios + JWT |
| Realtime | `useChatSocket.js`, `callSocket.js`, inline listeners | Socket.io |
| WebRTC | `useWebRTC.js` (1:1), `useGroupCall.js` (mesh) | STUN only |
| State | `CallStateContext`, `NotificationContext` | Global call/notification UI |

**Send path:** Private chat sends via **REST** (`POST /chat/message`), not `chat:send` socket. Group messages use **socket** (`group-message`) or REST.

---

## User Workflows

### Private Chat

```
Open /chat → load conversations (REST)
  → Select or create conversation
  → Load history: GET /chat/:userId
  → Send text/media/voice: upload to /uploads/* then POST /chat/message
  → Receiver gets newMessage socket
  → Delivery/seen: message:delivered / message:seen
  → Delete conversation: DELETE /api/communication/conversation/:id
```

### Private Calls (1:1)

```
Caller: getUserMedia → create offer → emit call-user
Receiver: CallStateContext shows modal
Accept: emit call-accepted with answer; ICE via ice-candidate
End: emit end-call → call log messages in chat thread
Permission: assertCanCall before signaling
```

### Groups

```
/groups — list mine + discover (senior/volunteer only for discover)
Create: min 3 members; creator = admin
Join: request/approve flow or direct add
Enter group: join-group-room socket
Messages: primarily group-message socket
Group call: group-call:start → invites → mesh WebRTC
Admin: approve/reject, remove members, transfer admin, mute, delete
```

---

## Realtime Architecture

### Connection & Presence

| Event | Direction | Description |
|-------|-----------|-------------|
| `user:online` | Server → broadcast | On connect / presence active |
| `user:offline` | Server → broadcast | On disconnect / presence inactive |
| `user:presence:active` | Client → Server | Tab visible |
| `user:presence:inactive` | Client → Server | Tab hidden |

**Rooms:** Each authenticated socket joins `user:{userId}`.

### Private Chat

| Event | Direction | Description |
|-------|-----------|-------------|
| `chat:send` | Client → Server | Saves message (unused by frontend) |
| `typing:start` / `typing:stop` | Client ↔ peer | Typing indicators |
| `message:delivered` / `message:seen` | Client → Server → sender | Read receipts |
| `newMessage` | Server → receiver | New 1:1 message |
| `message-deleted` | Server → user | Message deletion |
| `conversation-deleted` | Server → user | Hide conversation |
| `ITEM_REACTION_UPDATED` | Server → participants | Reaction changes |
| `newNotification` | Server → user | From notification.service |

### Private Calls

| Event | Direction | Description |
|-------|-----------|-------------|
| `call-user` | Client → Server → callee | Incoming call + offer |
| `call-accepted` | Client → Server → caller | Answer SDP |
| `ice-candidate` | Client ↔ peer | ICE trickle |
| `end-call` | Client → Server → peer | Terminate + call log |
| `call-error` | Server → initiator | Permission errors |

### Groups

| Event | Direction | Description |
|-------|-----------|-------------|
| `join-group-room` | Client → Server | Join `group:{id}` room |
| `group-message` | Client → Server → members | Send group message |
| `group:typing:start/stop` | Client → room | Group typing |
| `group-message:delivered/seen` | Client → Server → senders | Receipts |
| `group-updated` | Server → members | Settings/membership changes |
| `group-request-updated` | Server → admins/requester | Join request status |

**Group call events:** `group-call:start`, `group-call:invite`, `group-call:join`, `group-call:offer/answer/ice-candidate`, `group-call:user-joined/left`, `group-call:end`, `group-call:cancelled`.

### Cross-module emits via `socket.manager`

| Event | Source | Listeners |
|-------|--------|-----------|
| `SENIOR_LOCATION_UPDATED` | location.service | Dashboard.jsx |
| `SENIOR_TELEMETRY_UPDATED` | telemetry.simulator | useRealtimeVitals.js |
| `SENIOR_REMINDER_CHANGED` | health/reminder modules | Health pages, DashboardPanels |
| `MEDICATION_REMINDER_STATUS_UPDATED` | medication.service | MedicationPage |
| `task_*` events | task.service | TaskRequests, useNotifications |

---

## Module Dependencies

| Dependency | Usage |
|------------|-------|
| Authentication | JWT on REST and socket handshake |
| User Management | User model, linked relationships for permissions |
| Cloudinary | Media upload storage |
| Notifications (dispatcher) | Used by tasks, emergency, reminders via shared notification pipeline |
| Location | `SENIOR_LOCATION_UPDATED` on shared socket |
| Health | Reminder and telemetry events on shared socket |
| Tasks | Task events and actionable notifications |
| Emergency | Sends chat message + `emitNewMessage` on volunteer accept |

---

## Permissions & Roles

### 1:1 Communication (`communicationPermission.service.js`)

Action types: `chat`, `call`, `voice`.

| Sender → Receiver | Allowed? |
|-------------------|----------|
| Caregiver → linked Senior | Yes |
| Senior → linked Caregiver | Yes |
| Senior → Senior | Yes |
| Senior → Volunteer | Yes |
| Volunteer → Volunteer | Yes |
| Volunteer → Senior | Yes |
| All other pairs | **No** |

Caregivers cannot chat with volunteers or unrelated seniors directly.

### Groups (`group.service.js`)

- **Create / add members:** seniors and volunteers only (not caregivers)
- **Minimum size:** 3 members at creation
- **Senior adding caregiver:** only if in senior's `linkedCaregivers`
- **Discover groups:** caregivers get empty list
- **Join requests:** caregivers blocked
- **Admin-only:** approve/reject, remove members, delete group

---

## Dashboard Integrations

| Integration | Location | Behavior |
|-------------|----------|----------|
| App header | `AppHeader.jsx` | "Care Connect" nav + `NotificationBell` |
| Caregiver dashboard | `Dashboard.jsx` | `SENIOR_LOCATION_UPDATED` for linked senior |
| Task requests | `TaskRequests.jsx` | `resolveConversation` → navigate to chat |
| Nearby volunteers | `NearbyVolunteers.jsx` | Start chat from map |
| Emergency | `emergency.controller.js` | Chat message on volunteer accept |
| Health modules | Various | Share socket singleton |
| Login branding | `Login.jsx` | "Care, health, and Care Connect" |

No dedicated Care Connect tile in `dashboardRoleConfig.jsx` — access via header navigation.

---

## Known Extension Points

1. **`call.model.js` / `call.routes.js`** — Placeholders for persisted call history
2. **`upload.socket.js`** — Intended for upload progress events (empty)
3. **`chat:send` socket** — Alternative to REST (backend ready, frontend uses REST)
4. **`socket.manager`** — Central bus for any module needing user-targeted realtime
5. **`notification.service.createNotification`** — Used by chat, groups, tasks, reminders
6. **Group socket admin events** — Mirror REST for join/member ops over socket
7. **TURN server** — Add for NAT traversal (currently STUN only)

---

## Architecture Summary

### Current capabilities

- Full 1:1 chat with text, media, voice notes, replies, forwards, reactions, read receipts
- Soft-delete conversations and per-user message deletion
- WebRTC audio/video 1:1 calls with call logs in chat
- Group chat with admin workflow, join requests, mute, discover
- Mesh group calls with invite flow
- Cloudinary-backed uploads with type/size limits
- Unified notifications (chat, group, task, system/reminders)
- Role-based communication rules aligned with senior/caregiver/volunteer model
- Presence (online/offline/lastSeen) via socket
- Single shared socket reused app-wide
- Mobile panel-switching UX for chat (WhatsApp/Telegram style)

### Limitations

- **No REST call APIs** — calls are socket-only
- **No call session persistence** — in-memory maps on server
- **STUN only** — no TURN (NAT traversal may fail)
- **Known bug:** Senior ↔ Volunteer video calls — inconsistent receiver camera enable
- **Hardcoded localhost URLs**
- **README outdated** — says module unmounted
- **`chat:send` unused** by frontend
- **Caregivers** cannot create groups, discover groups, or request to join
- **Upload socket progress** not implemented
- **Notification model** lacks some payload fields (taskAction, alertType) — persisted notifications may lose context

### Important files

- `server/src/modules/communication/sockets/socket.manager.js` — central realtime bus
- `server/src/modules/communication/chat/chat.service.js` — messaging core
- `server/src/modules/communication/groups/group.service.js` — group lifecycle
- `server/src/modules/communication/permissions/communicationPermission.service.js` — role rules
- `client/src/features/communication/chat/services/socket.js` — shared socket singleton
- `client/src/features/communication/chat/pages/ChatPage.jsx` — primary chat UI
- `client/src/features/communication/notifications/useNotifications.js` — notification state

### Recommended starting points for future developers

1. **Add TURN server** before expanding video call usage
2. **Persist call sessions** in `call.model.js` for history/analytics
3. **Extend Notification schema** with `taskAction`, `alertType`, embedded entities
4. **Fix video call camera bug** documented in `DEV_NOTES.md`
5. **Consolidate legacy reaction routes** under `/chat`
