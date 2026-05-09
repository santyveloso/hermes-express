#!/usr/bin/env python3
"""Hermes Express Bridge — companion API for the Hermes Express App."""
import json, os, subprocess, sys, threading, time, uuid, re, tempfile, sqlite3
import yaml
from concurrent.futures import ThreadPoolExecutor, as_completed
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
from urllib import request, error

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
DB_PATH = os.environ.get("HERMES_EXPRESS_DB") or os.path.expanduser("~/hermes-data/hermes-express.db")
_db_lock = threading.Lock()
_swarm_sessions = {}
_swarm_lock = threading.Lock()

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
        """)


def now_iso():
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def rowdict(row):
    return dict(row) if row else None


def list_app_sessions():
    with _db_lock, db() as conn:
        rows = conn.execute("SELECT id,title,created_at,updated_at,model,folder_id as folderId,message_count FROM sessions ORDER BY updated_at DESC").fetchall()
        return [dict(r) for r in rows]


def get_session_messages(session_id):
    with _db_lock, db() as conn:
        # Always return messages in chronological order.
        # app_runs pairs define the canonical user→assistant turn order.
        # Orphan messages (sync'd before app_runs existed) are interleaved
        # by created_at, so old messages appear first and new ones at the bottom.
        msg_rows = conn.execute(
            """SELECT rowid,id,role,content,created_at,audio_data as audioData,thought,tool_call_count as toolCallCount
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
        ordered = []
        seen = set()
        run_msg_ids = set()
        for run in run_rows:
            run_msg_ids.update([run["user_message_id"], run["assistant_message_id"]])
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
        conn.execute("""INSERT INTO sessions(id,title,created_at,updated_at,model,folder_id,message_count)
                      VALUES(?,?,?,?,?,?,COALESCE(?,0))
                      ON CONFLICT(id) DO UPDATE SET title=excluded.title, updated_at=excluded.updated_at, model=excluded.model, folder_id=excluded.folder_id""",
                     (sid, title, created, updated, sess.get("model"), sess.get("folderId"), sess.get("message_count")))
    return {"id": sid, "title": title, "created_at": created, "updated_at": updated, "model": sess.get("model"), "folderId": sess.get("folderId"), "message_count": sess.get("message_count", 0)}


def replace_session_messages(session_id, messages):
    upsert_session({"id": session_id, "title": f"Chat {session_id[-6:]}", "updated_at": now_iso()})
    with _db_lock, db() as conn:
        conn.execute("DELETE FROM messages WHERE session_id=?", (session_id,))
        for i, m in enumerate(messages):
            mid = m.get("id") or f"msg_{uuid.uuid4().hex[:12]}"
            conn.execute("""INSERT INTO messages(id,session_id,role,content,created_at,audio_data,thought,tool_call_count)
                          VALUES(?,?,?,?,?,?,?,?)""",
                         (mid, session_id, m.get("role", "user"), m.get("content", ""), m.get("created_at") or f"{now_iso()}_{i:06d}", m.get("audioData"), m.get("thought"), m.get("toolCallCount")))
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
    upsert_session({"id": session_id, "title": f"Chat {time.strftime('%H:%M:%S')}", "updated_at": ts, "model": model})
    messages = get_session_messages(session_id)
    user_id = body.get("user_message_id") or f"msg_{uuid.uuid4().hex[:12]}"
    assistant_id = body.get("assistant_message_id") or f"stream_{uuid.uuid4().hex[:12]}"
    user_msg = {"id": user_id, "role": "user", "content": content, "created_at": ts, "audioData": audio_data}
    assistant_msg = {"id": assistant_id, "role": "assistant", "content": "", "created_at": f"{ts}_999999"}
    replace_session_messages(session_id, [*messages, user_msg, assistant_msg])
    run_id = f"app_run_{uuid.uuid4().hex[:12]}"
    with _db_lock, db() as conn:
        conn.execute("""INSERT INTO app_runs(id,session_id,user_message_id,assistant_message_id,status,model,input,created_at,updated_at)
                      VALUES(?,?,?,?,?,?,?,?,?)""", (run_id, session_id, user_id, assistant_id, "queued", model, content, ts, ts))
    threading.Thread(target=app_run_worker, args=(run_id,), daemon=True).start()
    return get_app_run(run_id)


