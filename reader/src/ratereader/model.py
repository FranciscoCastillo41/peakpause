import json
import urllib.request
from typing import Any

MAX_TOKENS = 400
TIMEOUT_SECONDS = 600


def ask(server: str, name: str, prompt: str, schema: dict[str, Any]) -> dict[str, Any]:
    """One answer from any server that speaks the OpenAI chat format, such as llama.cpp or Ollama."""
    body = {
        "model": name,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0,
        "max_tokens": MAX_TOKENS,
        "response_format": {"type": "json_schema", "json_schema": {"name": "answer", "schema": schema}},
        "chat_template_kwargs": {"enable_thinking": False},
    }
    request = urllib.request.Request(  # noqa: S310
        f"{server}/v1/chat/completions", json.dumps(body).encode(), {"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:  # noqa: S310
        reply = json.load(response)
    return json.loads(reply["choices"][0]["message"]["content"])
