#!/usr/bin/env python3
"""Hermes Express Bridge — companion API for the Hermes Express App."""
import json, os, signal, subprocess, sys, threading, time, uuid, re, tempfile, sqlite3
import yaml
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from collections import defaultdict
from urllib.parse import urlparse, parse_qs
from urllib import request, error

from concurrent.futures import ThreadPoolExecutor, as_completed
# Local Whisper (faster-whisper) — lazy-loaded singleton
_whisper_model = None
_whisper_model_name = None

def _get_whisper_model(model_name="base"):
    global _whisper_model, _whisper_model_name
    if _whisper_model is None or _whisper_model_name != model_name:
        from faster_whisper import WhisperModel
        import logging
        logging.getLogger("faster_whisper").setLevel(logging.WARNING)
        _whisper_model = WhisperModel(model_name, device="cpu", compute_type="int8")
        _whisper_model_name = model_name
    return _whisper_model

PORT = 8643

def load_local_env():
    for path in [os.path.join(os.getcwd(), ".env"), os.path.expanduser("~/hermes-data/.env")]:
        if not os.path.exists(path):
            continue
        try:
            with open(path, encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line or line.startswith("#") or "=" not in line:
                        continue
                    key, value = line.split("=", 1)
                    os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))
        except Exception:
            pass

load_local_env()
API_KEY = os.environ.get("VITE_HERMES_API_KEY") or os.environ.get("API_SERVER_KEY", "")
GATEWAY_BASE = os.environ.get("HERMES_GATEWAY_BASE", "http://127.0.0.1:8642")
DB_PATH = os.path.expanduser(os.environ.get("HERMES_EXPRESS_DB") or "~/hermes-data/hermes-express.db")
KANBAN_DB_PATH = os.path.expanduser(os.environ.get("HERMES_KANBAN_DB") or "~/hermes-data/kanban.db")
VAULT_BASE = (
    os.environ.get("HERMES_VAULT_PATH")
    or os.environ.get("VITE_OBSIDIAN_VAULT_PATH")
    or os.environ.get("OBSIDIAN_VAULT_PATH", "")
)
ENV_PATH = os.path.join(os.getcwd(), ".env")
SETUP_ENV_KEYS = {
    "VITE_HERMES_API_KEY", "API_SERVER_KEY", "HERMES_GATEWAY_BASE", "HERMES_HOME",
    "HERMES_AGENT_ROOT", "HERMES_EXPRESS_DB", "HERMES_KANBAN_DB",
    "VITE_OBSIDIAN_VAULT_PATH", "HERMES_VAULT_PATH", "HERMES_EXPRESS_INCLUDE_PATHS",
    "HERMES_EXPRESS_SETUP_COMPLETE",
}
MAX_BODY_SIZE = 5 * 1024 * 1024  # 5MB max request body
_ALLOWED_RUN_FIELDS = frozenset({"status", "output", "error", "gateway_run_id", "updated_at"})
# Re-entrant because some handlers call DB helpers (for example next_task_number())
# while already holding the app DB lock. A plain Lock deadlocked /v1/tasks and
# then blocked the single-threaded HTTP server for every other endpoint.
_db_lock = threading.RLock()
_swarm_sessions = {}
_swarm_lock = threading.Lock()
_agent_processes = {}  # {profile: {"pid": int, "started_at": str, "model": str, "status": str}}
_agent_lock = threading.Lock()

MODEL_PROVIDER_META = {
    "compat": {
        "label": "Hermes Gateway",
        "base_url": "",
        "models": ["hermes-agent"],
    },
    "openai-codex": {
        "label": "GPT / Codex",
        "base_url": "https://chatgpt.com/backend-api/codex",
    },
    "opencode-go": {
        "label": "OpenCode Go",
        "base_url": "https://opencode.ai/zen/go/v1",
    },
    "openai": {
        "label": "OpenAI API",
        "base_url": "https://api.openai.com/v1",
    },
}


def _env_quote(value):
    value = "" if value is None else str(value).strip()
    if not value:
        return ""
    if any(ch.isspace() for ch in value) or "#" in value or "\"" in value or "'" in value:
        return json.dumps(value)
    return value


def _read_env_values(path=ENV_PATH):
    values = {}
    if not os.path.exists(path):
        return values
    try:
        with open(path, encoding="utf-8") as f:
            for raw in f:
                line = raw.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, value = line.split("=", 1)
                values[key.strip()] = value.strip().strip('"').strip("'")
    except Exception:
        pass
    return values


def _write_env_values(updates):
    safe_updates = {k: str(v or "") for k, v in updates.items() if k in SETUP_ENV_KEYS}
    lines = []
    seen = set()
    if os.path.exists(ENV_PATH):
        with open(ENV_PATH, encoding="utf-8") as f:
            lines = f.read().splitlines()
    elif os.path.exists(os.path.join(os.getcwd(), ".env.example")):
        with open(os.path.join(os.getcwd(), ".env.example"), encoding="utf-8") as f:
            lines = f.read().splitlines()
    out = []
    for line in lines:
        match = re.match(r"^\s*([A-Z0-9_]+)\s*=", line)
        if match and match.group(1) in safe_updates:
            key = match.group(1)
            seen.add(key)
            out.append(f"{key}={_env_quote(safe_updates[key])}")
        else:
            out.append(line)
    missing = [key for key in safe_updates if key not in seen]
    if missing:
        if out and out[-1] != "":
            out.append("")
        out.append("# Generated by Hermes Express Settings")
        for key in missing:
            out.append(f"{key}={_env_quote(safe_updates[key])}")
    with open(ENV_PATH, "w", encoding="utf-8") as f:
        f.write("\n".join(out).rstrip() + "\n")


def setup_config_snapshot():
    values = _read_env_values()
    vault = values.get("HERMES_VAULT_PATH") or values.get("VITE_OBSIDIAN_VAULT_PATH") or VAULT_BASE
    return {
        "setup_complete": (values.get("HERMES_EXPRESS_SETUP_COMPLETE") or "").lower() == "true",
        "env_path": ENV_PATH,
        "gateway_base": values.get("HERMES_GATEWAY_BASE") or GATEWAY_BASE,
        "api_key_present": bool(values.get("VITE_HERMES_API_KEY") or values.get("API_SERVER_KEY") or API_KEY),
        "hermes_home": values.get("HERMES_HOME") or os.path.expanduser("~/hermes-data"),
        "hermes_agent_root": values.get("HERMES_AGENT_ROOT") or os.path.expanduser("~/hermes-data/hermes-agent"),
        "express_db": values.get("HERMES_EXPRESS_DB") or DB_PATH,
        "kanban_db": values.get("HERMES_KANBAN_DB") or KANBAN_DB_PATH,
        "vault_path": vault,
        "vault_exists": bool(vault and os.path.isdir(os.path.expanduser(vault))),
        "include_paths": values.get("HERMES_EXPRESS_INCLUDE_PATHS", ""),
    }


def apply_setup_config(body):
    global API_KEY, GATEWAY_BASE, DB_PATH, KANBAN_DB_PATH, VAULT_BASE
    gateway = (body.get("apiEndpoint") or body.get("gateway_base") or GATEWAY_BASE).strip()
    api_key = (body.get("apiKey") or body.get("api_key") or API_KEY).strip()
    vault = (body.get("vaultPath") or body.get("vault_path") or VAULT_BASE).strip()
    hermes_home = (body.get("hermesHome") or body.get("hermes_home") or os.environ.get("HERMES_HOME") or os.path.expanduser("~/hermes-data")).strip()
    agent_root = (body.get("hermesAgentRoot") or body.get("hermes_agent_root") or os.environ.get("HERMES_AGENT_ROOT") or os.path.join(hermes_home, "hermes-agent")).strip()
    express_db = (body.get("expressDb") or body.get("express_db") or DB_PATH).strip()
    kanban_db = (body.get("kanbanDb") or body.get("kanban_db") or KANBAN_DB_PATH).strip()
    include_paths = (body.get("includePaths") or body.get("include_paths") or os.environ.get("HERMES_EXPRESS_INCLUDE_PATHS", "")).strip()
    updates = {
        "VITE_HERMES_API_KEY": api_key,
        "API_SERVER_KEY": api_key,
        "HERMES_GATEWAY_BASE": gateway,
        "HERMES_HOME": hermes_home,
        "HERMES_AGENT_ROOT": agent_root,
        "HERMES_EXPRESS_DB": express_db,
        "HERMES_KANBAN_DB": kanban_db,
        "VITE_OBSIDIAN_VAULT_PATH": vault,
        "HERMES_VAULT_PATH": vault,
        "HERMES_EXPRESS_INCLUDE_PATHS": include_paths,
        "HERMES_EXPRESS_SETUP_COMPLETE": "true",
    }
    _write_env_values(updates)
    for key, value in updates.items():
        os.environ[key] = value
    API_KEY = api_key
    GATEWAY_BASE = gateway or "http://127.0.0.1:8642"
    DB_PATH = os.path.expanduser(express_db or "~/hermes-data/hermes-express.db")
    KANBAN_DB_PATH = os.path.expanduser(kanban_db or "~/hermes-data/kanban.db")
    VAULT_BASE = vault
    return setup_config_snapshot()


def provider_model_ids(provider):
    """Return Hermes' model catalog for a provider without depending on shell output."""
    try:
        hermes_root = os.environ.get("HERMES_AGENT_ROOT") or os.path.expanduser("~/hermes-data/hermes-agent")
        if os.path.isdir(hermes_root) and hermes_root not in sys.path:
            sys.path.insert(0, hermes_root)
        from hermes_cli.models import provider_model_ids as _provider_model_ids
        return list(_provider_model_ids(provider) or [])
    except Exception:
        return []


def build_model_catalog():
    providers = []

    for provider_id in ["compat", "openai-codex", "opencode-go"]:
        meta = MODEL_PROVIDER_META[provider_id]
        ids = meta.get("models") or provider_model_ids(provider_id)
        models = [
            {"id": mid, "provider": provider_id, "label": mid, "base_url": meta.get("base_url", "")}
            for mid in ids
        ]
        if models:
            providers.append({"id": provider_id, "label": meta["label"], "models": models})

    if os.environ.get("OPENAI_API_KEY"):
        meta = MODEL_PROVIDER_META["openai"]
        ids = provider_model_ids("openai")
        models = [
            {"id": mid, "provider": "openai", "label": mid, "base_url": meta.get("base_url", "")}
            for mid in ids
        ]
        if models:
            providers.append({"id": "openai", "label": meta["label"], "models": models})

    seen = set()
    flat = []
    for group in providers:
        unique_models = []
        for model in group["models"]:
            key = f"{model['provider']}:{model['id']}"
            if key in seen:
                continue
            seen.add(key)
            unique_models.append(model)
            flat.append(model)
        group["models"] = unique_models

    return {"providers": providers, "flat": flat}


def resolve_model_provider(model_id):
    if not model_id or model_id == "hermes-agent":
        return ""
    for model in build_model_catalog().get("flat", []):
        if model.get("id") == model_id:
            return model.get("provider") or ""
    return ""


def provider_base_url(provider):
    return MODEL_PROVIDER_META.get(provider, {}).get("base_url", "")


