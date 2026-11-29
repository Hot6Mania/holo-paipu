"""HoloMahjong (ホロライブ麻雀 -ホロじゃん-) replay fetcher and Tenhou/6 / NAGA converter."""

from .fetcher import DEFAULT_REPLAY_BASE_URL, FetchError, decode_replay_bytes, fetch_replay, fetch_replay_bytes
from .id_parser import InvalidPaipuIdError, PaipuReference, parse_paipu_input
from .msgpack_lz4 import DecodeError, loads_msgpack_lz4
from .naga import NagaRound, build_naga_rounds, build_naga_url, format_naga_urls
from .tenhou import ConversionError, convert_replay_to_tenhou

__all__ = [
    "ConversionError",
    "DEFAULT_REPLAY_BASE_URL",
    "DecodeError",
    "FetchError",
    "InvalidPaipuIdError",
    "NagaRound",
    "PaipuReference",
    "build_naga_rounds",
    "build_naga_url",
    "convert_replay_to_tenhou",
    "decode_replay_bytes",
    "fetch_replay",
    "fetch_replay_bytes",
    "format_naga_urls",
    "loads_msgpack_lz4",
    "parse_paipu_input",
]