def get_app_run(run_id):
    with _db_lock, db() as conn:
        row = conn.execute("SELECT * FROM app_runs WHERE id=?", (run_id,)).fetchone()
    return dict(row) if row else None


def update_app_run(run_id, **fields):
    if not fields: return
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
    msgs = get_session_messages(run["session_id"])
    updated = []
    for m in msgs:
        if m.get("id") == run["assistant_message_id"]:
            m = {**m, "content": final or "..."}
        updated.append(m)
    replace_session_messages(run["session_id"], updated)
    update_app_run(run_id, status=status, output=output, error=error_msg)
    persist_run_event(run_id, f"run.{status}", {"output": output, "error": error_msg})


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
        started = gateway_json("/v1/runs", "POST", {"model": run["model"] or "hermes-agent", "input": run["input"], "conversation_history": conversation_history}, timeout=30)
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
            if data.get("event") == "run.completed":
                final_output = data.get("output") or accumulated_output
                finalize_app_run(run_id, "completed", final_output)
            elif data.get("event") in ("run.failed", "run.cancelled"):
                finalize_app_run(run_id, data.get("event").split(".")[1], accumulated_output, data.get("error") or data.get("event"))
            # Also check SSE event type for raw completed events
            if evt_type == "run.completed":
                finalize_app_run(run_id, "completed", data.get("output") or accumulated_output)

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


def stop_app_run(run_id):
    run = get_app_run(run_id)
    if not run: return False
    if run.get("gateway_run_id"):
        try: gateway_json(f"/v1/runs/{run['gateway_run_id']}/stop", "POST", {}, timeout=10)
        except Exception: pass
    finalize_app_run(run_id, "cancelled", "", "cancelled")
    return True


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