def db():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with _db_lock, db() as conn:
        conn.executescript("""
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS sessions (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            model TEXT,
            folder_id TEXT,
            message_count INTEGER DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS messages (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            role TEXT NOT NULL,
            content TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            audio_data TEXT,
            thought TEXT,
            tool_call_count INTEGER,
            images TEXT,
            FOREIGN KEY(session_id) REFERENCES sessions(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS app_runs (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            gateway_run_id TEXT,
            user_message_id TEXT NOT NULL,
            assistant_message_id TEXT NOT NULL,
            status TEXT NOT NULL,
            model TEXT,
            input TEXT NOT NULL,
            output TEXT,
            error TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS app_state (key TEXT PRIMARY KEY, value TEXT);
        CREATE TABLE IF NOT EXISTS app_run_events (
            id TEXT PRIMARY KEY,
            app_run_id TEXT NOT NULL,
            event_type TEXT NOT NULL,
            payload_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS task_sequence (id INTEGER PRIMARY KEY AUTOINCREMENT);
        CREATE TABLE IF NOT EXISTS task_results (
            task_id TEXT PRIMARY KEY,
            task_number INTEGER NOT NULL,
            title TEXT NOT NULL,
            summary TEXT DEFAULT '',
            files_changed TEXT DEFAULT '[]',
            changelog TEXT DEFAULT '',
            agent_outputs TEXT DEFAULT '[]',
            archived INTEGER DEFAULT 0,
            archived_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        """)
    # Migration: add task_id column if it doesn't exist
    try:
        conn.execute("ALTER TABLE app_runs ADD COLUMN task_id TEXT")
    except Exception:
        pass
    # Migration: add hidden column to sessions
    try:
        conn.execute("ALTER TABLE sessions ADD COLUMN hidden INTEGER DEFAULT 0")
    except Exception:
        pass
    # Migration: add images column to messages
    try:
        conn.execute("ALTER TABLE messages ADD COLUMN images TEXT")
    except Exception:
        pass
    # Migration: add display_status column to task_results for frontend column tracking
    try:
        conn.execute("ALTER TABLE task_results ADD COLUMN display_status TEXT")
    except Exception:
        pass
    conn.execute("PRAGMA journal_mode=WAL;")

    # Also initialize kanban.db with its schema
    init_kanban_db()


def init_kanban_db():
    """Ensure kanban.db exists with the correct schema."""
    try:
        os.makedirs(os.path.dirname(KANBAN_DB_PATH), exist_ok=True)
        kb = sqlite3.connect(KANBAN_DB_PATH, timeout=2)
        kb.executescript("""
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS tasks (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL DEFAULT '',
            description TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'todo',
            priority TEXT DEFAULT 'medium',
            agent_id TEXT,
            column_id TEXT,
            sort_order INTEGER DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS task_tags (
            task_id TEXT NOT NULL,
            tag TEXT NOT NULL,
            PRIMARY KEY (task_id, tag)
        );
        """)
        kb.commit()
        kb.close()
    except Exception as e:
        print(f"[bridge] Warning: could not init kanban.db: {e}", file=sys.stderr)


def now_iso():
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def rowdict(row):
    return dict(row) if row else None


def list_app_sessions():
    with _db_lock, db() as conn:
        rows = conn.execute("SELECT id,title,created_at,updated_at,model,folder_id as folderId,message_count FROM sessions WHERE hidden=0 OR hidden IS NULL ORDER BY updated_at DESC").fetchall()
        return [dict(r) for r in rows]


def get_session_messages(session_id):
    with _db_lock, db() as conn:
        # Always return messages in chronological order.
        # app_runs pairs define the canonical user→assistant turn order.
        # Orphan messages (sync'd before app_runs existed) are interleaved
        # by created_at, so old messages appear first and new ones at the bottom.
        msg_rows = conn.execute(
            """SELECT rowid,id,role,content,created_at,audio_data as audioData,thought,tool_call_count as toolCallCount,images
               FROM messages
               WHERE session_id=?
               ORDER BY created_at ASC, rowid ASC""",
            (session_id,),
        ).fetchall()
        by_id = {r["id"]: r for r in msg_rows}
        run_rows = conn.execute(
            """SELECT user_message_id, assistant_message_id
               FROM app_runs
               WHERE session_id=?
               ORDER BY created_at ASC, rowid ASC""",
            (session_id,),
        ).fetchall()
        run_msg_ids = set()
        for run in run_rows:
            run_msg_ids.update([run["user_message_id"], run["assistant_message_id"]])
        ordered = []
        seen = set()
        # Walk the chronological message list. For messages that are the
        # user message in an app_runs pair, emit user+assistant together
        # so turns stay contiguous.
        for row in msg_rows:
            mid = row["id"]
            if mid in seen:
                continue
            if mid in run_msg_ids:
                for run in run_rows:
                    if run["user_message_id"] == mid:
                        seen.add(mid)
                        aid = run["assistant_message_id"]
                        arow = by_id.get(aid)
                        if arow and aid not in seen:
                            ordered.append(row)
                            ordered.append(arow)
                            seen.add(aid)
                        else:
                            ordered.append(row)
                        break
                    elif run["assistant_message_id"] == mid:
                        seen.add(mid)
                        break
                else:
                    if mid not in seen:
                        ordered.append(row)
                        seen.add(mid)
            else:
                ordered.append(row)
                seen.add(mid)
        return [
            {
                "id": r["id"],
                "role": r["role"],
                "content": r["content"],
                "created_at": r["created_at"],
                "audioData": r["audioData"],
                "thought": r["thought"],
                "toolCallCount": r["toolCallCount"],
                "images": json.loads(r["images"]) if r.get("images") else None,
            }
            for r in ordered
        ]


def upsert_session(sess):
    ts = now_iso()
    sid = sess.get("id") or f"session_{int(time.time()*1000)}"
    created = sess.get("created_at") or ts
    updated = sess.get("updated_at") or ts
    title = sess.get("title") or f"Chat {time.strftime('%H:%M:%S')}"
    with _db_lock, db() as conn:
        # Only include hidden in UPDATE if explicitly provided (preserve existing value otherwise)
        hidden_val = sess.get("hidden")  # None if not provided
        if hidden_val is not None:
            conn.execute("""INSERT INTO sessions(id,title,created_at,updated_at,model,folder_id,message_count,hidden)
                          VALUES(?,?,?,?,?,?,COALESCE(?,0),COALESCE(?,0))
                          ON CONFLICT(id) DO UPDATE SET title=excluded.title, updated_at=excluded.updated_at, model=excluded.model, folder_id=excluded.folder_id, hidden=excluded.hidden""",
                         (sid, title, created, updated, sess.get("model"), sess.get("folderId"), sess.get("message_count"), hidden_val))
        else:
            conn.execute("""INSERT INTO sessions(id,title,created_at,updated_at,model,folder_id,message_count,hidden)
                          VALUES(?,?,?,?,?,?,COALESCE(?,0),0)
                          ON CONFLICT(id) DO UPDATE SET title=excluded.title, updated_at=excluded.updated_at, model=excluded.model, folder_id=excluded.folder_id""",
                         (sid, title, created, updated, sess.get("model"), sess.get("folderId"), sess.get("message_count")))
    return {"id": sid, "title": title, "created_at": created, "updated_at": updated, "model": sess.get("model"), "folderId": sess.get("folderId"), "message_count": sess.get("message_count", 0)}


def replace_session_messages(session_id, messages):
    upsert_session({"id": session_id, "title": f"Chat {session_id[-6:]}" if not session_id.startswith("mission_") else "Mission", "updated_at": now_iso()})
    with _db_lock, db() as conn:
        conn.execute("DELETE FROM messages WHERE session_id=?", (session_id,))
        for i, m in enumerate(messages):
            mid = m.get("id") or f"msg_{uuid.uuid4().hex[:12]}"
            images_json = json.dumps(m.get("images") or []) if m.get("images") else None
            conn.execute("""INSERT INTO messages(id,session_id,role,content,created_at,audio_data,thought,tool_call_count,images)
                          VALUES(?,?,?,?,?,?,?,?,?)""",
                         (mid, session_id, m.get("role", "user"), m.get("content", ""), m.get("created_at") or f"{now_iso()}_{i:06d}", m.get("audioData"), m.get("thought"), m.get("toolCallCount"), images_json))
        first_user = next((m for m in messages if m.get("role") == "user" and m.get("content")), None)
        title = (first_user.get("content")[:60] + ("..." if len(first_user.get("content", "")) > 60 else "")) if first_user else None
        if title:
            conn.execute("UPDATE sessions SET title=?, updated_at=?, message_count=? WHERE id=?", (title, now_iso(), len(messages), session_id))
        else:
            conn.execute("UPDATE sessions SET updated_at=?, message_count=? WHERE id=?", (now_iso(), len(messages), session_id))


def gateway_json(path, method="GET", payload=None, timeout=30):
    url = f"{GATEWAY_BASE}{path}"
    data = json.dumps(payload).encode() if payload is not None else None
    headers = {"Content-Type": "application/json"}
    if API_KEY:
        headers["Authorization"] = f"Bearer {API_KEY}"
    req = request.Request(url, data=data, headers=headers, method=method)
    try:
        with request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode()
            return json.loads(raw) if raw else {}
    except error.HTTPError as e:
        detail = e.read().decode(errors="replace")
        raise RuntimeError(f"gateway {method} {path} failed {e.code}: {detail}")


def append_message(session_id, message):
    existing = get_session_messages(session_id)
    replace_session_messages(session_id, [*existing, message])


def create_app_chat_run(body):
    ts = now_iso()
    session_id = body.get("session_id") or f"session_{int(time.time()*1000)}"
    content = (body.get("content") or "").strip()
    if not content:
        raise ValueError("content required")
    model = body.get("model") or "hermes-agent"
    audio_data = body.get("audioData")
    images = body.get("images") or []
    task_id = body.get("task_id") or ""
    hidden = body.get("hidden", False)
    upsert_session({"id": session_id, "title": f"Chat {time.strftime('%H:%M:%S')}", "updated_at": ts, "model": model, "hidden": 1 if hidden else 0})
    messages = get_session_messages(session_id)
    user_id = body.get("user_message_id") or f"msg_{uuid.uuid4().hex[:12]}"
    assistant_id = body.get("assistant_message_id") or f"stream_{uuid.uuid4().hex[:12]}"
    # Use ISO 8601 with milliseconds. Assistant gets .999 to ensure it sorts AFTER
    # the user message chronologically (important for get_session_messages pairing logic).
    # Format: 2026-05-09T20:15:04.000Z (user) / 2026-05-09T20:15:04.999Z (assistant)
    base_ts = ts.rstrip('Z')
    user_ts = f"{base_ts}.000Z"
    assistant_ts = f"{base_ts}.999Z"
    user_msg = {"id": user_id, "role": "user", "content": content, "created_at": user_ts, "audioData": audio_data, "images": images}
    assistant_msg = {"id": assistant_id, "role": "assistant", "content": "", "created_at": assistant_ts}
    replace_session_messages(session_id, [*messages, user_msg, assistant_msg])
    run_id = f"app_run_{uuid.uuid4().hex[:12]}"
    with _db_lock, db() as conn:
        conn.execute("""INSERT INTO app_runs(id,session_id,user_message_id,assistant_message_id,status,model,input,task_id,created_at,updated_at)
                      VALUES(?,?,?,?,?,?,?,?,?,?)""", (run_id, session_id, user_id, assistant_id, "queued", model, content, task_id, ts, ts))
    threading.Thread(target=app_run_worker, args=(run_id,), daemon=True).start()
    return get_app_run(run_id)


