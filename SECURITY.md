# Security Policy

## Supported Versions

| Version | Supported          |
|---------|--------------------|
| 0.x     | ✅ (active development) |

## Reporting a Vulnerability

Hermes Express is a local-first development tool. It runs on your machine and communicates with a local Hermes Gateway. If you discover a security issue:

1. **Do not** open a public GitHub issue
2. Email the maintainer at duarte@hermes-express.dev
3. Include steps to reproduce, affected versions, and potential impact

Vulnerabilities are typically acknowledged within 48 hours and patched within 7 days.

## Security Design

### Local-first architecture
- The bridge server binds to `127.0.0.1:8643` only — not exposed to the network
- All credentials (API keys) are stored in `.env` at the project root
- The bridge does not expose authentication endpoints — it relies on the gateway's API key

### Path traversal protection
- All vault file operations check `_is_safe_vault_path()` to prevent directory escape
- Vault files are resolved against a configured root directory

### SQL injection prevention
- Dynamic column names use a whitelist (`_ALLOWED_RUN_FIELDS`)
- All user input is parameterized via SQLite `?` placeholders

### Report template

```
Subject: Hermes Express security vulnerability

Description:
Affected version:
Steps to reproduce:
Impact:
Suggested fix (optional):
```
