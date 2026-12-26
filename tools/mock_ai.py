#!/usr/bin/env python3
"""Tiny OpenAI-compatible mock upstream for local end-to-end tests.

POST /chat/completions  →  returns a canned reply quoting the system prompt
so tests can assert that grounding/context is being sent.
"""
import json
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        if self.path != "/chat/completions":
            self.send_response(404)
            self.end_headers()
            return
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length)
        auth = self.headers.get("Authorization", "")
        if auth != "Bearer test-key":
            self.send_response(401)
            self.end_headers()
            self.wfile.write(b'{"error":"bad key"}')
            return
        body = json.loads(raw)
        msgs = body.get("messages", [])
        system = msgs[0]["content"] if msgs else ""
        last = msgs[-1]["content"] if msgs else ""
        ctx_density = "Name: Density" in system
        reply = (
            f"MOCK({body.get('model')}) turns={len(msgs)} ctx={'density' if ctx_density else 'none'} "
            f"echo={last[:60]}"
        )
        out = json.dumps({
            "id": "chatcmpl-mock",
            "object": "chat.completion",
            "model": body.get("model"),
            "choices": [{"index": 0, "message": {"role": "assistant", "content": reply}, "finish_reason": "stop"}],
            "usage": {"prompt_tokens": 10, "completion_tokens": 10, "total_tokens": 20},
        }).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 9099
    print(f"mock ai upstream on 0.0.0.0:{port}", flush=True)
    HTTPServer(("0.0.0.0", port), Handler).serve_forever()