def get_app_run(run_id):
    with _db_lock, db() as conn:
        row = conn.execute("SELECT * FROM app_runs WHERE id=?", (run_id,)).fetchone()
    return dict(row) if row else None


def update_app_run(run_id, **fields):
    if not fields: return
    # Whitelist column names to prevent SQL injection via dict keys
    bad = [k for k in fields if k not in _ALLOWED_RUN_FIELDS]
    if bad:
        raise ValueError(f"disallowed field(s): {bad}")
    fields["updated_at"] = now_iso()
    cols = ", ".join(f"{k}=?" for k in fields)
    vals = [*fields.values(), run_id]
    with _db_lock, db() as conn:
        conn.execute(f"UPDATE app_runs SET {cols} WHERE id=?", vals)


def persist_run_event(app_run_id, event_type, payload=None):
    eid = f"evt_{uuid.uuid4().hex[:12]}"
    ts = now_iso()
    with _db_lock, db() as conn:
        conn.execute("INSERT INTO app_run_events(id,app_run_id,event_type,payload_json,created_at) VALUES(?,?,?,?,?)",
                     (eid, app_run_id, event_type, json.dumps(payload or {}), ts))


def get_run_events(app_run_id):
    with _db_lock, db() as conn:
        rows = conn.execute("SELECT * FROM app_run_events WHERE app_run_id=? ORDER BY rowid ASC", (app_run_id,)).fetchall()
        return [dict(r) for r in rows]


def next_task_number(conn=None):
    """Allocate the next stable task number.

    When called from code that already has an app DB transaction open, pass that
    connection in. Opening a second writer connection while the outer connection
    holds pending writes makes SQLite return "database is locked".
    """
    if conn is not None:
        conn.execute("INSERT INTO task_sequence(id) VALUES(NULL)")
        return conn.execute("SELECT last_insert_rowid()").fetchone()[0]
    with _db_lock, db() as conn:
        conn.execute("INSERT INTO task_sequence(id) VALUES(NULL)")
        return conn.execute("SELECT last_insert_rowid()").fetchone()[0]


def upsert_task_result(task_id, task_number, title, summary="", files_changed=None, changelog="", agent_outputs=None, display_status=None):
    ts = now_iso()
    files = json.dumps(files_changed or [])
    outputs = json.dumps(agent_outputs or [])
    with _db_lock, db() as conn:
        existing = conn.execute("SELECT task_id FROM task_results WHERE task_id=?", (task_id,)).fetchone()
        if existing:
            update_sql = "UPDATE task_results SET summary=?, files_changed=?, changelog=?, agent_outputs=?, updated_at=?"
            params = [summary, files, changelog, outputs, ts]
            if display_status is not None:
                update_sql += ", display_status=?"
                params.append(display_status)
            update_sql += " WHERE task_id=?"
            params.append(task_id)
            conn.execute(update_sql, params)
        else:
            conn.execute("""INSERT INTO task_results(task_id,task_number,title,summary,files_changed,changelog,agent_outputs,display_status,created_at,updated_at)
                          VALUES(?,?,?,?,?,?,?,?,?,?)""", (task_id, task_number, title, summary, files, changelog, outputs, display_status, ts, ts))


def archive_task(task_id):
    ts = now_iso()
    with _db_lock, db() as conn:
        conn.execute("UPDATE task_results SET archived=1, archived_at=? WHERE task_id=?", (ts, task_id))
    # Also mark as archived in kanban.db so it doesn't reappear on reload
    try:
        kb = sqlite3.connect(KANBAN_DB_PATH, timeout=2)
        kb.execute("UPDATE tasks SET status='archived' WHERE id=?", (task_id,))
        kb.commit()
        kb.close()
    except Exception:
        pass


def unarchive_task(task_id):
    with _db_lock, db() as conn:
        conn.execute("UPDATE task_results SET archived=0, archived_at=NULL WHERE task_id=?", (task_id,))


def get_task_result(task_id):
    with _db_lock, db() as conn:
        row = conn.execute("SELECT * FROM task_results WHERE task_id=?", (task_id,)).fetchone()
        if not row: return None
        r = dict(row)
        r["files_changed"] = json.loads(r.get("files_changed") or "[]")
        r["agent_outputs"] = json.loads(r.get("agent_outputs") or "[]")
        return r


def list_archived_tasks(page=1, limit=20, search=""):
    with _db_lock, db() as conn:
        where = "WHERE archived=1"
        params = []
        if search:
            where += " AND (title LIKE ? OR task_id LIKE ?)"
            params.extend([f"%{search}%", f"%{search}%"])
        count_row = conn.execute(f"SELECT COUNT(*) FROM task_results {where}", params).fetchone()
        total = count_row[0] if count_row else 0
        offset = (page - 1) * limit
        rows = conn.execute(f"SELECT * FROM task_results {where} ORDER BY archived_at DESC LIMIT ? OFFSET ?",
                           params + [limit, offset]).fetchall()
        items = []
        for r in rows:
            d = dict(r)
            d["files_changed"] = json.loads(d.get("files_changed") or "[]")
            d["agent_outputs"] = json.loads(d.get("agent_outputs") or "[]")
            items.append(d)
        return {"items": items, "total": total, "page": page, "limit": limit}


def get_runs_by_task(task_id):
    with _db_lock, db() as conn:
        rows = conn.execute("SELECT * FROM app_runs WHERE task_id=? ORDER BY created_at ASC", (task_id,)).fetchall()
        return [dict(r) for r in rows]


def get_runs_with_events_by_task(task_id):
    runs = get_runs_by_task(task_id)
    for run in runs:
        run["events"] = get_run_events(run["id"])
    return runs


TERMINAL_RUN_STATUSES = ("completed", "failed", "cancelled")


def reconcile_task_display_status(task_id, current_status, conn=None):
    """Return the best UI status for a task based on durable app_runs.

    Bridge restarts can leave a task_result stuck as in_progress even though all
    linked app_runs already finished. Reconcile on reads so the board reflects
    actual completed work instead of showing a fake waiting/running state.
    Interrupted/cancelled-only runs stay in their current display status (usually
    Ready) so a restart doesn't turn an uncompleted task into Review.
    """

    def derive(c):
        rows = c.execute("SELECT status, output FROM app_runs WHERE task_id=?", (task_id,)).fetchall()
        if rows and all(r[0] in TERMINAL_RUN_STATUSES for r in rows):
            has_completed_work = any(r[0] == "completed" or (r[1] or "").strip() for r in rows)
            if not has_completed_work:
                return current_status
            if current_status != "review":
                c.execute("UPDATE task_results SET display_status=?, updated_at=? WHERE task_id=?", ("review", now_iso(), task_id))
            return "review"
        return current_status

    if conn is not None:
        return derive(conn)
    with _db_lock, db() as local_conn:
        return derive(local_conn)


def check_task_complete(task_id):
    """Check if all runs for a task are complete, and if so, aggregate results."""
    runs = get_runs_by_task(task_id)
    if not runs:
        return
    all_done = all(r["status"] in TERMINAL_RUN_STATUSES for r in runs)
    if not all_done:
        return
    # Aggregate outputs
    outputs = []
    for r in runs:
        if r.get("output"):
            outputs.append({"agent": r.get("model", "unknown"), "output": r["output"]})
        if r.get("error"):
            outputs.append({"agent": r.get("model", "unknown"), "error": r["error"]})
    full_output = "\n\n---\n\n".join(
        f"[{o.get('agent', 'agent')}]: {o.get('output') or o.get('error', '')}" for o in outputs
    )
    # Update task result and move the UI to Review. Do this on the same SQLite
    # connection to avoid nested writer connections while the task completion
    # transaction is still open.
    with _db_lock, db() as conn:
        result = conn.execute("SELECT * FROM task_results WHERE task_id=?", (task_id,)).fetchone()
        if result:
            existing = json.loads(result["agent_outputs"] or "[]")
            existing.extend(outputs)
            conn.execute("""
                UPDATE task_results
                   SET summary=?, agent_outputs=?, display_status=?, updated_at=?
                 WHERE task_id=?
            """, (full_output[:500], json.dumps(existing), "review", now_iso(), task_id))
    # Move kanban task to review when all agents done
    try:
        kb = sqlite3.connect(KANBAN_DB_PATH, timeout=2)
        kb.execute("UPDATE tasks SET status=?, updated_at=? WHERE id=?", ("review", int(time.time()), task_id))
        kb.commit()
        kb.close()
    except Exception:
        pass


def gateway_sse_stream(path, on_event, timeout=120):
    url = f"{GATEWAY_BASE}{path}"
    headers = {}
    if API_KEY:
        headers["Authorization"] = f"Bearer {API_KEY}"
    req = request.Request(url, headers=headers)
    with request.urlopen(req, timeout=timeout) as resp:
        buf = b""
        event_type = None
        while True:
            chunk = resp.read(1024)
            if not chunk:
                break
            buf += chunk
            while b"\n\n" in buf:
                raw_event, buf = buf.split(b"\n\n", 1)
                text = raw_event.decode(errors="replace")
                event_type_line = ""
                data_line = ""
                for line in text.split("\n"):
                    line = line.strip()
                    if line.startswith("event:"):
                        event_type_line = line[6:].strip()
                    elif line.startswith("data:"):
                        data_line = line[5:].strip()
                if data_line:
                    try:
                        on_event(event_type_line, json.loads(data_line))
                    except json.JSONDecodeError:
                        pass


def finalize_app_run(run_id, status, output="", error_msg=None):
    run = get_app_run(run_id)
    if not run: return
    final = output or (f"Error: {error_msg}" if error_msg else "")
    # Instead of using replace_session_messages (which deletes and re-inserts all messages),
    # directly update the assistant message content in the DB.
    with _db_lock, db() as conn:
        conn.execute(
            "UPDATE messages SET content=? WHERE id=? AND session_id=?",
            (final, run["assistant_message_id"], run["session_id"])
        )
    update_app_run(run_id, status=status, output=output, error=error_msg)
    persist_run_event(run_id, f"run.{status}", {"output": output, "error": error_msg})
    # If this run was for a task, check if all agent runs for that task are done
    if run.get("task_id"):
        check_task_complete(run["task_id"])


