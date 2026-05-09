from http.server import HTTPServer, BaseHTTPRequestHandler
import json, sys

PORT = 8643

class TestHandler(BaseHTTPRequestHandler):
    def _json(self, data, status=200):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())
    def do_GET(self):
        self._json({'tasks': [{'id': 't_test', 'title': 'Test Task', 'task_number': 1}]})
    def log_message(self, *args): pass

s = HTTPServer(('127.0.0.1', PORT), TestHandler)
sys.stdout.write(f"Test server on {PORT}\n")
sys.stdout.flush()
s.serve_forever()
