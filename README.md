<p align="center">
  <img src="public/assets/hero.jpeg" alt="Hermes Express" width="100%" />
</p>

<p align="center">
  <img src="public/assets/logo.jpeg" width="120" alt="Hermes Express Logo" />
</p>

<h1 align="center">Hermes Express</h1>

<p align="center">
  <b>A desktop UI for <a href="https://hermes-agent.nousresearch.com">Hermes Agent</a></b> — chat with your AI agents, manage tasks, browse your Obsidian vault, and monitor your Hermes stack.
</p>

<p align="center">
  <a href="https://github.com/hxzss/hermes-express"><img src="https://img.shields.io/github/stars/hxzss/hermes-express?style=flat&logo=github&color=4338CA" alt="Stars" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat&color=4338CA" alt="License" /></a>
  <a href="https://react.dev"><img src="https://img.shields.io/badge/React-19-4338CA?style=flat&logo=react" alt="React" /></a>
  <a href="https://vite.dev"><img src="https://img.shields.io/badge/Vite-6-4338CA?style=flat&logo=vite" alt="Vite" /></a>
</p>

Built with React + TypeScript + Vite, backed by a Python bridge server, and optionally packaged as a Tauri desktop app.

## Features

<table>
  <tr>
    <td width="50%" align="center">
      <img src="public/assets/hero.jpeg" alt="Hermes Express Dashboard" width="100%" />
      <br /><sub>Dashboard with live metrics and quick actions</sub>
    </td>
    <td width="50%" align="center">
      <img src="public/assets/hero.jpeg" alt="Task Board" width="100%" />
      <br /><sub>Kanban task board with drag-and-drop</sub>
    </td>
  </tr>
</table>

> **Note:** Replace these screenshots with actual app screenshots before publishing. The hero image is used as placeholder above.

- **Chat** — Full chat interface with streaming, tool call display, and per-session model selection
- **Task Board** — Kanban board backed by Hermes native tasks (drag & drop, create, edit, delete)
- **Cron Jobs** — Schedule and manage recurring Hermes tasks from the UI
- **Obsidian Vault** — Browse and search notes directly from Hermes Express
- **Swarm Debates** — Run multi-agent debates with configurable profiles and rounds
- **Dashboard** — Live system overview with metrics, models, agents, and event log
- **Model Catalog** — 20+ models from OpenAI Codex and OpenCode Go providers
- **Desktop App** — Optional Tauri build for a native window experience

## Prerequisites

