# Changelog

## v0.5.1 (2026-05-09) — Priority 1 WebUI Features

### i18n System
- i18n setup with `t()` helper, English + European Portuguese (PT-PT)
- `src/lib/i18n.ts` with 200+ keys covering all UI chrome
- Locale auto-detection from `navigator.language`, persisted to localStorage
- Language selector in Settings panel (English / Português)
- `I18nProvider` component syncs locale changes across the app
- Zustand settingsStore extended with `locale` field

### Offline Banner & Auto-Reconnect
- `OfflineBanner` component — `/v1/status` health probe every 3s
- Shows "Connection lost" banner after 2 consecutive failures
- "Retry now" button for manual reconnection
- `onBridgeReconnect()` event emitter for cross-component notifications
- Slide-down CSS animation
- TaskBoard re-fetches when bridge recovers

### Kanban Drag-Drop Cleanup
- New `set_task_kanban_status()` in bridge.py — handles claim fields cleanup
- Moving OFF `running` → clears `claim_lock`, `claim_expires`, `worker_pid`, `current_run_id`
- Moving INTO `running` → rejected with 400 (use kanban claim instead)
- Updates both kanban.db `tasks.status` AND task_results `display_status`
- Closes active app_runs when leaving running state
- WebUI-compatible status transition semantics

### Kanban Smart Polling (instead of SSE)
- New `GET /v1/kanban/events?since=<event_id>` endpoint
- Queries kanban.db `task_events` table — returns only new events
- Returns `{changed, latest_event_id}` — lightweight smart poll
- Frontend polls every 3s instead of full board every 5s
- Only re-fetches full board when `changed=true`
- Azure SQLite-backed, uses same DB as Hermes agent — zero sync issues

### Build
- 6 new files, 8 modified
- Python bridge compiles clean, TypeScript strict build passes
- 0 warnings (pre-existing INEFFECTIVE_DYNAMIC_IMPORT for bridge.ts only)

### Task Board & Kanban Overhaul

- **Task column advancement**: Run/Play button advances one column only (To Do → Ready → In Progress → Review → Done). No agent-selection modal.
- **Silent background execution**: Starting agents now happens silently when a task enters In Progress, using assigned profiles and hidden background runs.
- **Auto-polling while In Progress**: TaskBoard auto-polls the bridge every 5s while any task is In Progress, so completed work moves to Review without manual reload.
- **Task Detail Panel**: New `TaskDetailPanel` shows per-agent status, model, event count, latest update time, streamed/final output, and stale-run warnings when clicking a task.
- **Task descriptions in all columns**: Task cards now show descriptions in every column, not just in the card view.
- **Icon-only Stop button**: Changed visible Stop to an icon-only Square button with tooltip/ARIA label, keeping card layout clean.
- **Stop/cancel semantics**: Interrupted/cancelled runs don't promote tasks to Review. Only tasks with at least one completed run (or with output) advance to Review.
- **Read-time reconciliation**: bridge.py corrects tasks with all linked runs completed to Review instead of staying stuck In Progress.
- **Task execution via bridge**: New `POST /v1/tasks/execute` endpoint with model mapping. Task-specific run APIs (`/v1/tasks/:id/runs`).

### Bridge & Backend Reliability

- **Deadlock fix**: Changed `_db_lock` from `threading.Lock()` to `threading.RLock()`. `next_task_number()` now reuses the caller's SQLite connection to prevent `database is locked` errors that froze `/v1/tasks`.
- **Startup recovery**: `recover_nonterminal_app_runs()` scans for `running`/`queued` app_runs on startup, polls the gateway, finalizes completed runs, reattaches live gateway runs with a polling worker, and marks missing gateway runs as `cancelled` with interruption reason.
- **Vite bridge restart fix**: Bridge plugin now restarts bridge.py on **any** child exit while Vite is alive (including signal exits / code=null), not just non-zero numeric exits. Added `shuttingDown` flag + `restartTimer` to prevent restart loops on intentional shutdown.
- **DB schema migrations**: Added `task_sequence`, `task_results`, `task_id` column on `app_runs`, `hidden` column on `sessions`, `display_status` column on `task_results`, WAL journal mode.
- **SQL injection hardening**: Parameterized queries throughout bridge.py.
- **Signal handling**: `SIGTERM` → graceful DB cleanup. Bridge now imports `signal`.

### Agent Pool & Agent Management

- **Real process management**: `AgentPool` now tracks real agent PIDs via bridge (`/v1/agents`), showing PID, model, status, uptime.
- **Start/stop agents**: Start background agent processes from AgentPool UI. Stop/kill by PID.
- **Agent freeze/unfreeze/reset**: EmergencyPanel now calls real bridge endpoints for cancel (SIGTERM), kill, freeze, unfreeze, reset.
- **StopAgent / KillAgent in store**: Added `stopAgent(id)`, `toggleAgentFreeze(id)`, `resetAgent(id)`, `killAgent(id)` to agentsStore.ts.
- **Agent pool filtering**: Search/status filter in AgentPool, showing `can_start` from bridge.

### UI & UX Improvements

- **Active view persistence**: Current tab/view survives page reload (saved to localStorage).
- **Live notification system**: New `notificationStore` + notification dropdown in TopBar with unread count badge. Notifications for task completion, agent errors, cron events.
- **Chat draft persistence**: Draft text is saved to localStorage per-session (`chat-draft-{sessionId}`) and restored on reload. Cleared on send.
- **Archive page**: New `ArchivePage` component with archived task list, archivable from TaskBoard.
- **Emergency panel rewrite**: Real agent kill/stop API calls instead of mock state changes. Confirmation dialogs, action log.
- **Session hiding**: Sessions can be hidden (`hidden` column in DB), filtered from the main list.
- **SwarmView**: Visual polish to swarm/debate view, better state handling.

### API & TypeScript Layer

- **bridge.ts overhaul**: `BridgeTask` type aligned with kanban's actual JSON shape (body, assignee, priority as int, timestamps as Unix seconds). `createTask()` now accepts description, assigneeProfiles, status. `updateTaskBridge()` only sends supported fields (assignee, status).
- **Agents API**: `fetchAgents()` returns real bridge data (pid, uptime_seconds, can_start).
- **New types**: `BridgeTaskRun`, `BridgeTaskResult`, `TaskRunEvent` types added.
- **State fallbacks**: Hydration fallback `assignee_profile || assignee` in tasksStore.

### Infrastructure

- **vault-reorg.py**: Script for automated Obsidian vault maintenance (duplicate detection, archive of implemented plans, wikilink updates).
- **test_server.py**: Simple HTTP test server for manual bridge endpoint testing.

### Known Issues (carried forward)

- 4 dead component files not imported anywhere: `ResizableQuickNotes.tsx`, `ThinkingBubble.tsx`, `ToolCallGroup.tsx`, `ToolCallPanel.tsx` (superseded by CollapsibleThought pattern)
- 1 dead store: `conductorStore.ts` — exported but never imported (conductor missions remain mock/simulated)
- Vite warns about `[INEFFECTIVE_DYNAMIC_IMPORT]` for `src/lib/bridge.ts` (both statically and dynamically imported)
- Bundle size: ~1,095KB main bundle (acceptable for feature-rich desktop app)
- Rust toolchain required for Tauri build (`cargo check` not available in CI)