def app_run_worker(run_id):
    run = get_app_run(run_id)
    if not run: return
    accumulated_output = ""
    try:
        update_app_run(run_id, status="starting")
        persist_run_event(run_id, "run.starting", {"input": run["input"]})
        messages = get_session_messages(run["session_id"])
        clean = [m for m in messages if not (m.get("role") == "assistant" and not m.get("content"))]
        last_user_index = max(i for i, m in enumerate(clean) if m.get("role") == "user")
        conversation_history = [{"role": m.get("role"), "content": m.get("content", "")} for m in clean[:last_user_index]]
        # Embed images as data URIs in the current user input
        current_input = run["input"]
        last_msg = clean[last_user_index] if last_user_index < len(clean) else {}
        user_images = last_msg.get("images") or []
        if user_images:
            img_md = "\n".join(f"![image]({img})" for img in user_images)
            current_input = f"{img_md}\n\n{current_input}" if current_input else img_md
        started = gateway_json("/v1/runs", "POST", {"model": run["model"] or "hermes-agent", "input": current_input, "conversation_history": conversation_history}, timeout=30)
        gateway_run_id = started.get("run_id")
        if not gateway_run_id:
            raise RuntimeError(f"gateway did not return run_id: {started}")
        update_app_run(run_id, status="running", gateway_run_id=gateway_run_id)
        persist_run_event(run_id, "run.started", {"gateway_run_id": gateway_run_id})

        # SSE streaming — forward all gateway events to SQLite
        def handle_sse_event(evt_type, data):
            nonlocal accumulated_output
            persist_event_type = data.get("event", evt_type or "")
            persist_run_event(run_id, persist_event_type, data)
            if "delta" in data:
                accumulated_output += (data["delta"] or "")
            if data.get("event") in ("run.completed", "run.failed", "run.cancelled") or evt_type in ("run.completed", "run.failed", "run.cancelled"):
                is_terminal = data.get("event") or evt_type or ""
                if "completed" in is_terminal:
                    finalize_app_run(run_id, "completed", data.get("output") or accumulated_output)
                elif "failed" in is_terminal:
                    finalize_app_run(run_id, "failed", accumulated_output, data.get("error") or "")
                elif "cancelled" in is_terminal:
                    finalize_app_run(run_id, "cancelled", accumulated_output, data.get("error") or "")

        try:
            gateway_sse_stream(f"/v1/runs/{gateway_run_id}/events", handle_sse_event, timeout=120)
        except Exception as sse_err:
            persist_run_event(run_id, "sse.fallback", {"error": str(sse_err)})
            # Fallback: poll until done
            while True:
                status = gateway_json(f"/v1/runs/{gateway_run_id}", timeout=20)
                st = status.get("status", "running")
                status_output = status.get("output") or ""
                if status_output and status_output != accumulated_output:
                    accumulated_output = status_output
                    persist_run_event(run_id, "run.status", {"status": st, "output_len": len(status_output)})
                if st in ("completed", "failed", "cancelled"):
                    if st == "completed":
                        finalize_app_run(run_id, "completed", accumulated_output or status.get("output") or "")
                    else:
                        finalize_app_run(run_id, st, accumulated_output, status.get("error") or st)
                    return
                update_app_run(run_id, status=st or "running")
                time.sleep(1.5)

        # If SSE stream ended without terminal event, check final status
        current = get_app_run(run_id)
        if current and current["status"] not in ("completed", "failed", "cancelled"):
            final_status = gateway_json(f"/v1/runs/{gateway_run_id}", timeout=20)
            st = final_status.get("status", "running")
            if st == "completed":
                finalize_app_run(run_id, "completed", final_status.get("output") or accumulated_output)
            elif st in ("failed", "cancelled"):
                finalize_app_run(run_id, st, accumulated_output, final_status.get("error") or st)
            else:
                finalize_app_run(run_id, "completed", accumulated_output)

    except Exception as e:
        persist_run_event(run_id, "run.error", {"error": str(e)})
        finalize_app_run(run_id, "failed", accumulated_output, str(e))


def set_task_display_status(task_id, status):
    with _db_lock, db() as conn:
        conn.execute("UPDATE task_results SET display_status=?, updated_at=? WHERE task_id=?",
                     (status, now_iso(), task_id))


def set_task_kanban_status(task_id, new_status):
    """Set a task's kanban status with proper cleanup when leaving 'running'.
    
    - Moving from 'running' to any other non-running status: clears claim_lock,
      claim_expires, worker_pid so the dispatcher doesn't see a phantom-running task.
    - Moving INTO 'running': rejected (use kanban claim instead).
    - Updates both kanban.db tasks.status and Express task_results.display_status.
    
    Returns True on success, False if task not found, None if status is 'running' (rejected).
    
    Mirrors WebUI's _set_status_direct in api/kanban_bridge.py.
    """
    allowed = {"triage", "todo", "ready", "running", "blocked", "done", "archived", "review"}
    if new_status not in allowed:
        raise ValueError(f"invalid status: {new_status}")
    if new_status == "running":
        # Entering running must go through kanban claim, not direct write
        return None
    
    try:
        kb = sqlite3.connect(KANBAN_DB_PATH, timeout=2)
        kb.row_factory = sqlite3.Row
        prev = kb.execute(
            "SELECT status, claim_lock, claim_expires, worker_pid, current_run_id FROM tasks WHERE id = ?",
            (task_id,)
        ).fetchone()
        if prev is None:
            kb.close()
            return False
        
        was_running = prev["status"] == "running"
        if was_running:
            # Leaving running — clear claim fields and close active run
            kb.execute(
                "UPDATE tasks SET status=?, claim_lock=NULL, claim_expires=NULL, worker_pid=NULL, current_run_id=NULL WHERE id=?",
                (new_status, task_id)
            )
            # Close any active app_run in our DB
            try:
                with _db_lock, db() as conn:
                    active_run = conn.execute(
                        "SELECT id FROM app_runs WHERE task_id=? AND status IN ('running','queued') ORDER BY created_at DESC LIMIT 1",
                        (task_id,)
                    ).fetchone()
                    if active_run:
                        conn.execute(
                            "UPDATE app_runs SET status='completed', finished_at=? WHERE id=?",
                            (now_iso(), active_run["id"])
                        )
            except Exception:
                pass
        else:
            kb.execute("UPDATE tasks SET status=? WHERE id=?", (new_status, task_id))
        
        kb.commit()
        kb.close()
        
        # Sync display_status in Express DB
        set_task_display_status(task_id, new_status)
        return True
    except Exception:
        try:
            kb.close()
        except Exception:
            pass
        raise


def mark_app_run_interrupted(run_id, reason):
    run = get_app_run(run_id)
    if not run:
        return False
    final = reason or "interrupted"
    msgs = get_session_messages(run["session_id"])
    updated = []
    for m in msgs:
        if m.get("id") == run["assistant_message_id"]:
            m = {**m, "content": final}
        updated.append(m)
    replace_session_messages(run["session_id"], updated)
    update_app_run(run_id, status="cancelled", output="", error=final)
    persist_run_event(run_id, "run.cancelled", {"error": final, "interrupted": True})
    if run.get("task_id"):
        set_task_display_status(run["task_id"], "ready")
    return True


def stop_app_run(run_id):
    run = get_app_run(run_id)
    if not run: return False
    if run.get("gateway_run_id"):
        try: gateway_json(f"/v1/runs/{run['gateway_run_id']}/stop", "POST", {}, timeout=10)
        except Exception: pass
    mark_app_run_interrupted(run_id, "cancelled")
    return True


def gateway_run_missing(exc):
    text = str(exc)
    return "failed 404" in text or "run_not_found" in text or "Run not found" in text


def recover_existing_gateway_run(run_id, gateway_run_id, max_gateway_errors=12):
    """Poll an already-started gateway run after bridge restart.

    The bridge worker thread is not durable, but the gateway may still have the
    run. Reattach via polling so Express DB gets finalized instead of staying
    stuck in running forever. If the gateway has lost the run, mark it as
    interrupted and move the task back to Ready for retry.
    """
    consecutive_errors = 0
    while True:
        run = get_app_run(run_id)
        if not run or run.get("status") in TERMINAL_RUN_STATUSES:
            return
        try:
            status = gateway_json(f"/v1/runs/{gateway_run_id}", timeout=20)
            consecutive_errors = 0
        except Exception as e:
            if gateway_run_missing(e):
                persist_run_event(run_id, "recovery.missing", {"gateway_run_id": gateway_run_id, "error": str(e)})
                mark_app_run_interrupted(run_id, "interrupted: gateway run no longer exists after restart")
                return
            consecutive_errors += 1
            persist_run_event(run_id, "recovery.waiting", {"gateway_run_id": gateway_run_id, "error": str(e), "attempt": consecutive_errors})
            if consecutive_errors >= max_gateway_errors:
                mark_app_run_interrupted(run_id, "interrupted: gateway unavailable during recovery")
                return
            time.sleep(2.5)
            continue

        st = status.get("status", "running")
        output = status.get("output") or ""
        if output and output != (run.get("output") or ""):
            update_app_run(run_id, output=output)
            persist_run_event(run_id, "run.status", {"status": st, "output_len": len(output), "recovered": True})
        if st in TERMINAL_RUN_STATUSES:
            finalize_app_run(run_id, st, output, status.get("error"))
            return
        update_app_run(run_id, status=st or "running")
        time.sleep(1.5)


def recover_nonterminal_app_runs():
    with _db_lock, db() as conn:
        rows = conn.execute("""
            SELECT id, task_id, status, gateway_run_id
              FROM app_runs
             WHERE status NOT IN ('completed', 'failed', 'cancelled')
             ORDER BY created_at ASC
        """).fetchall()
    recovered = 0
    interrupted = 0
    for row in rows:
        r = dict(row)
        rid = r["id"]
        gateway_run_id = r.get("gateway_run_id")
        if not gateway_run_id:
            mark_app_run_interrupted(rid, "interrupted: bridge restarted before gateway run was created")
            interrupted += 1
            continue
        try:
            status = gateway_json(f"/v1/runs/{gateway_run_id}", timeout=8)
        except Exception as e:
            if gateway_run_missing(e):
                persist_run_event(rid, "recovery.missing", {"gateway_run_id": gateway_run_id, "error": str(e)})
                mark_app_run_interrupted(rid, "interrupted: gateway run no longer exists after restart")
                interrupted += 1
            else:
                persist_run_event(rid, "recovery.waiting", {"gateway_run_id": gateway_run_id, "error": str(e), "attempt": 1})
                threading.Thread(target=recover_existing_gateway_run, args=(rid, gateway_run_id), daemon=True).start()
                recovered += 1
            continue
        st = status.get("status", "running")
        if st in TERMINAL_RUN_STATUSES:
            finalize_app_run(rid, st, status.get("output") or "", status.get("error"))
            recovered += 1
        else:
            update_app_run(rid, status=st or "running")
            persist_run_event(rid, "recovery.reattached", {"gateway_run_id": gateway_run_id, "status": st})
            threading.Thread(target=recover_existing_gateway_run, args=(rid, gateway_run_id), daemon=True).start()
            recovered += 1
    if rows:
        print(f"[bridge] recovery scanned {len(rows)} non-terminal runs: recovered={recovered} interrupted={interrupted}", file=sys.stderr)


def hermes(*args, timeout=60):
    env = {**os.environ, "HERMES_HOME": os.environ.get("HERMES_HOME", os.path.expanduser("~/.hermes"))}
    try:
        r = subprocess.run(["hermes", *args], capture_output=True, text=True, timeout=timeout, env=env)
        return r.returncode, r.stdout.strip(), r.stderr.strip()
    except FileNotFoundError:
        return -1, "", "hermes CLI not found"
    except subprocess.TimeoutExpired:
        return -1, "", "timeout"


def clean_output(text: str) -> str:
    """Strip Hermes CLI banner/formatting, return only the response."""
    lines = text.split("\n")
    result = []
    for line in lines:
        if re.search(r'[\u2800-\u28FF]', line): continue  # braille art
        if re.search(r'[\u2500-\u257F]', line) and len(line) > 5: continue  # box drawing
        s = line.strip()
        if not s or len(s) < 3: continue
        if s.startswith(("Resume this session", "Session:", "Duration:", "Messages:",
                         "Initializing agent", "Query:", "Round", "The question under debate",
                         "Previous discussion", "You are an AI agent", "Respond in character",
                         "Available Tools", "Available Skills", "MCP Servers", "tool(s)",
                         "hermes", "deepseek", "/home/")): continue
        if "Hermes Agent" in s and "╔" in s: continue
        result.append(s)
    return "\n".join(result[:50]) if result else text[:500]


