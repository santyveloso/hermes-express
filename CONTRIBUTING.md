# Contributing to Hermes Express

Thanks for considering contributing! This project is a UI for [Hermes Agent](https://hermes-agent.nousresearch.com), built with React + Vite + a Python bridge server.

## Getting Started

1. Fork the repo and clone your fork
2. Run `npm install`
3. Run `npm run setup:config -- --yes` to generate `.env` with defaults
4. Make sure Hermes Gateway is running (`hermes gateway run`)
5. Start development: `npm run dev`

See [README.md](README.md) for full setup instructions.

## Codebase Overview

```
hermes-desktop/
├── src/
│   ├── components/   # React components (30+ files)
│   ├── stores/       # Zustand state stores
│   ├── lib/          # API clients & utilities
│   ├── types/        # TypeScript type definitions
│   └── test/         # Vitest tests
├── bridge.py         # Python bridge server (backend API)
├── scripts/          # Utility scripts
└── .github/          # CI workflows
```

- **Frontend** talks to the bridge via Vite proxy (`/bridge/*`)
- **Bridge** (Python) proxies to Hermes Gateway (`:8642`) and stores data in SQLite

## Development Workflow

### Branch naming

```
feat/description     — new features
fix/description      — bug fixes
refactor/description — code restructuring
docs/description     — documentation
```

### Before committing

```bash
npm run build    # TypeScript check + Vite build
npm run lint     # ESLint
npm test         # Vitest
```

Make sure all three pass. CI will enforce this.

### Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: add vault note creation
fix: handle empty session on reconnect
refactor: extract audio capture to hook
docs: update README with new keyboard shortcuts
```

## What Needs Help

Check the [issues](https://github.com/hxzss/hermes-express/issues) page for open bugs and feature requests. Priority areas:

- **Test coverage** — bridge API tests, component tests, Playwright E2E
- **Chat parity** — file upload, web search, session export, prompt library
- **Vault editor** — create/edit/delete notes from the vault browser
- **Polishing** — error states, loading skeletons, empty states that teach
- **Docs** — provider configuration guide, troubleshooting guide

## Questions?

Open a [discussion](https://github.com/hxzss/hermes-express/discussions) or check the [Hermes Agent docs](https://hermes-agent.nousresearch.com/docs).
