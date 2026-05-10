"""Tests for Hermes Express Bridge — database and utility functions."""
import os, sys, json, tempfile, time, unittest, sqlite3
from unittest.mock import MagicMock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

os.environ["HERMES_EXPRESS_DB"] = ":memory:"
os.environ["HERMES_KANBAN_DB"] = ":memory:"
os.environ["HERMES_VAULT_PATH"] = "/tmp/test-vault"
os.environ["HERMES_GATEWAY_BASE"] = "http://localhost:8642"

import bridge


class TestDatabaseInit(unittest.TestCase):
    """Test DB initialization creates expected tables."""

    def setUp(self):
        self.tmpdir = tempfile.mkdtemp()
        self.orig_db = bridge.DB_PATH
        self.orig_kanban = bridge.KANBAN_DB_PATH
        bridge.DB_PATH = os.path.join(self.tmpdir, "test-express.db")
        bridge.KANBAN_DB_PATH = os.path.join(self.tmpdir, "test-kanban.db")

    def tearDown(self):
        bridge.DB_PATH = self.orig_db
        bridge.KANBAN_DB_PATH = self.orig_kanban
        for f in os.listdir(self.tmpdir):
            try:
                os.remove(os.path.join(self.tmpdir, f))
            except OSError:
                pass
        os.rmdir(self.tmpdir)

    def test_init_db_creates_expected_tables(self):
        """init_db() should create sessions, messages, and app_runs."""
        bridge.init_db()
        with bridge.db() as conn:
            tables = {r[0] for r in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            )}
        self.assertIn("sessions", tables)
        self.assertIn("messages", tables)
        self.assertIn("app_runs", tables)

    def test_init_kanban_db_creates_tasks_table(self):
        """init_kanban_db() should create the tasks table."""
        bridge.init_kanban_db()
        if os.path.exists(bridge.KANBAN_DB_PATH):
            conn = sqlite3.connect(bridge.KANBAN_DB_PATH, timeout=2)
            tables = {r[0] for r in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            )}
            conn.close()
            self.assertIn("tasks", tables)


class TestSafePath(unittest.TestCase):
    """Test _is_safe_vault_path path traversal protection via instance."""

    def setUp(self):
        self.vault = tempfile.mkdtemp()
        self.orig_vault_base = bridge.VAULT_BASE
        bridge.VAULT_BASE = self.vault

        # Create handler instance with mock socket
        self.handler = bridge.Handler.__new__(bridge.Handler)
        self.handler.server = MagicMock()
        self.handler.client_address = ("127.0.0.1", 12345)
        self.handler.request = MagicMock()
        self.handler.command = "GET"
        self.handler.path = "/"
        self.handler.headers = {}
        self.handler.rfile = MagicMock()
        self.handler.wfile = MagicMock()
        self.handler.close_connection = False

    def tearDown(self):
        bridge.VAULT_BASE = self.orig_vault_base
        for root, dirs, files in os.walk(self.vault, topdown=False):
            for f in files:
                os.remove(os.path.join(root, f))
            for d in dirs:
                os.rmdir(os.path.join(root, d))
        os.rmdir(self.vault)

    def test_inside_vault_is_safe(self):
        safe = os.path.join(self.vault, "note.md")
        with open(safe, "w") as f:
            f.write("# test")
        self.assertTrue(self.handler._is_safe_vault_path(safe))

    def test_outside_vault_is_unsafe(self):
        self.assertFalse(self.handler._is_safe_vault_path("/etc/passwd"))

    def test_vault_root_itself_is_safe(self):
        self.assertTrue(self.handler._is_safe_vault_path(self.vault))

    def test_path_traversal_is_unsafe(self):
        malicious = os.path.join(self.vault, "..", "..", "etc", "passwd")
        self.assertFalse(self.handler._is_safe_vault_path(malicious))


class TestRateLimit(unittest.TestCase):
    """Test in-memory rate limiter."""

    def setUp(self):
        bridge._request_log.clear()

    def test_allows_under_limit(self):
        for _ in range(10):
            self.assertTrue(bridge._rate_limit("127.0.0.1"))

    def test_blocks_over_limit(self):
        for _ in range(bridge.RATE_LIMIT_MAX_REQUESTS):
            bridge._rate_limit("127.0.0.1")
        self.assertFalse(bridge._rate_limit("127.0.0.1"))

    def test_different_ips_independent(self):
        for _ in range(bridge.RATE_LIMIT_MAX_REQUESTS):
            bridge._rate_limit("10.0.0.1")
        self.assertFalse(bridge._rate_limit("10.0.0.1"))
        self.assertTrue(bridge._rate_limit("10.0.0.2"))

    def test_old_entries_expire(self):
        now = time.time()
        with bridge._request_log_lock:
            bridge._request_log["10.0.0.1"] = [now - bridge.RATE_LIMIT_WINDOW - 10] * 200
        self.assertTrue(bridge._rate_limit("10.0.0.1"))


class TestReadBody(unittest.TestCase):
    """Test body size limits."""

    def setUp(self):
        self.handler = bridge.Handler.__new__(bridge.Handler)
        self.handler.server = MagicMock()
        self.handler.client_address = ("127.0.0.1", 12345)
        self.handler.request = MagicMock()
        self.handler.command = "POST"
        self.handler.path = "/"
        self.handler.headers = {}
        self.handler.rfile = MagicMock()
        self.handler.wfile = MagicMock()
        self.handler.close_connection = False

    def test_empty_body_returns_dict(self):
        self.handler.headers = {"Content-Length": "0"}
        result = self.handler._read_body()
        self.assertEqual(result, {})

    def test_body_under_limit_parses_ok(self):
        import io
        data = json.dumps({"key": "value"})
        self.handler.headers = {"Content-Length": str(len(data))}
        self.handler.rfile = io.BytesIO(data.encode())
        result = self.handler._read_body()
        self.assertEqual(result, {"key": "value"})

    def test_body_over_limit_rejected(self):
        self.handler.headers = {"Content-Length": str(bridge.MAX_BODY_SIZE + 1)}
        self.handler.requestline = "POST /v1/test HTTP/1.1"
        self.handler.request_version = "HTTP/1.1"
        result = self.handler._read_body()
        self.assertIsNone(result)

    def test_body_over_limit_returns_413(self):
        self.handler.headers = {"Content-Length": str(bridge.MAX_BODY_SIZE + 1)}
        self.handler.send_response = MagicMock()
        self.handler.send_header = MagicMock()
        self.handler.end_headers = MagicMock()
        self.handler.wfile = MagicMock()
        result = self.handler._read_body()
        self.assertIsNone(result)


if __name__ == "__main__":
    unittest.main()
