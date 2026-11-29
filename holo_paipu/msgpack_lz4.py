"""Pure-Python MessagePack + MessagePack-CSharp LZ4Block / LZ4BlockArray decoder.

HoloMahjong `.rec` replay files are serialized with MessagePack-CSharp using
LZ4Block compression (MessagePack ext type 99) or LZ4BlockArray (ext type 98).
"""

from __future__ import annotations

from dataclasses import dataclass
import struct
from typing import Any

MAX_DECOMPRESSED_BYTES = 32 * 1024 * 1024  # 32 MiB safety ceiling
MAX_COLLECTION_ITEMS = 2_000_000
MAX_DEPTH = 64

EXT_LZ4_BLOCK = 99
EXT_LZ4_BLOCK_ARRAY = 98
EXT_TIMESTAMP = -1


class DecodeError(ValueError):
    """Raised when `.rec` MessagePack or LZ4 data is malformed."""


@dataclass(frozen=True)
class MsgPackExt:
    code: int
    data: bytes


def lz4_decompress_block(
    src: bytes | memoryview,
    uncompressed_size: int,
    *,
    max_size: int = MAX_DECOMPRESSED_BYTES,
) -> bytes:
    """Decompress a raw LZ4 block into an exact-length byte buffer."""
    if uncompressed_size < 0 or uncompressed_size > max_size:
        raise DecodeError(f"LZ4 압축 해제 크기가 허용 범위를 초과했습니다: {uncompressed_size}")

    out = bytearray()
    i = 0
    n = len(src)

    while i < n:
        token = src[i]
        i += 1

        lit_len = token >> 4
        if lit_len == 15:
            while True:
                if i >= n:
                    raise DecodeError("LZ4 리터럴 길이가 손상되었습니다.")
                extra = src[i]
                i += 1
                lit_len += extra
                if extra != 255:
                    break

        if i + lit_len > n or len(out) + lit_len > max_size:
            raise DecodeError("LZ4 리터럴 데이터가 경계를 벗어났습니다.")
        out.extend(src[i : i + lit_len])
        i += lit_len

        if i >= n:
            break

        if i + 2 > n:
            raise DecodeError("LZ4 매치 오프셋이 손상되었습니다.")
        offset = src[i] | (src[i + 1] << 8)
        i += 2
        if offset <= 0 or offset > len(out):
            raise DecodeError(f"유효하지 않은 LZ4 오프셋입니다: {offset}")

        match_len = (token & 0x0F) + 4
        if (token & 0x0F) == 15:
            while True:
                if i >= n:
                    raise DecodeError("LZ4 매치 길이가 손상되었습니다.")
                extra = src[i]
                i += 1
                match_len += extra
                if extra != 255:
                    break

        if len(out) + match_len > max_size:
            raise DecodeError("LZ4 매치 데이터가 최대 크기를 초과했습니다.")

        start = len(out) - offset
        if offset >= match_len:
            out.extend(out[start : start + match_len])
        else:
            for k in range(match_len):
                out.append(out[start + k])

    if len(out) != uncompressed_size:
        raise DecodeError(
            f"LZ4 압축 해제 크기 불일치: 기대 {uncompressed_size}B, 실제 {len(out)}B"
        )
    return bytes(out)


