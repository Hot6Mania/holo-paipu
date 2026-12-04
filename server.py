"""Zero-dependency Python web server for local use or self-hosting.

Serves:
  - Static frontend from ./public
  - GET /api/rec?id=<uuid>      Raw .rec proxy (same contract as Cloudflare Pages / Vercel)
  - GET /api/convert?id=<id>    Server-side decoded Tenhou/6 JSON + NAGA URLs
  - GET /api/health             Health check

Run:
  python3 server.py
"""

from __future__ import annotations

from collections import OrderedDict
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import threading
import time
from urllib.parse import parse_qs, urlsplit

from holo_paipu import (
    ConversionError,
    DecodeError,
    FetchError,
    InvalidPaipuIdError,
    build_naga_rounds,
    convert_replay_to_tenhou,
    decode_replay_bytes,
    fetch_replay_bytes,
    parse_paipu_input,
)

ROOT = Path(__file__).resolve().parent
PUBLIC_DIR = ROOT / "public"
CACHE_MAX_ITEMS = 64
CACHE_TTL_SECONDS = 3600


class _MemoryCache:
    """Bounded in-memory LRU cache for recently fetched `.rec` bytes."""

    def __init__(self, max_items: int = CACHE_MAX_ITEMS, ttl: int = CACHE_TTL_SECONDS) -> None:
        self._max_items = max_items
        self._ttl = ttl
        self._data: OrderedDict[str, tuple[float, bytes]] = OrderedDict()
        self._lock = threading.Lock()

    def get(self, key: str) -> bytes | None:
        now = time.monotonic()
        with self._lock:
            item = self._data.get(key)
            if item is None:
                return None
            ts, raw = item
            if now - ts > self._ttl:
                self._data.pop(key, None)
                return None
            self._data.move_to_end(key)
            return raw

    def put(self, key: str, raw: bytes) -> None:
        now = time.monotonic()
        with self._lock:
            self._data[key] = (now, raw)
            self._data.move_to_end(key)
            while len(self._data) > self._max_items:
                self._data.popitem(last=False)


_REC_CACHE = _MemoryCache()


def _get_rec_bytes(paipu_input: str) -> tuple[str, int | None, bytes]:
    ref = parse_paipu_input(paipu_input)
    cached = _REC_CACHE.get(ref.paipu_id)
    if cached is not None:
        return ref.paipu_id, ref.look_seat, cached
    _, raw, _ = fetch_replay_bytes(ref)
    _REC_CACHE.put(ref.paipu_id, raw)
    return ref.paipu_id, ref.look_seat, raw


STATIC_CSP = (
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; "
    "connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'"
)
API_CSP = "default-src 'none'; frame-ancestors 'none'"
PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()"
NO_CACHE_STATIC_PATHS = {"/", "/index.html", "/app.js", "/decoder.js", "/styles.css"}


class HoloPaipuHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC_DIR), **kwargs)

    def end_headers(self) -> None:
        path = urlsplit(getattr(self, "path", "/")).path
        is_api = path.startswith("/api/")
        self.send_header("Content-Security-Policy", API_CSP if is_api else STATIC_CSP)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", PERMISSIONS_POLICY)
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        if path in NO_CACHE_STATIC_PATHS:
            self.send_header("Cache-Control", "private, no-cache, must-revalidate")
        super().end_headers()

    def _send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        parsed = urlsplit(self.path)
        if parsed.path == "/api/health":
            self._send_json(200, {"ok": True, "service": "holo-paipu"})
            return

        if parsed.path == "/api/rec":
            qs = parse_qs(parsed.query)
            raw_id = (qs.get("id") or [""])[0]
            try:
                _pid, _seat, raw = _get_rec_bytes(raw_id)
            except InvalidPaipuIdError as exc:
                self._send_json(400, {"code": "INVALID_UUID", "error": str(exc)})
                return
            except FetchError as exc:
                status = exc.status_code or 502
                code = (
                    "REPLAY_NOT_FOUND"
                    if status == 404
                    else "PAYLOAD_TOO_LARGE"
                    if status == 413
                    else "UPSTREAM_ERROR"
                    if exc.status_code
                    else "UPSTREAM_UNREACHABLE"
                )
                payload = {"code": code, "error": str(exc)}
                if exc.status_code:
                    payload["upstreamStatus"] = exc.status_code
                self._send_json(status, payload)
                return
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "public, max-age=86400")
            self.end_headers()
            self.wfile.write(raw)
            return

        if parsed.path == "/api/convert":
            qs = parse_qs(parsed.query)
            raw_id = (qs.get("id") or [""])[0]
            try:
                pid, seat, raw = _get_rec_bytes(raw_id)
                record = decode_replay_bytes(raw)
                tenhou = convert_replay_to_tenhou(record, paipu_id=pid)
                rounds = build_naga_rounds(tenhou)
            except InvalidPaipuIdError as exc:
                self._send_json(400, {"error": str(exc)})
                return
            except FetchError as exc:
                self._send_json(exc.status_code or 502, {"error": str(exc)})
                return
            except (DecodeError, ConversionError) as exc:
                self._send_json(422, {"error": str(exc)})
                return
            self._send_json(
                200,
                {
                    "paipu_id": pid,
                    "look_seat": seat,
                    "tenhou": tenhou,
                    "rounds": [r.to_dict() for r in rounds],
                },
            )
            return

        if parsed.path in (
            "/",
            "/index.html",
            "/styles.css",
            "/app.js",
            "/decoder.js",
            "/favicon.svg",
            "/robots.txt",
            "/.well-known/security.txt",
        ):
            super().do_GET()
            return

        self._send_json(404, {"error": "Not Found"})


def run_server(host: str | None = None, port: int | None = None) -> None:
    bind_host = host or os.getenv("HOST", "0.0.0.0")
    bind_port = int(port or os.getenv("PORT", "8000"))
    server = ThreadingHTTPServer((bind_host, bind_port), HoloPaipuHandler)
    print(f"holo-paipu listening on http://{bind_host}:{bind_port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    run_server()
