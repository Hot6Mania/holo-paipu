"""HoloMahjong (ホロライブ麻雀 -ホロじゃん-) replay fetcher and Tenhou/6 / NAGA / Mortal converter."""

from .fetcher import DEFAULT_REPLAY_BASE_URL, FetchError, decode_replay_bytes, fetch_replay, fetch_replay_bytes
from .id_parser import InvalidPaipuIdError, PaipuReference, parse_paipu_input
from .mortal import (
    GOKUJAN_REVIEW_URL,
    MIAI_REVIEW_URL,
    MORTAL_REVIEW_URL,
    TENHOU6_EDITOR_PREFIX,
    build_mortal_tenhou_doc,
    build_mortal_tenhou_url,
    convert_east_to_south_for_mortal,
    convert_tenhou_to_epsilon_mjai,
    convert_tenhou_to_mjai,
    format_epsilon_mjai_jsonl,
    format_mjai_jsonl,
    format_mortal_tenhou_json,
    is_four_player_east_game,
    tenhou_tile_to_mjai,
)
from .msgpack_lz4 import DecodeError, loads_msgpack_lz4
from .naga import NagaRound, build_naga_rounds, build_naga_url, format_naga_urls
from .tenhou import ConversionError, convert_replay_to_tenhou, extract_replay_round_meta

__all__ = [
    "ConversionError",
    "DEFAULT_REPLAY_BASE_URL",
    "DecodeError",
    "FetchError",
    "GOKUJAN_REVIEW_URL",
    "InvalidPaipuIdError",
    "MIAI_REVIEW_URL",
    "MORTAL_REVIEW_URL",
    "NagaRound",
    "PaipuReference",
    "TENHOU6_EDITOR_PREFIX",
    "build_mortal_tenhou_doc",
    "build_mortal_tenhou_url",
    "build_naga_rounds",
    "build_naga_url",
    "convert_east_to_south_for_mortal",
    "convert_replay_to_tenhou",
    "convert_tenhou_to_epsilon_mjai",
    "convert_tenhou_to_mjai",
    "decode_replay_bytes",
    "extract_replay_round_meta",
    "fetch_replay",
    "fetch_replay_bytes",
    "format_epsilon_mjai_jsonl",
    "format_mjai_jsonl",
    "format_mortal_tenhou_json",
    "format_naga_urls",
    "is_four_player_east_game",
    "loads_msgpack_lz4",
    "parse_paipu_input",
    "tenhou_tile_to_mjai",
]