def detect_consensus(responses):
    keyword_sets = []
    for r in responses:
        words = set(w.lower().rstrip(".,!?") for w in r.split() if len(w) > 4)
        keyword_sets.append(words)
    if len(keyword_sets) < 2: return None
    common = keyword_sets[0]
    for ks in keyword_sets[1:]: common = common & ks
    if len(common) >= 3:
        return f"Agreement on: {', '.join(list(common)[:5])}"
    return None


def run_agent(question, context, model, role, round_num):
    prompt = f"You are debating as '{role}'.\nQuestion: {question}\n"
    if context: prompt += f"Previous rounds:\n{context}\n"
    prompt += f"Round {round_num}: Respond as '{role}'."
    cmd = ["chat", "-q", prompt]
    if model: cmd.extend(["-m", model])
    _, out, err = hermes(*cmd, timeout=120)
    return clean_output(out) if out and not err else f"[Error: {err}]" if err else "[No response]"


def parse_cron_list(text):
    jobs = []
    current = None
    for raw in text.splitlines():
        line = raw.rstrip()
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith(("┌", "│", "└")):
            continue
        parts = stripped.split()
        if len(parts) >= 2 and parts[1].startswith('[') and parts[1].endswith(']'):
            if current:
                jobs.append(current)
            status = parts[1].strip('[]')
            current = {"id": parts[0], "status": status, "active": status.lower() == "active"}
            continue
        if current and ':' in stripped:
            key, val = stripped.split(':', 1)
            key = key.lower().replace(' ', '_')
            value = val.strip()
            if key == "skills":
                current[key] = [s.strip() for s in value.split(',') if s.strip()]
            elif key == "last_run":
                # Hermes prints examples like: "2026-05-08T00:01:33  ok".
                pieces = value.rsplit(None, 1)
                if len(pieces) == 2 and pieces[1].lower() in ("ok", "error", "failed", "timeout", "cancelled"):
                    current["last_run"] = pieces[0]
                    current["last_status"] = pieces[1]
                else:
                    current[key] = value
            else:
                current[key] = value
    if current:
        jobs.append(current)
    return jobs


def _cron_string(value):
    if value is None:
        return ""
    return str(value).strip()


def build_cron_create_command(body):
    schedule = _cron_string(body.get("schedule"))
    prompt = _cron_string(body.get("prompt"))
    if not schedule:
        raise ValueError("schedule required")
    cmd = ["cron", "create", schedule]
    if prompt:
        cmd.append(prompt)
    name = _cron_string(body.get("name"))
    deliver = _cron_string(body.get("deliver")) or "local"
    repeat = body.get("repeat")
    script = _cron_string(body.get("script"))
    workdir = _cron_string(body.get("workdir"))
    if name:
        cmd.extend(["--name", name])
    if deliver:
        cmd.extend(["--deliver", deliver])
    if repeat not in (None, ""):
        cmd.extend(["--repeat", str(repeat)])
    for skill in body.get("skills") or []:
        skill = _cron_string(skill)
        if skill:
            cmd.extend(["--skill", skill])
    if script:
        cmd.extend(["--script", script])
    if body.get("no_agent"):
        cmd.append("--no-agent")
    if workdir:
        cmd.extend(["--workdir", workdir])
    return cmd


def build_cron_edit_command(job_id, body):
    if not job_id:
        raise ValueError("job id required")
    cmd = ["cron", "edit", job_id]
    fields = {
        "schedule": "--schedule",
        "prompt": "--prompt",
        "name": "--name",
        "deliver": "--deliver",
        "repeat": "--repeat",
        "script": "--script",
        "workdir": "--workdir",
    }
    changed = False
    for key, flag in fields.items():
        if key in body:
            value = _cron_string(body.get(key))
            cmd.extend([flag, value])
            changed = True
    if "skills" in body:
        # `hermes cron edit --skill` replaces the whole skill list. Prefer it
        # over clear+add so the bridge mirrors the CLI's public API.
        skills = body.get("skills") or []
        if not skills:
            cmd.append("--clear-skills")
        for skill in skills:
            skill = _cron_string(skill)
            if skill:
                cmd.extend(["--skill", skill])
        changed = True
    if "no_agent" in body:
        cmd.append("--no-agent" if body.get("no_agent") else "--agent")
        changed = True
    if not changed:
        raise ValueError("no editable cron fields supplied")
    return cmd


def cron_cli_ok(code, out, err):
    if code != 0 or err:
        return False
    text = (out or "").lower()
    return not any(marker in text for marker in ("not found", "failed to", "error:"))


def cron_status_for_output(out, default=500):
    text = (out or "").lower()
    if "not found" in text:
        return 404
    if "required" in text or "invalid" in text:
        return 400
    return default


def debate_worker(swarm_id, question, agents, pattern, max_rounds):
    try:
        with _swarm_lock: _swarm_sessions[swarm_id]["status"] = "running"
        messages = []
        for rnd in range(1, max_rounds + 1):
            ctx = "\n".join(f"[{m['agent']}]: {m['message'][:200]}" for m in messages[-4:])
            with ThreadPoolExecutor(max_workers=len(agents)) as pool:
                fut = {pool.submit(run_agent, question, ctx, a.get("model", ""), a.get("role", "participant"), rnd): i for i, a in enumerate(agents)}
                for f in as_completed(fut):
                    i = fut[f]; a = agents[i]
                    msg = {"agent": a.get("profile", f"a{i}"), "role": a.get("role", ""), "message": f.result(), "round": rnd, "timestamp": time.strftime("%H:%M:%S")}
                    messages.append(msg)
                    with _swarm_lock: _swarm_sessions[swarm_id]["messages"] = messages; _swarm_sessions[swarm_id]["current_round"] = rnd
        # Consensus
        last = "\n".join(m["message"] for m in messages[-len(agents):])
        _, out, _ = hermes("chat", "-q", f"Summarize the consensus from this debate.\n\n{last}\n\nConclusion?", timeout=30)
        consensus = clean_output(out) or "[No consensus]"
        with _swarm_lock: _swarm_sessions[swarm_id].update({"status": "completed", "consensus": consensus, "messages": messages, "completed_at": time.strftime("%H:%M:%S")})
    except Exception as e:
        with _swarm_lock: _swarm_sessions[swarm_id].update({"status": "error", "error": str(e)})


MAX_BODY_SIZE = 10 * 1024 * 1024  # 10 MB max request body
RATE_LIMIT_CLEANUP_INTERVAL = 300  # seconds
RATE_LIMIT_MAX_REQUESTS = 600     # max requests per window (raised from 120 for chat polling)
RATE_LIMIT_WINDOW = 60            # seconds
RATE_LIMIT_EXEMPT_PREFIXES = ("/v1/app/runs/", "/v1/kanban/events")  # polling endpoints, no rate limit
_request_log: dict = {}  # ip -> [timestamp, ...]
_request_log_lock = threading.Lock()

def _rate_limit(ip):
    """Check if the given IP has exceeded the rate limit. Returns True if allowed."""
    now = time.time()
    with _request_log_lock:
        entries = _request_log.get(ip, [])
        # Prune entries outside the window
        entries = [t for t in entries if now - t < RATE_LIMIT_WINDOW]
        if len(entries) >= RATE_LIMIT_MAX_REQUESTS:
            return False
        entries.append(now)
        _request_log[ip] = entries
    return True


def _cleanup_rate_limit_cache():
    """Periodic cleanup of stale rate limit entries."""
    while True:
        time.sleep(RATE_LIMIT_CLEANUP_INTERVAL)
        now = time.time()
        with _request_log_lock:
            stale = [ip for ip, entries in _request_log.items()
                     if not any(now - t < RATE_LIMIT_WINDOW for t in entries)]
            for ip in stale:
                del _request_log[ip]


