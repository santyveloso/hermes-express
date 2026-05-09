#!/usr/bin/env python3
"""Minimal vault bridge — serves vault file operations at port 8643.

The Hermes Express dev server (npm run dev) needs this to access the
Obsidian vault when not running inside Tauri. The vault.ts code expects
endpoints at http://localhost:8643/v1/vault/...

Usage: python scripts/vault-bridge.py
"""
import http.server
import json
import os
import urllib.parse
import fnmatch

# ── Configuration ──────────────────────────────────────────────────────────
PORT = 8643
VAULT_ROOTS = [
    os.environ.get("OBSIDIAN_VAULT_PATH", ""),
    os.environ.get("HERMES_VAULT_PATH", ""),
    os.path.expanduser("~/Documents/Obsidian Vault"),
    os.path.expanduser("~/Hermes/Hermes"),
]

# Filter out empty/non-existent paths and pick the first that exists
VAULT_ROOT = next((p for p in VAULT_ROOTS if p and os.path.isdir(p)), None)

if not VAULT_ROOT:
    print("ERROR: No Obsidian vault found. Set OBSIDIAN_VAULT_PATH or check paths.")
    exit(1)

print(f"Vault bridge at http://localhost:{PORT}")
print(f"Serving vault: {VAULT_ROOT}")


# ── Helpers ────────────────────────────────────────────────────────────────
def list_vault_files(path: str) -> list[dict]:
    """List directory entries, returning JSON-compatible dicts."""
    if not os.path.isdir(path):
        return []
    entries = []
    try:
        for name in sorted(os.listdir(path)):
            if name.startswith("."):
                continue
            full = os.path.join(path, name)
            try:
                st = os.stat(full)
                entries.append({
                    "name": name,
                    "path": full,
                    "is_dir": os.path.isdir(full),
                    "is_markdown": name.endswith(".md"),
                    "size": st.st_size,
                })
            except OSError:
                continue
    except OSError:
        return []
    # Sort: directories first, then alphabetically
    entries.sort(key=lambda e: (not e["is_dir"], e["name"].lower()))
    return entries


def read_vault_file(path: str) -> str | None:
    """Read a file's contents."""
    try:
        with open(path, "r", encoding="utf-8") as f:
            return f.read()
    except (OSError, UnicodeDecodeError):
        return None


def search_vault(root: str, query: str, max_depth: int = 5) -> list[dict]:
    """Recursively search for markdown files matching query."""
    results = []
    query_lower = query.lower()
    for dirpath, dirnames, filenames in os.walk(root):
        depth = dirpath.replace(root, "").count(os.sep)
        if depth > max_depth:
            dirnames.clear()
            continue
        # Skip hidden dirs
        dirnames[:] = [d for d in dirnames if not d.startswith(".")]
        for name in filenames:
            if name.startswith("."):
                continue
            if query_lower in name.lower() and name.endswith(".md"):
                full = os.path.join(dirpath, name)
                try:
                    st = os.stat(full)
                    results.append({
                        "name": name,
                        "path": full,
                        "is_dir": False,
                        "is_markdown": True,
                        "size": st.st_size,
                    })
                except OSError:
                    continue
    results.sort(key=lambda e: e["name"].lower())
    return results


# ── HTTP Handler ──────────────────────────────────────────────────────────
class VaultHandler(http.server.BaseHTTPRequestHandler):
    def _send_json(self, data: object, status: int = 200):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def _send_text(self, text: str, status: int = 200):
        body = text.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def _send_error(self, msg: str, status: int = 404):
        self._send_json({"error": msg}, status)

    def _parse_path(self, url: str) -> str:
        """Resolve a URL-encoded absolute path, or relative path under vault root."""
        raw = urllib.parse.unquote(url)
        if raw.startswith("/"):
            return raw
        return os.path.join(VAULT_ROOT, raw)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        params = urllib.parse.parse_qs(parsed.query)
        path = parsed.path

        if path == "/v1/vault/root":
            return self._send_json({"root": VAULT_ROOT})

        elif path == "/v1/vault/list":
            dirpath = params.get("path", [VAULT_ROOT])[0]
            resolved = self._parse_path(dirpath)
            entries = list_vault_files(resolved)
            return self._send_json({"entries": entries, "path": resolved})

        elif path == "/v1/vault/read":
            filepath = params.get("path", [""])[0]
            if not filepath:
                return self._send_error("Missing path parameter")
            resolved = self._parse_path(filepath)
            if not os.path.isfile(resolved):
                return self._send_error(f"File not found: {resolved}")
            content = read_vault_file(resolved)
            if content is None:
                return self._send_error("Failed to read file")
            return self._send_json({"content": content, "path": resolved})

        elif path == "/v1/vault/search":
            query = params.get("q", [""])[0]
            root = params.get("root", [VAULT_ROOT])[0]
            if not query:
                return self._send_json({"results": []})
            resolved_root = self._parse_path(root)
            results = search_vault(resolved_root, query)
            return self._send_json({"results": results, "query": query})

        elif path == "/health":
            return self._send_json({"status": "ok", "vault": VAULT_ROOT})

        else:
            self._send_error("Not found")

    def log_message(self, fmt, *args):
        print(f"[vault-bridge] {args[0] if args else fmt}")


if __name__ == "__main__":
    server = http.server.HTTPServer(("0.0.0.0", PORT), VaultHandler)
    print(f"Serving vault bridge on port {PORT}...")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down.")
        server.server_close()
