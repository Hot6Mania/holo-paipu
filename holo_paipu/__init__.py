"""HoloMahjong (ホロライブ麻雀 -ホロじゃん-) replay fetcher and Tenhou/6 / NAGA / Mortal converter."""

from .fetcher import DEFAULT_REPLAY_BASE_URL, FetchError, decode_replay_bytes, fetch_replay, fetch_replay_bytes
from .id_parser import InvalidPaipuIdError, PaipuReference, parse_paipu_input
from .mortal import (
    MORTAL_REVIEW_URL,
    build_mortal_tenhou_doc,
    convert_tenhou_to_mjai,
    format_mjai_jsonl,
    format_mortal_tenhou_json,
    tenhou_tile_to_mjai,
)
from .msgpack_lz4 import DecodeError, loads_msgpack_lz4
from .naga import NagaRound, build_naga_rounds, build_naga_url, format_naga_urls
from .tenhou import ConversionError, convert_replay_to_tenhou

__all__ = [
    "ConversionError",
    "DEFAULT_REPLAY_BASE_URL",
    "DecodeError",
    "FetchError",
    "InvalidPaipuIdError",
    "MORTAL_REVIEW_URL",
    "NagaRound",
    "PaipuReference",
    "build_mortal_tenhou_doc",
    "build_naga_rounds",
    "build_naga_url",
    "convert_replay_to_tenhou",
    "convert_tenhou_to_mjai",
    "decode_replay_bytes",
    "fetch_replay",
    "fetch_replay_bytes",
    "format_mjai_jsonl",
    "format_mortal_tenhou_json",
    "format_naga_urls",
    "loads_msgpack_lz4",
    "parse_paipu_input",
    "tenhou_tile_to_mjai",
]