class Handler(BaseHTTPRequestHandler):
    server_version = "HermesBridge/1.0"
    sys_version = ""

    def _read_body(self):
        length = int(self.headers.get("Content-Length", 0))
        if length > MAX_BODY_SIZE:
            self._error(f"Request body too large ({length} bytes, max {MAX_BODY_SIZE})", 413)
            return None
        return json.loads(self.rfile.read(length)) if length else {}

    def _check_rate_limit(self):
        path = urlparse(self.path).path
        # Skip rate limiting for high-frequency polling endpoints
        if any(path.startswith(p) for p in RATE_LIMIT_EXEMPT_PREFIXES):
            return True
        client = self.client_address[0]
        if not _rate_limit(client):
            self._error("Rate limit exceeded. Try again shortly.", 429)
            return False
        return True

    def _json(self, data, status=200):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())

    def _error(self, msg, status=500): self._json({"error": msg}, status)
    def do_OPTIONS(self): self._json({})

    def _is_safe_vault_path(self, p):
        """Check that a path is inside the configured vault directory."""
        vault = VAULT_BASE or os.environ.get("HERMES_VAULT_PATH") or os.environ.get("VITE_OBSIDIAN_VAULT_PATH") or os.environ.get("OBSIDIAN_VAULT_PATH", "")
        if not vault:
            return True  # no vault configured, allow (read-only check)
        try:
            real = os.path.realpath(p)
            vault_real = os.path.realpath(vault)
            return real.startswith(vault_real + "/") or real == vault_real
        except Exception:
            return False

    def _handle_agent_action(self, profile, action):
        if not action:
            return self._json({"error": f"Unknown action: {action}"}, 400)
        if action == "start":
            with _agent_lock:
                existing = _agent_processes.get(profile)
                if existing and existing["status"] == "running":
                    return self._json({"ok": False, "error": f"{profile} is already running"})
            config_path = os.path.join(os.path.expanduser("~/hermes-data/profiles"), profile, "config.yaml")
            model = "hermes-agent"
            try:
                with open(config_path) as f:
                    cfg = yaml.safe_load(f) or {}
                model = (cfg.get("model") or {}).get("default", "hermes-agent")
            except: pass
            try:
                proc = subprocess.Popen(
                    ["hermes", "chat", "-q", f"Agent {profile} started. Awaiting tasks."],
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                )
                with _agent_lock:
                    _agent_processes[profile] = {
                        "pid": proc.pid, "started_at": time.strftime("%H:%M:%S"),
                        "model": model, "status": "running",
                    }
                return self._json({"ok": True, "profile": profile, "pid": proc.pid, "status": "running", "model": model})
            except Exception as e:
                return self._json({"ok": False, "error": str(e)}, 500)
        elif action == "stop":
            with _agent_lock:
                entry = _agent_processes.get(profile)
            if entry:
                try:
                    os.kill(entry["pid"], signal.SIGTERM if hasattr(signal, 'SIGTERM') else 15)
                    with _agent_lock:
                        _agent_processes[profile]["status"] = "stopped"
                except ProcessLookupError: pass
                except Exception as e:
                    return self._json({"ok": False, "error": str(e)}, 500)
            return self._json({"ok": True, "profile": profile, "status": "stopped"})
        elif action == "freeze":
            with _agent_lock:
                entry = _agent_processes.get(profile)
            if entry:
                try:
                    os.kill(entry["pid"], signal.SIGSTOP if hasattr(signal, 'SIGSTOP') else 19)
                    with _agent_lock:
                        _agent_processes[profile]["status"] = "frozen"
                    return self._json({"ok": True, "profile": profile, "status": "frozen"})
                except ProcessLookupError:
                    return self._json({"ok": False, "error": "Process not found"}, 404)
                except Exception as e:
                    return self._json({"ok": False, "error": str(e)}, 500)
            return self._json({"ok": True, "profile": profile, "status": "stopped", "note": "no tracked process"})
        elif action == "unfreeze":
            with _agent_lock:
                entry = _agent_processes.get(profile)
            if entry:
                try:
                    os.kill(entry["pid"], signal.SIGCONT if hasattr(signal, 'SIGCONT') else 18)
                    with _agent_lock:
                        _agent_processes[profile]["status"] = "running"
                    return self._json({"ok": True, "profile": profile, "status": "running"})
                except ProcessLookupError:
                    return self._json({"ok": False, "error": "Process not found"}, 404)
                except Exception as e:
                    return self._json({"ok": False, "error": str(e)}, 500)
            return self._json({"ok": True, "profile": profile, "status": "stopped", "note": "no tracked process"})
        elif action == "reset":
            with _agent_lock:
                entry = _agent_processes.get(profile)
            if entry:
                try:
                    os.kill(entry["pid"], signal.SIGKILL if hasattr(signal, 'SIGKILL') else 9)
                except ProcessLookupError: pass
                _agent_processes.pop(profile, None)
            config_path = os.path.join(os.path.expanduser("~/hermes-data/profiles"), profile, "config.yaml")
            model = "hermes-agent"
            try:
                with open(config_path) as f:
                    cfg = yaml.safe_load(f) or {}
                model = (cfg.get("model") or {}).get("default", "hermes-agent")
            except: pass
            try:
                proc = subprocess.Popen(
                    ["hermes", "chat", "-q", f"Agent {profile} reset and restarted."],
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                )
                with _agent_lock:
                    _agent_processes[profile] = {
                        "pid": proc.pid, "started_at": time.strftime("%H:%M:%S"),
                        "model": model, "status": "running",
                    }
                return self._json({"ok": True, "profile": profile, "pid": proc.pid, "status": "running"})
            except Exception as e:
                return self._json({"ok": False, "error": str(e)}, 500)
        elif action == "kill":
            with _agent_lock:
                entry = _agent_processes.pop(profile, None)
            if entry:
                try:
                    os.kill(entry["pid"], signal.SIGKILL if hasattr(signal, 'SIGKILL') else 9)
                except ProcessLookupError: pass
                except Exception as e:
                    return self._json({"ok": False, "error": str(e)}, 500)
            return self._json({"ok": True, "profile": profile, "status": "killed"})
        return self._json({"error": f"Unknown action: {action}"}, 400)

    def do_GET(self):
        path = urlparse(self.path).path
        if not self._check_rate_limit():
            return

        # ── App state (SQLite-backed sessions/messages) ─────────
        if path == "/v1/app/sessions":
            return self._json({"sessions": list_app_sessions()})

        if path.startswith("/v1/app/sessions/") and path.endswith("/messages"):
            sid = path.split("/")[4]
            return self._json({"messages": get_session_messages(sid)})

        if path.startswith("/v1/app/runs/"):
            rid = path.split("/")[4]
            if path.endswith("/events"):
                return self._json({"events": get_run_events(rid)})
            run = get_app_run(rid)
            return self._json(run or {"error": "not found"}, 404 if not run else 200)

        if path == "/v1/app/events/recent":
            with _db_lock, db() as conn:
                rows = conn.execute("""SELECT e.*, r.session_id, r.input
                    FROM app_run_events e
                    JOIN app_runs r ON r.id = e.app_run_id
                    ORDER BY e.rowid DESC LIMIT 50""").fetchall()
                return self._json({"events": [dict(r) for r in rows]})

        # ── Vault ──────────────────────────────────────────────
        if path == "/v1/vault/root":
            vault_root = VAULT_BASE or os.environ.get("HERMES_VAULT_PATH") or os.environ.get("VITE_OBSIDIAN_VAULT_PATH") or os.environ.get("OBSIDIAN_VAULT_PATH") or os.path.expanduser("~/Documents/Obsidian Vault")
            for c in [vault_root, os.path.expanduser("~/Documents/Obsidian Vault")]:
                if os.path.isdir(c): return self._json({"root": c})
            return self._json({"error": "vault not found"}, 404)

        if path == "/v1/vault/list":
            p = parse_qs(urlparse(self.path).query).get("path", [""])[0]
            if not p: return self._json({"entries": []})
            if not self._is_safe_vault_path(p):
                return self._json({"error": "path outside vault"}, 403)
            try:
                entries = [{"name": e.name, "path": e.path, "is_dir": e.is_dir(), "is_markdown": e.name.endswith(".md"), "size": e.stat().st_size}
                           for e in os.scandir(p) if not e.name.startswith(".")]
                entries.sort(key=lambda e: (not e["is_dir"], e["name"].lower()))
                return self._json({"entries": entries})
            except: return self._json({"entries": []})

        if path == "/v1/vault/read":
            p = parse_qs(urlparse(self.path).query).get("path", [""])[0]
            if not p: return self._json({"error": "path required"}, 400)
            if not self._is_safe_vault_path(p):
                return self._json({"error": "path outside vault"}, 403)
            try:
                with open(p, encoding="utf-8") as f: return self._json({"content": f.read()})
            except Exception as e: return self._json({"error": str(e)}, 500)

        if path == "/v1/vault/search":
            q = parse_qs(urlparse(self.path).query)
            sq = q.get("q", [""])[0]
            root = q.get("root", [os.path.expanduser("~")])[0]
            if not sq: return self._json({"results": []})
            if root and not self._is_safe_vault_path(root):
                return self._json({"results": [], "error": "search root outside vault"}, 403)
            results = []
            try:
                for dirpath, dirs, files in os.walk(root):
                    dirs[:] = [d for d in dirs if not d.startswith(".")]
                    for f in files:
                        if f.endswith(".md") and sq.lower() in f.lower():
                            p = os.path.join(dirpath, f)
                            results.append({"name": f, "path": p, "is_dir": False, "is_markdown": True, "size": os.path.getsize(p)})
                            if len(results) >= 50: break
                    if len(results) >= 50: break
            except: pass
            return self._json({"results": results})

        if path == "/v1/tasks":
            try:
                kb = sqlite3.connect(KANBAN_DB_PATH, timeout=2)
                kb.row_factory = sqlite3.Row
                rows = kb.execute("SELECT * FROM tasks WHERE status NOT IN ('archived') ORDER BY created_at DESC").fetchall()
                tasks = [dict(r) for r in rows]
                kb.close()
                # Enrich with task numbers from our SQLite
                with _db_lock, db() as conn:
                    for t in tasks:
                        r = conn.execute("SELECT task_number, display_status FROM task_results WHERE task_id=?", (t["id"],)).fetchone()
                        if r:
                            t["task_number"] = r[0]
                            display_status = reconcile_task_display_status(t["id"], r[1], conn)
                            if display_status and t.get("status") not in ("done",):
                                t["status"] = display_status
                        else:
                            num = next_task_number(conn)
                            conn.execute("""INSERT INTO task_results(task_id,task_number,title,created_at,updated_at)
                                          VALUES(?,?,?,?,?)""", (t["id"], num, t.get("title","Untitled"), now_iso(), now_iso()))
                            t["task_number"] = num
                return self._json({"tasks": tasks})
            except Exception as e:
                return self._json({"tasks": [], "error": str(e)})

        if path == "/v1/kanban/events":
            """Return kanban events since a given event ID for incremental updates.
            
            Query params:
              since (int) — last event ID the caller knows about (default 0)
            
            Returns the current latest_event_id so the caller knows if anything changed.
            If since >= latest_event_id, returns changed=false and the caller can skip
            re-fetching the full board.
            """
            q = parse_qs(urlparse(self.path).query)
            since = int(q.get("since", ["0"])[0])
            try:
                kb = sqlite3.connect(KANBAN_DB_PATH, timeout=2)
                kb.row_factory = sqlite3.Row
                latest = kb.execute("SELECT COALESCE(MAX(id), 0) AS latest FROM task_events").fetchone()
                latest_id = int(latest["latest"]) if latest else 0
                if since >= latest_id:
                    kb.close()
                    return self._json({"changed": False, "latest_event_id": latest_id})
                rows = kb.execute(
                    "SELECT id, task_id, run_id, kind, payload, created_at FROM task_events WHERE id > ? ORDER BY id ASC LIMIT 200",
                    (since,)
                ).fetchall()
                kb.close()
                events = []
                for r in rows:
                    ev = {
                        "id": r["id"],
                        "task_id": r["task_id"],
                        "run_id": r["run_id"],
                        "kind": r["kind"],
                        "created_at": r["created_at"],
                    }
                    try:
                        ev["payload"] = json.loads(r["payload"]) if r["payload"] else {}
                    except Exception:
                        ev["payload"] = str(r["payload"]) if r["payload"] else {}
                    events.append(ev)
                return self._json({"changed": True, "latest_event_id": latest_id, "events": events})
            except Exception as e:
                return self._json({"changed": False, "latest_event_id": 0, "error": str(e)})

        if path == "/v1/tasks/archive":
            q = parse_qs(urlparse(self.path).query)
            page = int(q.get("page", ["1"])[0])
            limit = int(q.get("limit", ["20"])[0])
            search = q.get("search", [""])[0]
            return self._json(list_archived_tasks(page, limit, search))

        if path.startswith("/v1/tasks/") and path.endswith("/runs"):
            tid = path.split("/")[3]
            return self._json({"runs": get_runs_with_events_by_task(tid)})

        if path.startswith("/v1/tasks/") and path.endswith("/result"):
            tid = path.split("/")[3]
            result = get_task_result(tid)
            return self._json(result or {"error": "not found"}, 404 if not result else 200)

        # ── Agents ─────────────────────────────────────────────
        if path == "/v1/agents":
            code, out, err = hermes("profile", "list")
            agents = []
            if code == 0 and out:
                hermes_base = os.path.expanduser("~/hermes-data/profiles")
                for line in out.split("\n"):
                    cleaned = line.replace("◆", "").strip()
                    if not cleaned or cleaned.startswith(("Profile", "─")) or "───" in cleaned: continue
                    parts = cleaned.split()
                    if len(parts) >= 2:
                        profile = parts[0]
                        # Read SOUL.md for persona emoji/name
                        name = profile.capitalize()
                        emoji = "🤖"
                        soul_path = os.path.join(hermes_base, profile, "SOUL.md")
                        if os.path.exists(soul_path):
                            try:
                                with open(soul_path, encoding="utf-8") as f:
                                    soul = f.read()
                                    if "Orchestrator" in soul: emoji = "🧠"
                                    elif "Research Agent" in soul: emoji = "🔬"
                                    elif "Code Agent" in soul: emoji = "💻"
                                    elif "Creative Agent" in soul: emoji = "🎨"
                                    elif "Copy Agent" in soul: emoji = "✍️"
                                    elif "Ops Agent" in soul: emoji = "⚙️"
                                    elif "Reviewer Agent" in soul: emoji = "✅"
                            except: pass
                        # Merge with tracked process info
                        with _agent_lock:
                            proc = _agent_processes.get(profile)
                        pid = proc["pid"] if proc else None
                        proc_status = proc["status"] if proc else "idle"
                        uptime = 0
                        if proc and proc.get("started_at"):
                            import datetime
                            try:
                                fmt = "%H:%M:%S"
                                started = datetime.datetime.strptime(proc["started_at"], fmt)
                                now = datetime.datetime.strptime(time.strftime(fmt), fmt)
                                uptime = int((now - started).total_seconds())
                            except: pass
                        agents.append({
                            "id": profile, "profile": profile, "name": name,
                            "persona": {"name": name, "emoji": emoji},
                            "model": parts[1] if len(parts) > 1 else "unknown",
                            "status": proc_status,
                            "pid": pid,
                            "uptime_seconds": uptime,
                            "tools_enabled": [],
                            "can_start": not proc or proc_status not in ("running", "frozen"),
                        })
            return self._json({"agents": agents})

        # ── Model catalog ──────────────────────────────────────
        if path == "/v1/models/catalog":
            return self._json(build_model_catalog())

        # ── Profile config ─────────────────────────────────────
        if path.startswith("/v1/profiles/") and path.endswith("/config"):
            profile = path.split("/")[3]
            config_path = os.path.join(os.path.expanduser("~/hermes-data/profiles"), profile, "config.yaml")
            if not os.path.exists(config_path):
                return self._json({"error": f"profile '{profile}' not found"}, 404)
            try:
                with open(config_path, encoding="utf-8") as f:
                    config = yaml.safe_load(f) or {}
                model_cfg = config.get("model") or {}
                return self._json({
                    "name": profile,
                    "config": config,
                    "model": model_cfg.get("default") or model_cfg.get("model") or "",
                    "provider": model_cfg.get("provider") or "",
                })
            except Exception as e:
                return self._json({"error": str(e)}, 500)

        # ── Agent actions (POST-only; reject GET for actions) ──
        if path.startswith("/v1/agents/") and len(path) > 10:
            parts = path.split("/")
            actions_set = {"start", "stop", "freeze", "unfreeze", "reset", "kill"}
            action = parts[-1] if parts[-1] in actions_set else None
            if action:
                return self._json({"error": "use POST for agent actions"}, 405)

        # ── Cron jobs ───────────────────────────────────────────
        if path == "/v1/cron":
            code, out, err = hermes("cron", "list", timeout=10)
            return self._json({"jobs": parse_cron_list(out or ""), "ok": code == 0, "error": err or None})

        if path == "/v1/setup/status":
            return self._json(setup_config_snapshot())

        # ── Status ─────────────────────────────────────────────
        if path == "/v1/status":
            _, out, _ = hermes("profile", "list", timeout=5)
            agents = []
            if out:
                for line in out.split("\n"):
                    cleaned = line.replace("◆", "").strip()
                    if not cleaned or cleaned.startswith(("Profile", "─")) or "────" in cleaned: continue
                    parts = cleaned.split()
                    if len(parts) >= 2:
                        agents.append({"id": parts[0], "profile": parts[0], "model": parts[1] if len(parts) > 1 else "", "status": "idle"})
            return self._json({"agents": agents, "task_count": 0, "agent_count": len(agents)})

        # ── Swarm status ───────────────────────────────────────
        if path.startswith("/v1/swarm/") and len(path) > 10:
            sid = path.split("/")[-1]
            with _swarm_lock: s = _swarm_sessions.get(sid)
            return self._json(s or {"error": "not found"}, 404 if not s else 200)

        self._error("Not found", 404)

    def do_POST(self):
        path = urlparse(self.path).path
        if not self._check_rate_limit():
            return
        body = self._read_body()
        if body is None:
            return

        # ── Setup/settings persistence ─────────────────────────
        if path == "/v1/setup/config":
            try:
                return self._json({"ok": True, "config": apply_setup_config(body)})
            except Exception as e:
                return self._json({"ok": False, "error": str(e)}, 500)

        # ── App state (SQLite-backed sessions/messages) ─────────
        if path == "/v1/app/sessions":
            sess = upsert_session(body)
            return self._json({"session": sess}, 201)

        if path.startswith("/v1/app/sessions/") and path.endswith("/messages"):
            sid = path.split("/")[4]
            messages = body.get("messages", [])
            if not isinstance(messages, list):
                return self._json({"error": "messages must be a list"}, 400)
            replace_session_messages(sid, messages)
            return self._json({"ok": True, "messages": get_session_messages(sid)})

        if path == "/v1/app/chat/send":
            try:
                run = create_app_chat_run(body)
                return self._json({"run": run}, 202)
            except ValueError as e:
                return self._json({"error": str(e)}, 400)
            except Exception as e:
                return self._json({"error": str(e)}, 500)

        if path.startswith("/v1/app/runs/") and path.endswith("/stop"):
            rid = path.split("/")[4]
            return self._json({"ok": stop_app_run(rid)})

        # ── Agent actions (POST) ─────────────────────────────────
        if path.startswith("/v1/agents/") and len(path) > 10:
            parts = path.split("/")
            actions_set = {"start", "stop", "freeze", "unfreeze", "reset", "kill"}
            profile = parts[-2] if parts[-1] in actions_set else parts[-1]
            action = parts[-1] if parts[-1] in actions_set else None
            if not action:
                return self._json({"error": f"Unknown action: {action}"}, 400)
            # Delegate to the shared handler
            return self._handle_agent_action(profile, action)

        # ── Missions (Conductor) ─────────────────────────────────
        if path == "/v1/missions":
            goal = body.get("goal", "").strip()
            if not goal:
                return self._json({"error": "goal required"}, 400)
            try:
                # Create a real Hermes run for this mission
                run = create_app_chat_run({
                    "session_id": f"mission_{uuid.uuid4().hex[:8]}",
                    "input": goal,
                    "model": "hermes-agent",
                })
                return self._json({
                    "ok": True,
                    "mission_id": run.get("id", f"mission_{uuid.uuid4().hex[:8]}"),
                    "run": run,
                    "status": "started",
                }, 202)
            except Exception as e:
                return self._json({"ok": False, "error": str(e)}, 500)

        if path == "/v1/swarm":
            question, agents, pattern, max_rounds = body.get("question", ""), body.get("agents", []), body.get("pattern", "debate"), body.get("max_rounds", 3)
            if not question or len(agents) < 2: return self._json({"error": "question + 2+ agents required"}, 400)
            sid = f"swarm_{uuid.uuid4().hex[:8]}"
            with _swarm_lock:
                _swarm_sessions[sid] = {"id": sid, "question": question, "pattern": pattern, "max_rounds": max_rounds, "current_round": 0, "status": "starting",
                                        "agents": [{"profile": a.get("profile", f"a{i}"), "role": a.get("role", "participant"), "model": a.get("model", "")} for i, a in enumerate(agents)],
                                        "messages": [], "consensus": None, "created_at": time.strftime("%H:%M:%S")}
            t = threading.Thread(target=debate_worker, args=(sid, question, _swarm_sessions[sid]["agents"], pattern, max_rounds), daemon=True)
            t.start()
            return self._json({"swarm_id": sid, "status": "starting", "question": question, "agents": len(agents), "max_rounds": max_rounds, "check": f"GET /v1/swarm/{sid}"}, 202)

        # ── Swarm intervention ───────────────────────────────────
        if path.startswith("/v1/swarm/") and path.endswith("/intervene"):
            sid = path.split("/")[3]
            message = body.get("message", "").strip()
            if not message:
                return self._json({"error": "message required"}, 400)
            with _swarm_lock:
                session = _swarm_sessions.get(sid)
                if not session:
                    return self._json({"error": "swarm not found"}, 404)
                if session["status"] not in ("starting", "running"):
                    return self._json({"error": f"swarm is {session['status']}, not running"}, 400)
                # Add human intervention message
                session["messages"].append({
                    "agent": "human", "role": "Intervention",
                    "message": message, "round": session["current_round"],
                    "timestamp": time.strftime("%H:%M:%S"),
                })
                # Kick off an extra round with the intervention context
                extra_round = session["current_round"] + 1
                session["max_rounds"] = max(session["max_rounds"], extra_round)
            t = threading.Thread(target=debate_worker, args=(
                sid, session["question"], session["agents"], session["pattern"],
                session["max_rounds"]
            ), daemon=True)
            t.start()
            return self._json({"ok": True, "swarm_id": sid, "intervention": message, "status": "running"})

        if path == "/v1/tasks":
            title = body.get("title", "Untitled")
            assignee = body.get("assignee_profile", "") or body.get("assignee", "")
            description = body.get("description", "") or body.get("body", "")
            assignee_profiles = body.get("assignee_profiles", "")
            frontend_status = body.get("status", "ready")
            # Generate task ID and insert directly into kanban.db
            import uuid
            task_id = f"t_{uuid.uuid4().hex[:8]}"
            ts = int(time.time())
            status = "triage" if frontend_status == "todo" else frontend_status
            if status not in ("triage", "ready", "in_progress", "review", "done", "blocked"):
                status = "ready"
            try:
                kb = sqlite3.connect(KANBAN_DB_PATH, timeout=2)
                kb.execute("""INSERT INTO tasks(id,title,body,assignee,status,priority,created_by,created_at,workspace_kind)
                            VALUES(?,?,?,?,?,?,?,?,?)""",
                          (task_id, title, description, assignee, status, 0, "user", ts, "scratch"))
                kb.commit()
                kb.close()
            except Exception as e:
                return self._json({"ok": False, "error": str(e)}, 500)
            # Assign sequential number and store in task_results
            task_number = next_task_number()
            upsert_task_result(task_id, task_number, title, display_status=frontend_status or None)
            return self._json({"ok": True, "task_id": task_id, "task_number": task_number, "title": title}, 201)

        # ── Task execute (background, no chat visible) ─────────
        if path == "/v1/tasks/execute":
            task_id = body.get("task_id", "")
            profiles = body.get("profiles", [])
            prompt = body.get("prompt", "")
            models = body.get("models") or {}
            if not isinstance(models, dict):
                models = {}
            if not task_id or not profiles:
                return self._json({"error": "task_id and profiles required"}, 400)
            runs = []
            for profile in profiles:
                session_id = f"task-exec-{task_id}-{profile}-{int(time.time()*1000)}"
                model = models.get(profile) or body.get("model_override") or profile
                try:
                    run = create_app_chat_run({
                        "session_id": session_id,
                        "content": prompt,
                        "model": model,
                        "task_id": task_id,
                        "hidden": True,
                    })
                    runs.append({"profile": profile, "model": model, "run_id": run.get("id") if run else None, "status": "started"})
                except Exception as e:
                    runs.append({"profile": profile, "error": str(e), "status": "failed"})
            return self._json({"ok": True, "task_id": task_id, "runs": runs}, 202)

        # ── Task stop (cancel all active runs) ─────────────────
        if path.startswith("/v1/tasks/") and path.endswith("/stop"):
            tid = path.split("/")[3]
            runs = get_runs_by_task(tid)
            stopped = []
            for r in runs:
                if r["status"] not in ("completed", "failed", "cancelled"):
                    stop_app_run(r["id"])
                    stopped.append({"run_id": r["id"], "gateway_run_id": r.get("gateway_run_id"), "status": r["status"]})
            # Move kanban task back to ready so user can restart
            try:
                kb = sqlite3.connect(KANBAN_DB_PATH, timeout=2)
                kb.execute("UPDATE tasks SET status=?, updated_at=? WHERE id=? AND status=?",
                           ("ready", int(time.time()), tid, "in_progress"))
                kb.commit()
                kb.close()
            except Exception:
                pass
            return self._json({"ok": True, "task_id": tid, "stopped": stopped, "count": len(stopped)})

        # ── Task result / archive (POST) ───────────────────────
        if path.startswith("/v1/tasks/") and path.endswith("/result"):
            tid = path.split("/")[3]
            summary = body.get("summary", "")
            files_changed = body.get("files_changed", [])
            changelog = body.get("changelog", "")
            agent_outputs = body.get("agent_outputs", [])
            with _db_lock, db() as conn:
                result = conn.execute("SELECT * FROM task_results WHERE task_id=?", (tid,)).fetchone()
            if result:
                upsert_task_result(tid, result["task_number"], result["title"], summary, files_changed, changelog, agent_outputs)
            else:
                upsert_task_result(tid, 0, tid, summary, files_changed, changelog, agent_outputs)
            return self._json({"ok": True})

        if path.startswith("/v1/tasks/") and path.endswith("/archive"):
            tid = path.split("/")[3]
            archive_task(tid)
            return self._json({"ok": True})

        if path.startswith("/v1/profiles/") and path.endswith("/config"):
            profile = path.split("/")[3]
            model = (body.get("model") or "").strip()
            provider = (body.get("provider") or "").strip()
            if not model:
                return self._json({"ok": False, "error": "model required"}, 400)
            config_path = os.path.join(os.path.expanduser("~/hermes-data/profiles"), profile, "config.yaml")
            if not os.path.exists(config_path):
                return self._json({"ok": False, "error": f"profile '{profile}' not found"}, 404)
            try:
                with open(config_path, encoding="utf-8") as f:
                    config = yaml.safe_load(f) or {}
                model_cfg = dict(config.get("model") or {})
                resolved_provider = provider or resolve_model_provider(model)
                model_cfg["default"] = model
                # Remove the stale Express-era key; Hermes profiles read model.default.
                model_cfg.pop("model", None)
                if resolved_provider:
                    model_cfg["provider"] = resolved_provider
                    base_url = provider_base_url(resolved_provider)
                    if base_url:
                        model_cfg["base_url"] = base_url
                config["model"] = model_cfg
                with open(config_path, "w", encoding="utf-8") as f:
                    yaml.safe_dump(config, f, sort_keys=False, allow_unicode=True)
                return self._json({"ok": True, "name": profile, "model": model, "provider": model_cfg.get("provider", "")})
            except Exception as e:
                return self._json({"ok": False, "error": str(e)}, 500)

        if path == "/v1/cron":
            try:
                cmd = build_cron_create_command(body)
            except ValueError as e:
                return self._json({"ok": False, "error": str(e)}, 400)
            code, out, err = hermes(*cmd, timeout=20)
            ok = cron_cli_ok(code, out, err)
            return self._json({"ok": ok, "output": out, "error": err or None}, 201 if ok else cron_status_for_output(out))

        if path.startswith("/v1/cron/") and len(path) > 9:
            parts = path.split("/")
            job_id = parts[-2] if parts[-1] in ("pause", "resume", "run") else parts[-1]
            action = parts[-1] if parts[-1] in ("pause", "resume", "run") else None
            if action:
                code, out, err = hermes("cron", action, job_id, timeout=20)
                ok = cron_cli_ok(code, out, err)
                return self._json({"ok": ok, "output": out, "error": err or None}, 200 if ok else cron_status_for_output(out))

        if path == "/v1/audio/transcriptions":
            return self._handle_transcription(body)

    def _handle_transcription(self, body):
        audio_b64 = body.get("audio_base64", "")
        mime_type = body.get("mime_type", "audio/webm")
        if not audio_b64:
            return self._json({"error": "audio_base64 required"}, 400)
        import base64
        audio_bytes = base64.b64decode(audio_b64)
        ext = {"audio/webm": ".webm", "audio/mp4": ".mp4", "audio/wav": ".wav", "audio/ogg": ".ogg"}.get(mime_type, ".webm")
        tmp = tempfile.NamedTemporaryFile(suffix=ext, delete=False)
        try:
            tmp.write(audio_bytes)
            tmp.close()
            model = _get_whisper_model("small")
            segments, info = model.transcribe(tmp.name, beam_size=3, language="pt")
            text = " ".join(seg.text for seg in segments)
            return self._json({"text": text.strip() or ""})
        except Exception as e:
            return self._json({"error": str(e)}, 500)
        finally:
            os.unlink(tmp.name)

    def do_PATCH(self):
        path = urlparse(self.path).path
        if not self._check_rate_limit():
            return
        body = self._read_body()
        if body is None:
            return
        if path.startswith("/v1/cron/") and len(path) > 9:
            job_id = path.split("/")[-1]
            try:
                cmd = build_cron_edit_command(job_id, body)
            except ValueError as e:
                return self._json({"ok": False, "error": str(e)}, 400)
            code, out, err = hermes(*cmd, timeout=20)
            ok = cron_cli_ok(code, out, err)
            return self._json({"ok": ok, "output": out, "error": err or None}, 200 if ok else cron_status_for_output(out))

        if path.startswith("/v1/tasks/") and len(path) > 10:
            tid = path.split("/")[-1]
            status_change = body.get("status", "").strip()
            # Use set_task_kanban_status for all status transitions
            # (handles claim cleanup when leaving "running", updates both DBs)
            if status_change:
                result = set_task_kanban_status(tid, status_change)
                if result is None:
                    return self._json({"ok": False, "error": "Cannot move directly to 'running'. Use kanban claim instead."}, 400)
                if result is False:
                    return self._json({"ok": False, "error": "Task not found"}, 404)
            # Reassign via direct kanban.db update
            if "assignee_profile" in body:
                profile = body.get("assignee_profile", "").strip() or None
                try:
                    kb = sqlite3.connect(KANBAN_DB_PATH, timeout=2)
                    kb.execute("UPDATE tasks SET assignee=? WHERE id=?", (profile, tid))
                    kb.commit()
                    kb.close()
                except Exception:
                    pass
                if len(body) <= 2:
                    return self._json({"ok": True})
            if status_change:
                return self._json({"ok": True, "note": "status updated"})
            return self._json({"ok": True, "note": "limited updates supported; title changes require recreate"})

        # ── Vault write (create or overwrite note) ──────────────
        if path == "/v1/vault/write":
            file_path = body.get("path", "")
            content = body.get("content", "")
            if not file_path:
                return self._json({"error": "path required"}, 400)
            if not self._is_safe_vault_path(file_path):
                return self._json({"error": "path outside vault"}, 403)
            try:
                os.makedirs(os.path.dirname(os.path.abspath(file_path)), exist_ok=True)
                with open(file_path, "w", encoding="utf-8") as f:
                    f.write(content)
                return self._json({"ok": True, "path": file_path})
            except Exception as e:
                return self._json({"error": str(e)}, 500)

        # ── Vault rename/move ──────────────────────────────────
        if path == "/v1/vault/rename":
            old_path = body.get("old_path", "")
            new_path = body.get("new_path", "")
            if not old_path or not new_path:
                return self._json({"error": "old_path and new_path required"}, 400)
            if not self._is_safe_vault_path(old_path) or not self._is_safe_vault_path(new_path):
                return self._json({"error": "path outside vault"}, 403)
            try:
                os.renames(old_path, new_path)
                return self._json({"ok": True, "old_path": old_path, "new_path": new_path})
            except Exception as e:
                return self._json({"error": str(e)}, 500)

        # ── File open (OS default editor) ───────────────────────
        if path == "/v1/file/open":
            file_path = body.get("path", "").strip()
            if not file_path:
                return self._json({"error": "path required"}, 400)
            file_path = os.path.expanduser(file_path)
            if not os.path.exists(file_path):
                return self._json({"error": f"file not found: {file_path}"}, 404)
            try:
                opener = "wslview" if sys.platform == "linux" and "microsoft" in os.uname().release.lower() else "xdg-open"
                subprocess.Popen([opener, file_path], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                return self._json({"ok": True, "path": file_path})
            except Exception as e:
                return self._json({"error": str(e)}, 500)

        self._error("Not found", 404)

    def do_DELETE(self):
        path = urlparse(self.path).path
        if not self._check_rate_limit():
            return
        if path.startswith("/v1/cron/") and len(path) > 9:
            job_id = path.split("/")[-1]
            if not job_id or "/" in job_id:
                return self._json({"ok": False, "error": "job id required"}, 400)
            code, out, err = hermes("cron", "remove", job_id, timeout=20)
            ok = cron_cli_ok(code, out, err)
            return self._json({"ok": ok, "output": out, "error": err or None}, 200 if ok else 404)

        if path.startswith("/v1/tasks/archive/") and len(path) > 18:
            tid = path.split("/")[4]
            with _db_lock, db() as conn:
                conn.execute("DELETE FROM task_results WHERE task_id=?", (tid,))
                conn.execute("DELETE FROM app_runs WHERE task_id=?", (tid,))
            try:
                kb = sqlite3.connect(KANBAN_DB_PATH, timeout=2)
                kb.execute("UPDATE tasks SET status='archived' WHERE id=?", (tid,))
                kb.commit()
                kb.close()
            except Exception:
                pass
            return self._json({"ok": True})

        if path.startswith("/v1/tasks/") and len(path) > 10:
            tid = path.split("/")[-1]
            try:
                kb = sqlite3.connect(KANBAN_DB_PATH, timeout=2)
                kb.execute("UPDATE tasks SET status='archived' WHERE id=?", (tid,))
                kb.commit()
                kb.close()
            except Exception:
                pass
            return self._json({"ok": True})

        if path.startswith("/v1/app/sessions/"):
            sid = path.split("/")[4]
            with _db_lock, db() as conn:
                conn.execute("DELETE FROM messages WHERE session_id=?", (sid,))
                conn.execute("DELETE FROM sessions WHERE id=?", (sid,))
            return self._json({"ok": True})

        # ── Vault delete ────────────────────────────────────────
        if path == "/v1/vault/delete":
            p = parse_qs(urlparse(self.path).query).get("path", [""])[0]
            if not p:
                return self._json({"error": "path required"}, 400)
            if not self._is_safe_vault_path(p):
                return self._json({"error": "path outside vault"}, 403)
            try:
                if os.path.isdir(p):
                    os.rmdir(p)
                else:
                    os.remove(p)
                return self._json({"ok": True, "path": p})
            except Exception as e:
                return self._json({"error": str(e)}, 500)

        self._error("Not found", 404)

    def log_message(self, *args): print(f"[bridge] {args[0]} {args[1]}", file=sys.stderr)


def main():
    init_db()
    s = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=recover_nonterminal_app_runs, daemon=True).start()
    threading.Thread(target=_cleanup_rate_limit_cache, daemon=True).start()
    print(f"Hermes Desktop Bridge → http://127.0.0.1:{PORT}")
    print(f"  App DB: {DB_PATH} (/v1/app/sessions, /v1/app/sessions/{{id}}/messages)")
    print(f"  Vault: /v1/vault/root, /v1/vault/list, /v1/vault/read, /v1/vault/search")
    print(f"  Tasks: GET/POST /v1/tasks, PATCH /v1/tasks/{'{id}'}")
    print(f"  Agents: GET /v1/agents")
    print(f"  Swarm: POST /v1/swarm, GET /v1/swarm/{'{id}'}")
    print(f"  Audio: POST /v1/audio/transcriptions (Whisper small, lang=pt)")
    try: s.serve_forever()
    except KeyboardInterrupt: s.server_close()


if __name__ == "__main__":
    main()
