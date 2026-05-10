# Hermes Express — Use Cases

> Real-world scenarios you can accomplish with Hermes Express. Each use case shows the user's goal, what they do, and what happens.

---

## 💬 Chat & Assistant

### Ask a question and get a streaming answer
**User says:** "Explain quantum computing in simple terms"
**What happens:** Hermes streams the response token-by-token. You see thinking steps (tool calls, reasoning) in real time. Full markdown rendering with code blocks, tables, and diagrams.

### Fork a conversation to explore alternatives
**User says:** "I want to keep this thread but try a different angle"
**What they do:** Hover the session in the sidebar → click the fork icon (📋). A new session is created with all messages duplicated, titled "(fork)".

### Regenerate a response
**User says:** "That wasn't quite right, try again"
**What they do:** Hover any assistant message → click the regenerate icon (🔄). The last user message is re-sent and a new response is generated.

### Export a conversation as Markdown
**User says:** "I want to save this chat as a document"
**What they do:** Hover the session in the sidebar → click the download icon (⬇️). A `.md` file is downloaded with the full conversation history.

### Voice dictation for hands-free input
**User says:** "I want to speak instead of type"
**What they do:** Click the mic button in the chat input → speak. Web Speech API transcribes in real-time. Select your language in Settings → Voice & Dictation.

---

## 📋 Task Board

### Create and track work items
**User says:** "I need to track my development tasks"
**What they do:** Go to Tasks view → click "New Task" → fill in title, description, assignee. Tasks appear in the Kanban board with columns: To Do, In Progress, Review, Done.

### Drag tasks between columns
**User says:** "This task is now in progress"
**What they do:** Drag the task card from "To Do" to "In Progress". The status is persisted to Hermes native Kanban.

### Assign multiple agents to a task
**User says:** "I need two agents to work on this"
**What they do:** Open a task → select "Assign Agents" → pick profiles. Each agent gets a chat session with the task prompt.

### Archive completed tasks
**User says:** "Clean up the board, keep the history"
**What they do:** Click the archive button on a done task. It disappears from the board but is stored in the Archive view.

---

## 🤖 Agent Pool

### Start a specialized agent
**User says:** "I need a coding assistant that knows Python"
**What they do:** Go to Agents view → pick "codex-python" → click Start. The agent starts in the background as a dedicated process.

### Monitor agent health
**User says:** "Is my agent still running?"
**What they do:** Look at the Agent Pool — status dots show: green (idle), yellow (busy), red (stopped/error). Each agent shows its model and uptime.

### Emergency stop all agents
**User says:** "Everything is going wrong, kill all agents"
**What they do:** Press Ctrl+Shift+E → Emergency Panel → "Stop All Agents". All running agent processes are terminated.

---

## 🔄 Swarm Debates

### Run a multi-agent debate
**User says:** "I want two AIs to argue different sides of an argument"
**What they do:** Go to Swarm view → select "Debate" pattern → pick 2+ agents → enter a question → click Start. Agents take turns responding, building toward consensus.

### Critic-review a proposal
**User says:** "I want one agent to propose and another to critique"
**What they do:** Select "Critic" pattern → assign roles (proposer + critic). The proposer drafts, the critic reviews, iterating until refined.

### Vote on the best answer
**User says:** "Have multiple agents solve this independently and pick the best"
**What they do:** Select "Voting" pattern → pick 3+ agents. Each solves independently, then votes on the best result.

---

## ⏰ Cron Jobs

### Schedule recurring agent tasks
**User says:** "Every morning, summarize my unread notifications"
**What they do:** Go to Cron Jobs → "New Job" → set schedule `0 9 * * *` → pick an agent → write the prompt. Runs automatically every day at 9 AM.

### Set a watchdog script
**User says:** "Alert me if disk usage goes above 90%"
**What they do:** Create a cron job → attach a script (shell or Python) → set check interval. The script runs silently and only messages you when the threshold is exceeded.

### Pause/resume scheduled jobs
**User says:** "Pause the backup job while I'm debugging"
**What they do:** Click the pause button on the cron job card. It stays configured but won't run until resumed.

---

## 📁 Vault Browser

### Browse and search your Obsidian vault
**User says:** "I need to find my notes on React hooks"
**What they do:** Go to Vault view → type "React hooks" in the search bar. Results appear in real-time from your Obsidian vault.

### Create a new note
**User says:** "Quick note: I just had an idea"
**What they do:** Click the "+" button in the vault sidebar → type the note name → press Enter. A new markdown file is created in the current directory.

### Edit a note inline
**User says:** "This needs updating"
**What they do:** Open a note → click "Edit" → edit the markdown in the textarea → click "Save". The file is written back to the vault via the bridge.

### Delete a note
**User says:** "This note is outdated, remove it"
**What they do:** Open the note → click the trash icon → confirm deletion. The file is removed from the vault (with path-safety checks).

---

## 📊 Dashboard

### Monitor system health
**User says:** "Is everything running?"
**What they do:** Go to Dashboard → see API status, platform connections, active models, agent pool state. All KPIs auto-refresh every 15 seconds.

### Check recent activity
**User says:** "What's been happening?"
**What they do:** Scroll to the System Action Log → filter by Runs, Errors, or Tools → or type in the search box to find specific events.

### View task distribution
**User says:** "How are my tasks distributed?"
**What they do:** Look at the Kanban mini-panel on the dashboard — each column shows its task count with a progress row and percentage.

---

## ⚙️ Settings & Configuration

### Change theme
**User says:** "I prefer dark/light/scifi mode"
**What they do:** Settings → Theme → pick Dark, Light, or SciFi. The UI updates immediately with the new color scheme.

### Configure connection
**User says:** "I need to point to a different gateway"
**What they do:** Settings → Connection → update API Endpoint and API Key → click Save. Values are persisted to `.env`.

### Set vault path
**User says:** "My vault is in a custom location"
**What they do:** Settings → update "Vault Path" → Save. The vault browser and file safety checks use this path.

### Change dictation language
**User says:** "I want to dictate in Portuguese"
**What they do:** Settings → Voice & Dictation → select "Português (Portugal)". The Web Speech API uses this language for transcription.

---

## 🚀 Getting Started

### First-time setup
**User says:** "I just cloned the repo, how do I start?"
**What they do:**
```bash
bash setup.sh              # auto-detect paths, install, build
hermes gateway run         # start the Hermes Gateway
npm run dev                # start Hermes Express (bridge + UI)
```
Open http://localhost:5173.

### Connect your Obsidian vault
**User says:** "I want to browse my notes"
**What they do:** Either run `npm run setup:config` to auto-detect the vault path, or set it manually in Settings → Vault Path.