- **Node.js** 20+ and npm
- **Python** 3.10+
- **Hermes Agent** running ([install guide](https://hermes-agent.nousresearch.com/docs/getting-started/installation))
- **Hermes Gateway** running on port 8642 (`hermes gateway run`)

### Optional

- An Obsidian vault for vault browsing features
- Tauri CLI (`cargo install tauri-cli`) for desktop builds
- OpenAI Codex or OpenCode Go subscription for additional models

## Quick Start

### Option 1: One-command setup (recommended)

```bash
bash setup.sh
```

This will check prerequisites, install dependencies, configure your environment, and build the project. Then:

```bash
# Start the Hermes Gateway (in one terminal)
hermes gateway run

# Start Hermes Express (in another terminal)
npm run dev
```

Open http://localhost:5173 in your browser.

### Option 2: Manual setup

```bash
# 1. Clone the repo
git clone https://github.com/hxzss/hermes-express.git
cd hermes-express

# 2. Install dependencies
npm install

# 3. Configure environment interactively
npm run setup:config
# This detects Hermes API key, gateway URL, vault path, DB paths, and writes .env

# 4. Make sure Hermes Gateway is running
hermes gateway run

# 5. Start the development server
npm run dev
```

Open http://localhost:5173 in your browser.

### Option 3: Let Hermes do it (AI-friendly)

If you have Hermes Agent running, just tell it:

> "Install and set up Hermes Express from this repository"

The AI agent can use `docs/AI_SETUP_PROMPT.md`; `npm run setup:config` also generates `.hermes/express-setup-prompt.md` with detected local paths.

### How it works

The command `npm run dev` automatically starts both:
- The **bridge server** (Python) on port 8643
- The **Vite dev server** (React) on port 5173

## Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_HERMES_API_KEY` / `API_SERVER_KEY` | auto-detected | Gateway API key from `~/hermes-data/.env` |
| `HERMES_GATEWAY_BASE` | `http://127.0.0.1:8642` | Gateway URL for the bridge server and Vite proxy |
| `HERMES_HOME` | `~/hermes-data` | Hermes data directory |
| `HERMES_AGENT_ROOT` | `~/hermes-data/hermes-agent` | Hermes Agent checkout/root used by bridge helpers |
| `HERMES_EXPRESS_DB` | `~/hermes-data/hermes-express.db` | SQLite database path |
| `HERMES_KANBAN_DB` | `~/hermes-data/kanban.db` | Native Hermes Kanban database path |
| `VITE_OBSIDIAN_VAULT_PATH` / `HERMES_VAULT_PATH` | auto-detected | Vault path used by UI and bridge safety checks |
| `HERMES_EXPRESS_INCLUDE_PATHS` | (empty) | Optional comma-separated project/docs paths for agent setup context |

### Settings Panel

Open Settings (Ctrl+8) to configure:
- **Theme** — Dark, Light, or SciFi mode
- **Connection** — API endpoint and key, saved to `.env` when you click Save
- **Paths** — vault path and optional project/context paths for local agent setup
- **Default Model** — Model for new chat sessions
- **Chat Width** — Normal (900px), Wide (1200px), or Full

## Architecture

```
┌─────────────────────────────────────────────────┐
│                   Browser / Tauri                │
│  ┌─────────┐ ┌──────────┐ ┌──────┐ ┌─────────┐ │
│  │  Chat   │ │Dashboard │ │Tasks │ │  Vault  │ │
│  │   UI    │ │   UI     │ │ UI   │ │   UI    │ │
│  └────┬────┘ └────┬─────┘ └──┬───┘ └────┬────┘ │
│       │           │          │           │       │
│  ┌────┴───────────┴──────────┴───────────┴────┐ │
│  │          Zustand Stores (8 stores)         │ │
│  └────────────────┬───────────────────────────┘ │
│                   │                              │
│  ┌────────────────┴───────────────────────────┐ │
│  │     API Clients (api.ts, appApi.ts,        │ │
│  │     bridge.ts, dashboard.ts, cron.ts)      │ │
│  └────────────────┬───────────────────────────┘ │
└───────────────────┼─────────────────────────────┘
                    │
         ┌──────────┴──────────┐
         │  Vite Proxy (:5173)  │
         ├──────────┬──────────┤
         │  /api/*  │ /bridge/*│
         └────┬─────┴────┬─────┘
              │          │
    ┌─────────▼─┐  ┌────▼────────┐
    │  Hermes   │  │  Bridge     │
    │  Gateway  │  │  Server     │
    │  (:8642)  │  │  (:8643)    │
    └─────┬─────┘  └────┬────────┘
          │             │
    ┌─────▼─────┐  ┌────▼────────┐
    │  Hermes   │  │  SQLite DB  │
    │  Agent    │  │  (sessions, │
    │  CLI      │  │   runs,     │
    └───────────┘  │   events)   │
                   └─────────────┘
```

## Desktop Build (Tauri)

```bash
# Install Tauri dependencies (Ubuntu/Debian)
sudo apt-get install libwebkit2gtk-4.1-dev build-essential curl wget file libssl-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev

# Build the desktop app
npm run tauri build
```

The desktop app provides:
- Native window with system tray
- Menu bar with keyboard shortcuts
- Direct localhost connections (no proxy needed)
- Window state persistence

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| Ctrl+1 | Chat |
| Ctrl+2 | Task Board |
| Ctrl+3 | Agent Pool |
| Ctrl+4 | Swarm Debates |
| Ctrl+5 | Cron Jobs |
| Ctrl+6 | Vault Browser |
| Ctrl+7 | Dashboard |
| Ctrl+8 | Settings |
| Ctrl+B | Toggle sidebar |
| Ctrl+N | Start new chat |
| Ctrl+K | Search sessions |
| Shift+E | Emergency panel |

## Development

```bash
# Type check
npm run build

# Lint
npm run lint

# Dev server (starts bridge + Vite)
npm run dev
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, TypeScript 6, Vite 8 |
| State | Zustand 5 |
| Styling | Tailwind CSS 4 |
| Icons | Lucide React |
| Markdown | react-markdown, rehype, remark |
| Diagrams | Mermaid, Cytoscape |
| Drag & Drop | dnd-kit |
| Animations | Motion |
| Desktop | Tauri v2 |
| Backend | Python 3, SQLite |
| Gateway | Hermes Agent |

## Related Projects

- [Hermes Agent](https://hermes-agent.nousresearch.com) — The AI agent platform
- [Hermes Workspace](https://github.com/nousresearch/hermes-workspace) — Alternative web UI
- [Hermes WebUI](https://github.com/nousresearch/hermes-webui) — Browser-based interface

## License

MIT
