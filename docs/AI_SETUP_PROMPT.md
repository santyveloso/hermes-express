# Hermes Express — AI Setup Prompt

Use this when asking an AI agent to set up Hermes Express on a new machine.

```text
Set up Hermes Express on this machine so it runs without manual endpoint/path edits.

Before editing files, ask me for any missing values:

1. Hermes Gateway URL
   - Default: http://127.0.0.1:8642
   - Use this unless my gateway runs elsewhere.

2. Hermes data directory
   - Default: ~/hermes-data
   - Must contain Hermes Agent config/data.

3. Hermes Agent root
   - Default: ~/hermes-data/hermes-agent
   - Needed by Hermes Express bridge helpers.

4. Vault path
   - Ask which Obsidian/Hermes vault I want Hermes Express to browse.
   - On WSL, Windows paths should become /mnt/c/Users/... paths.

5. Extra project/context paths
   - Ask which repos/docs/folders I want agents to include as context later.
   - Save as a comma-separated list.

Then run:

npm run setup:config
npm install
npm run build
npm run dev

Verify:

- .env exists and does not contain another user's machine-specific paths.
- HERMES_GATEWAY_BASE points to the live gateway.
- VITE_HERMES_API_KEY/API_SERVER_KEY are copied from my Hermes Agent config if present.
- HERMES_VAULT_PATH and VITE_OBSIDIAN_VAULT_PATH point to my chosen vault.
- HERMES_HOME, HERMES_AGENT_ROOT, HERMES_EXPRESS_DB, and HERMES_KANBAN_DB are valid on this machine.
- Open http://localhost:5173 and check Settings → Connection/Paths.
```
