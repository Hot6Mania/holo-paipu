"""Fetch and decode HoloMahjong `.rec` replay files from the official public CDN."""

from __future__ import annotations

import json
import os
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from .id_parser import PaipuReference, parse_paipu_input
from .msgpack_lz4 import DecodeError, loads_msgpack_lz4

DEFAULT_REPLAY_BASE_URL = "https://jp-prd-replay.holo-jong.com"
DEFAULT_METADATA_ENTRY_URL = "https://jp-prd-asset-cdn-holo-jong.akamaized.net/metadata/entry.json"
MAX_DOWNLOAD_BYTES = 16 * 1024 * 1024  # 16 MiB
DEFAULT_TIMEOUT_SECONDS = 20.0
USER_AGENT = "holo-paipu/0.1"


class FetchError(RuntimeError):
    """Raised when downloading a replay file fails."""

    def __init__(self, message: str, *, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


def _validate_base_url(base_url: str) -> str:
    cleaned = base_url.strip().rstrip("/")
    parsed = urlsplit(cleaned)
    if parsed.scheme != "https" or not parsed.hostname:
        raise FetchError("리플레이 베이스 URL은 유효한 HTTPS 주소여야 합니다.")
    return cleaned


def resolve_replay_base_url(
    *,
    entry_url: str = DEFAULT_METADATA_ENTRY_URL,
    timeout: float = 10.0,
) -> str:
    """Optionally resolve `replay_download_uri` from official `entry.json`."""
    env_override = os.getenv("HOLO_REPLAY_BASE_URL", "").strip()
    if env_override:
        return _validate_base_url(env_override)
    try:
        req = Request(entry_url, headers={"User-Agent": USER_AGENT})
        with urlopen(req, timeout=timeout) as resp:
            payload = json.loads(resp.read(65536).decode("utf-8"))
        uri = (payload.get("extra_values") or {}).get("replay_download_uri")
        if isinstance(uri, str) and uri.strip():
            return _validate_base_url(uri)
    except Exception:
        pass
    return DEFAULT_REPLAY_BASE_URL


def build_replay_url(paipu_id: str, *, base_url: str = DEFAULT_REPLAY_BASE_URL) -> str:
    ref = parse_paipu_input(paipu_id)
    base = _validate_base_url(base_url)
    return f"{base}/replay/{ref.paipu_id}.rec"


def fetch_replay_bytes(
    paipu_input: str | PaipuReference,
    *,
    base_url: str | None = None,
    timeout: float = DEFAULT_TIMEOUT_SECONDS,
) -> tuple[PaipuReference, bytes, str]:
    """Download the raw `.rec` bytes for a HoloMahjong Paipu ID."""
    ref = paipu_input if isinstance(paipu_input, PaipuReference) else parse_paipu_input(paipu_input)
    resolved_base = _validate_base_url(
        base_url or os.getenv("HOLO_REPLAY_BASE_URL", DEFAULT_REPLAY_BASE_URL)
    )
    url = f"{resolved_base}/replay/{ref.paipu_id}.rec"
    req = Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urlopen(req, timeout=timeout) as resp:
            chunks: list[bytes] = []
            total = 0
            while True:
                part = resp.read(65536)
                if not part:
                    break
                total += len(part)
                if total > MAX_DOWNLOAD_BYTES:
                    raise FetchError("패보 파일 크기가 허용 한도(16 MiB)를 초과했습니다.")
                chunks.append(part)
            data = b"".join(chunks)
            if not data:
                raise FetchError("서버에서 빈 패보 파일이 반환되었습니다.")
            return ref, data, url
    except HTTPError as exc:
        if exc.code == 404:
            raise FetchError(
                f"패보({ref.paipu_id})를 찾을 수 없습니다. ID가 올바른지 또는 만료되지 않았는지 확인해 주세요.",
                status_code=404,
            ) from exc
        raise FetchError(
            f"패보 서버가 오류 응답을 반환했습니다 (HTTP {exc.code}).",
            status_code=exc.code,
        ) from exc
    except URLError as exc:
        raise FetchError(f"패보 서버에 연결하지 못했습니다: {exc.reason}") from exc
    except TimeoutError as exc:
        raise FetchError("패보 다운로드 시간이 초과되었습니다.") from exc


def decode_replay_bytes(raw: bytes) -> list[Any]:
    """Decode raw `.rec` bytes into the top-level `ReplayRecordObject` list."""
    obj = loads_msgpack_lz4(raw)
    if not isinstance(obj, list) or len(obj) < 6:
        raise DecodeError("유효한 HoloMahjong ReplayRecordObject 구조가 아닙니다.")
    return obj


def fetch_replay(
    paipu_input: str | PaipuReference,
    *,
    base_url: str | None = None,
    timeout: float = DEFAULT_TIMEOUT_SECONDS,
) -> tuple[PaipuReference, list[Any], str]:
    """Fetch and decode a HoloMahjong replay into its raw ReplayRecordObject."""
    ref, raw, url = fetch_replay_bytes(paipu_input, base_url=base_url, timeout=timeout)
    record = decode_replay_bytes(raw)
    return ref, record, url