class _MsgPackReader:
    def __init__(self, buf: bytes, *, max_decompressed: int = MAX_DECOMPRESSED_BYTES) -> None:
        self.buf = buf
        self.pos = 0
        self.end = len(buf)
        self.max_decompressed = max_decompressed

    def read(self, depth: int = 0) -> Any:
        if depth > MAX_DEPTH:
            raise DecodeError("MessagePack 중첩 깊이가 너무 깊습니다.")
        if self.pos >= self.end:
            raise DecodeError("MessagePack 데이터가 예기치 않게 끝났습니다.")

        b = self.buf[self.pos]
        self.pos += 1

        if b <= 0x7F:
            return b
        if b >= 0xE0:
            return b - 256
        if 0x80 <= b <= 0x8F:
            return self._read_map(b & 0x0F, depth)
        if 0x90 <= b <= 0x9F:
            return self._read_array(b & 0x0F, depth)
        if 0xA0 <= b <= 0xBF:
            return self._read_str(b & 0x1F)
        if b == 0xC0:
            return None
        if b == 0xC2:
            return False
        if b == 0xC3:
            return True
        if b == 0xC4:
            return self._read_bin(self._unpack(">B", 1))
        if b == 0xC5:
            return self._read_bin(self._unpack(">H", 2))
        if b == 0xC6:
            return self._read_bin(self._unpack(">I", 4))
        if b == 0xC7:
            return self._read_ext(self._unpack(">B", 1), depth)
        if b == 0xC8:
            return self._read_ext(self._unpack(">H", 2), depth)
        if b == 0xC9:
            return self._read_ext(self._unpack(">I", 4), depth)
        if b == 0xCA:
            return self._unpack(">f", 4)
        if b == 0xCB:
            return self._unpack(">d", 8)
        if b == 0xCC:
            return self._unpack(">B", 1)
        if b == 0xCD:
            return self._unpack(">H", 2)
        if b == 0xCE:
            return self._unpack(">I", 4)
        if b == 0xCF:
            return self._unpack(">Q", 8)
        if b == 0xD0:
            return self._unpack(">b", 1)
        if b == 0xD1:
            return self._unpack(">h", 2)
        if b == 0xD2:
            return self._unpack(">i", 4)
        if b == 0xD3:
            return self._unpack(">q", 8)
        if b in (0xD4, 0xD5, 0xD6, 0xD7, 0xD8):
            return self._read_ext(1 << (b - 0xD4), depth)
        if b == 0xD9:
            return self._read_str(self._unpack(">B", 1))
        if b == 0xDA:
            return self._read_str(self._unpack(">H", 2))
        if b == 0xDB:
            return self._read_str(self._unpack(">I", 4))
        if b == 0xDC:
            return self._read_array(self._unpack(">H", 2), depth)
        if b == 0xDD:
            return self._read_array(self._unpack(">I", 4), depth)
        if b == 0xDE:
            return self._read_map(self._unpack(">H", 2), depth)
        if b == 0xDF:
            return self._read_map(self._unpack(">I", 4), depth)

        raise DecodeError(f"지원하지 않는 MessagePack 태그입니다: 0x{b:02x}")

    def _unpack(self, fmt: str, size: int) -> Any:
        if self.pos + size > self.end:
            raise DecodeError("MessagePack 숫자 데이터가 잘렸습니다.")
        val = struct.unpack_from(fmt, self.buf, self.pos)[0]
        self.pos += size
        return val

    def _read_str(self, length: int) -> str:
        if self.pos + length > self.end:
            raise DecodeError("MessagePack 문자열 데이터가 잘렸습니다.")
        raw = self.buf[self.pos : self.pos + length]
        self.pos += length
        return raw.decode("utf-8", errors="replace")

    def _read_bin(self, length: int) -> bytes:
        if self.pos + length > self.end:
            raise DecodeError("MessagePack 바이너리 데이터가 잘렸습니다.")
        raw = self.buf[self.pos : self.pos + length]
        self.pos += length
        return raw

    def _read_array(self, count: int, depth: int) -> list[Any]:
        if count > MAX_COLLECTION_ITEMS:
            raise DecodeError(f"MessagePack 배열 크기가 너무 큽니다: {count}")
        return [self.read(depth + 1) for _ in range(count)]

    def _read_map(self, count: int, depth: int) -> dict[Any, Any]:
        if count > MAX_COLLECTION_ITEMS:
            raise DecodeError(f"MessagePack 맵 크기가 너무 큽니다: {count}")
        result: dict[Any, Any] = {}
        for _ in range(count):
            key = self.read(depth + 1)
            val = self.read(depth + 1)
            result[key] = val
        return result

    def _read_ext(self, length: int, depth: int) -> Any:
        code = self._unpack(">b", 1)
        if self.pos + length > self.end:
            raise DecodeError("MessagePack ext 데이터가 잘렸습니다.")
        payload = self.buf[self.pos : self.pos + length]
        self.pos += length

        if code == EXT_LZ4_BLOCK:
            inner = _MsgPackReader(payload, max_decompressed=self.max_decompressed)
            uncompressed_size = inner.read(depth + 1)
            if not isinstance(uncompressed_size, int):
                raise DecodeError("LZ4Block 원본 크기 헤더가 정수가 아닙니다.")
            raw = lz4_decompress_block(
                payload[inner.pos :],
                uncompressed_size,
                max_size=self.max_decompressed,
            )
            return _MsgPackReader(raw, max_decompressed=self.max_decompressed).read(depth + 1)

        if code == EXT_LZ4_BLOCK_ARRAY:
            inner = _MsgPackReader(payload, max_decompressed=self.max_decompressed)
            lengths = inner.read(depth + 1)
            if not isinstance(lengths, list) or not all(isinstance(x, int) for x in lengths):
                raise DecodeError("LZ4BlockArray 길이 배열이 올바르지 않습니다.")
            total = sum(lengths)
            if total > self.max_decompressed:
                raise DecodeError(f"LZ4BlockArray 총 크기가 허용 범위를 초과했습니다: {total}")
            out = bytearray()
            for block_len in lengths:
                block = inner.read(depth + 1)
                if not isinstance(block, (bytes, bytearray)):
                    raise DecodeError("LZ4BlockArray 블록이 바이너리가 아닙니다.")
                out.extend(
                    lz4_decompress_block(block, block_len, max_size=self.max_decompressed)
                )
            return _MsgPackReader(bytes(out), max_decompressed=self.max_decompressed).read(
                depth + 1
            )

        if code == EXT_TIMESTAMP:
            if length == 4:
                return struct.unpack(">I", payload)[0]
            if length == 8:
                val = struct.unpack(">Q", payload)[0]
                return (val & 0x3FFFFFFFF) + (val >> 34) * 1e-9
            if length == 12:
                nsec, sec = struct.unpack(">Iq", payload)
                return sec + nsec * 1e-9

        return MsgPackExt(code=code, data=payload)


def loads_msgpack_lz4(data: bytes) -> Any:
    """Decode a MessagePack payload, transparently expanding MessagePack-CSharp LZ4 blocks."""
    if not data:
        raise DecodeError("패보 데이터가 비어 있습니다.")
    reader = _MsgPackReader(data)
    return reader.read()
