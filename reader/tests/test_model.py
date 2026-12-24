import json
import threading
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import Any

import pytest

from ratereader.model import ask

received: list[dict[str, Any]] = []


class _Server(BaseHTTPRequestHandler):
    def do_POST(self) -> None:
        received.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
        content = json.dumps({"found": False})
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps({"choices": [{"message": {"content": content}}]}).encode())

    def log_message(self, format: str, *args: object) -> None:
        pass


@pytest.fixture
def server() -> Iterator[str]:
    received.clear()
    http = HTTPServer(("localhost", 0), _Server)
    threading.Thread(target=http.serve_forever, daemon=True).start()
    yield f"http://localhost:{http.server_port}"
    http.shutdown()


def test_asks_for_the_same_answer_every_time_in_a_fixed_shape(server: str) -> None:
    assert ask(server, "some-model", "Question?", {"type": "object"}) == {"found": False}
    assert received[0]["temperature"] == 0
    assert received[0]["response_format"]["json_schema"]["schema"] == {"type": "object"}
