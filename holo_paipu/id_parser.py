"""Parse HoloMahjong replay identifiers, URLs, and copied share text."""

from __future__ import annotations

from dataclasses import dataclass
import re

_UUID_PATTERN = re.compile(
    r"(?P<id>[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})"
    r"(?:@(?P<seat>[0-3]))?"
)
_STRICT_ID_PATTERN = re.compile(
    r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
)


class InvalidPaipuIdError(ValueError):
    """Raised when input text does not contain a valid HoloMahjong replay ID."""


@dataclass(frozen=True)
class PaipuReference:
    paipu_id: str
    look_seat: int | None = None
    raw_input: str = ""

    @property
    def canonical_id(self) -> str:
        if self.look_seat is not None:
            return f"{self.paipu_id}@{self.look_seat}"
        return self.paipu_id


def parse_paipu_input(text: str) -> PaipuReference:
    """Extract a HoloMahjong UUID and optional `@seat` (0-3) from user input.

    Accepts:
      - `3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1`
      - `3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e`
      - `https://jp-prd-replay.holo-jong.com/replay/3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e.rec`
      - Copied share text containing a replay ID
    """
    if not isinstance(text, str):
        raise InvalidPaipuIdError("패보 ID는 문자열이어야 합니다.")
    cleaned = text.strip()
    if not cleaned or len(cleaned) > 4096:
        raise InvalidPaipuIdError("유효한 홀로마작 패보 ID를 입력해 주세요.")

    match = _UUID_PATTERN.search(cleaned)
    if not match:
        raise InvalidPaipuIdError(
            "홀로마작 패보 ID(UUID 형식, 예: 3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1)를 찾지 못했습니다."
        )

    paipu_id = match.group("id").lower()
    if not _STRICT_ID_PATTERN.fullmatch(paipu_id):
        raise InvalidPaipuIdError("패보 UUID 형식이 올바르지 않습니다.")

    seat_raw = match.group("seat")
    # Also detect invalid @seat like @4 or @9 immediately following the UUID.
    after_end = match.end()
    if seat_raw is None and after_end < len(cleaned) and cleaned[after_end] == "@":
        raise InvalidPaipuIdError("시점 좌석 번호(@seat)는 0~3 사이여야 합니다.")

    look_seat = int(seat_raw) if seat_raw is not None else None
    return PaipuReference(paipu_id=paipu_id, look_seat=look_seat, raw_input=cleaned)