class Handler(BaseHTTPRequestHandler):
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

    def do_GET(self):
        path = urlparse(self.path).path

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
            vault_root = os.environ.get("HERMES_VAULT_PATH") or os.path.expanduser("~/Documents/Obsidian Vault")
            for c in [vault_root, os.path.expanduser("~/Documents/Obsidian Vault")]:
                if os.path.isdir(c): return self._json({"root": c})
            return self._json({"error": "vault not found"}, 404)

        if path == "/v1/vault/list":
            p = parse_qs(urlparse(self.path).query).get("path", [""])[0]
            if not p: return self._json({"entries": []})
            try:
                entries = [{"name": e.name, "path": e.path, "is_dir": e.is_dir(), "is_markdown": e.name.endswith(".md"), "size": e.stat().st_size}
                           for e in os.scandir(p) if not e.name.startswith(".")]
                entries.sort(key=lambda e: (not e["is_dir"], e["name"].lower()))
                return self._json({"entries": entries})
            except: return self._json({"entries": []})

        if path == "/v1/vault/read":
            p = parse_qs(urlparse(self.path).query).get("path", [""])[0]
            if not p: return self._json({"error": "path required"}, 400)
            try:
                with open(p, encoding="utf-8") as f: return self._json({"content": f.read()})
            except Exception as e: return self._json({"error": str(e)}, 500)

        if path == "/v1/vault/search":
            q = parse_qs(urlparse(self.path).query)
            sq, root = q.get("q", [""])[0], q.get("root", [os.path.expanduser("~")])[0]
            if not sq: return self._json({"results": []})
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

        # ── Tasks ──────────────────────────────────────────────
        if path == "/v1/tasks":
            code, out, err = hermes("kanban", "list", "--json")
            if code == 0 and out:
                try: return self._json({"tasks": json.loads(out) if isinstance(json.loads(out), list) else []})
                except: pass
            return self._json({"tasks": []})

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
                        agents.append({
                            "id": profile, "profile": profile, "name": name,
                            "persona": {"name": name, "emoji": emoji},
                            "model": parts[1] if len(parts) > 1 else "unknown",
                            "status": parts[2] if len(parts) > 2 else "idle",
                            "tools_enabled": [],
                            "can_start": True,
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

        # ── Agent actions (start/stop/freeze/reset/kill) ────────
        if path.startswith("/v1/agents/") and len(path) > 10:
            parts = path.split("/")
            profile = parts[-2] if parts[-1] in ("start", "stop", "freeze", "reset", "kill") else parts[-1]
            action = parts[-1] if parts[-1] in ("start", "stop", "freeze", "reset", "kill") else None
            if action == "start":
                code, out, err = hermes("profile", "show", profile, timeout=5)
                if code != 0:
                    return self._json({"ok": False, "error": f"Profile '{profile}' not found"})
                return self._json({"ok": True, "profile": profile, "status": "idle", "message": f"{profile} is ready"})
            elif action == "stop":
                return self._json({"ok": True, "profile": profile, "status": "stopped"})
            elif action == "freeze":
                return self._json({"ok": True, "profile": profile, "status": "frozen"})
            elif action == "reset":
                return self._json({"ok": True, "profile": profile, "status": "idle"})
            elif action == "kill":
                return self._json({"ok": True, "profile": profile, "status": "stopped"})
            return self._json({"error": f"Unknown action: {action}"}, 400)

        # ── Cron jobs ───────────────────────────────────────────
        if path == "/v1/cron":
            code, out, err = hermes("cron", "list", timeout=10)
            return self._json({"jobs": parse_cron_list(out or ""), "ok": code == 0, "error": err or None})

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
        length = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(length)) if length else {}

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

        if path == "/v1/tasks":
            title, assignee = body.get("title", "Untitled"), body.get("assignee_profile", "")
            cmd = ["kanban", "create", title]
            if assignee: cmd.extend(["--assignee", assignee])
            code, out, err = hermes(*cmd)
            return self._json({"ok": code == 0, "task_id": out, "title": title, "error": err}, 201 if code == 0 else 500)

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
        length = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(length)) if length else {}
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
            if body.get("status") == "done":
                code, out, err = hermes("kanban", "complete", tid)
                return self._json({"ok": code == 0, "error": err or None})
            # General update: title, assignee, priority via kanban edit
            title = body.get("title")
            assignee = body.get("assignee_profile")
            if title:
                code, out, err = hermes("kanban", "edit", tid, "--title", title, timeout=15)
                return self._json({"ok": code == 0, "output": out, "error": err or None})
            return self._json({"error": f"unsupported update"}, 400)
        self._error("Not found", 404)

    def do_DELETE(self):
        path = urlparse(self.path).path
        if path.startswith("/v1/cron/") and len(path) > 9:
            job_id = path.split("/")[-1]
            if not job_id or "/" in job_id:
                return self._json({"ok": False, "error": "job id required"}, 400)
            code, out, err = hermes("cron", "remove", job_id, timeout=20)
            ok = cron_cli_ok(code, out, err)
            return self._json({"ok": ok, "output": out, "error": err or None}, 200 if ok else 404)

        if path.startswith("/v1/tasks/") and len(path) > 10:
            tid = path.split("/")[-1]
            code, out, err = hermes("kanban", "archive", tid, timeout=15)
            return self._json({"ok": code == 0, "output": out, "error": err or None})

        if path.startswith("/v1/app/sessions/"):
            sid = path.split("/")[4]
            with _db_lock, db() as conn:
                conn.execute("DELETE FROM messages WHERE session_id=?", (sid,))
                conn.execute("DELETE FROM sessions WHERE id=?", (sid,))
            return self._json({"ok": True})
        self._error("Not found", 404)

    def log_message(self, *args): print(f"[bridge] {args[0]} {args[1]}", file=sys.stderr)


def main():
    init_db()
    s = HTTPServer(("127.0.0.1", PORT), Handler)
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
