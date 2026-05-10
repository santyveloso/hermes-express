# Hermes Express — AI Setup Guide

## First-time setup

1. Check prerequisites:
   ```bash
   node --version  # needs 20+
   python3 --version  # needs 3.10+
   hermes --version  # needs Hermes Agent installed
   ```

2. Install dependencies and build:
   ```bash
   npm install
   npm run build
   ```

3. Configure environment:
   ```bash
   npm run setup:config
   # Interactive: asks for gateway, Hermes data/root, vault, and extra project paths.
   # Non-interactive: npm run setup:config -- --yes
   ```

4. Start everything:
   ```bash
   # Terminal 1: Hermes Gateway
   hermes gateway run

   # Terminal 2: Bridge + Vite (auto-starts both)
   npm run dev
   ```

## Project structure

```
hermes-desktop/
├── src/
│   ├── components/    # React components (30 files)
│   ├── stores/        # Zustand state stores (8 files)
│   ├── lib/           # API clients & utilities (8 files)
│   ├── types/         # TypeScript types (2 files)
│   └── test/          # Vitest tests
├── bridge.py          # Python bridge server (backend)
├── scripts/           # Utility scripts
└── .github/           # CI workflows
```

## Key commands

| Command | What it does |
|---------|-------------|
| `npm run setup:config` | Detect/write local .env, ask for machine-specific paths |
| `npm run dev` | Start bridge + Vite dev server |
| `npm run build` | TypeScript check + Vite production build |
| `npm test` | Run Vitest tests |
| `npm run lint` | ESLint check |
| `python3 bridge.py` | Start bridge server only (port 8643) |

## Architecture

- Frontend (React) talks to bridge (Python) via Vite proxy `/bridge/*`
- Bridge talks to Hermes Gateway at `localhost:8642`
- Bridge stores sessions, messages, runs in SQLite at `~/hermes-data/hermes-express.db`
- Vite proxy: `/api/*` → Gateway `:8642`, `/bridge/*` → Bridge `:8643`

## API clients

- `src/lib/api.ts` — direct gateway API calls (health, models, chat completions)
- `src/lib/appApi.ts` — bridge app API (chat/send, runs, sessions, events)
- `src/lib/bridge.ts` — bridge utility API (model catalog, tasks, agents, cron, profiles)
- `src/lib/dashboard.ts` — dashboard metrics + health
- `src/lib/vault.ts` — Obsidian vault operations
- `src/lib/cron.ts` — cron job management

## State stores

- `chatStore.ts` — sessions, messages, streaming, folders, hydration
- `tasksStore.ts` — task CRUD with bridge sync
- `agentsStore.ts` — agent pool management
- `cronStore.ts` — cron job list/manage
- `settingsStore.ts` — user preferences
- `toastStore.ts` — toast notifications

## Common tasks

### Add a new view
1. Create component in `src/components/`
2. Add to `ViewType` in `SessionSidebar.tsx`
3. Add route in `App.tsx`
4. Add keyboard shortcut in `App.tsx` handleKeyDown

### Add a new bridge endpoint
1. Add handler in `bridge.py` do_GET/do_POST/do_PATCH/do_DELETE
2. Add API function in `src/lib/bridge.ts` or `src/lib/appApi.ts`

### Add a new model provider
1. Edit `MODEL_PROVIDER_META` in `bridge.py`
2. Add `provider_model_ids()` support if needed
