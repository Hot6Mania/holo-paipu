"""Comprehensive unit & integration tests for holo_paipu."""

from __future__ import annotations

import json
import os
from pathlib import Path
import struct
import threading
import unittest
from unittest.mock import patch
from urllib.request import ProxyHandler, build_opener

from holo_paipu import (
    ConversionError,
    DecodeError,
    InvalidPaipuIdError,
    build_mortal_tenhou_doc,
    build_mortal_tenhou_url,
    build_naga_rounds,
    convert_east_to_south_for_mortal,
    convert_replay_to_tenhou,
    convert_tenhou_to_epsilon_mjai,
    convert_tenhou_to_mjai,
    decode_replay_bytes,
    extract_replay_round_meta,
    format_epsilon_mjai_jsonl,
    format_mjai_jsonl,
    format_mortal_tenhou_json,
    format_naga_urls,
    is_four_player_east_game,
    loads_msgpack_lz4,
    parse_paipu_input,
    tenhou_tile_to_mjai,
)
from holo_paipu.tenhou import encode_fulou_to_tenhou, encode_gang_to_tenhou, parse_shoupai, tile_str_to_tenhou
import server as web_server


def _make_minimal_record(
    *,
    player_count: int = 4,
    qijia: int = 0,
    round_events: list[list] | None = None,
) -> list:
    players = [
        [0, [seat, f"UID{seat}", [f"UID{seat}", f"Player{seat}"], False, False]]
        for seat in range(player_count)
    ]
    rule = [None] * 54
    rule[1] = player_count
    rule[14] = 2  # Hanchan
    rule[35] = [1, 1, 1]
    rule[51] = True

    events: list[list] = []
    if qijia:
        events.append([0, {"qijia": qijia, "playercount": player_count}])
    if round_events is not None:
        events.extend(round_events)
    else:
        events.extend(
            [
                [1, {"zhuangfeng": 0, "jushu": 0, "changbang": 0}],
                [
                    2,
                    {
                        "zhuangfeng": 0,
                        "jushu": 0,
                        "changbang": 0,
                        "lizhibang": [0, 0, 0, 0, 0],
                        "defen": ["25000", "25000", "25000", "25000"],
                        "baopai": "m1",
                        "shoupai": [
                            "m123p456s789z1122",
                            "m112233p445566s7",
                            "m456p789s123z3344",
                            "m789p123s456z5566",
                        ],
                    },
                ],
                [3, {"l": 0, "p": "z1"}],
                [6, {"l": 0, "p": "z2*", "lizhiflag": 1}],
                [20, {"l": 0, "lizhiType": 1, "lizhibang": [0, 0, 1, 0, 0], "defen": ["24000", "25000", "25000", "25000"]}],
                [3, {"l": 1, "p": "z2"}],
                [6, {"l": 1, "p": "z2_", "lizhiflag": 0}],
                [
                    9,
                    {
                        "hules": [
                            {
                                "l": 0,
                                "fangzhongjia": 1,
                                "fu": 40,
                                "fanshu": 2,
                                "manguantype": 0,
                                "damanguan": None,
                                "defen": "3900",
                                "baopai": ["m1"],
                                "fubaopai": ["p9"],
                                "hupai": [
                                    {"name": "立直", "fanshu": "1", "baojia": None},
                                    {"name": "三元牌 中", "fanshu": "1", "baojia": None},
                                ],
                                "fenpei": ["4900", "-3900", "0", "0"],
                            }
                        ]
                    },
                ],
            ]
        )

    return [
        ["1.0"],
        ["11111111-2222-3333-4444-555555555555", "2026-11-29T12:00:00Z", "2026-11-29T12:00:05Z"],
        [players],
        [13, rule],
        [["28900", "21100", "25000", "25000"], ["13.9", "-3.9", "-5.0", "-5.0"], [1, 4, 2, 3]],
        {"recordbeginindex": 0, "messagelogs": events},
    ]


class TestIdParser(unittest.TestCase):
    def test_valid_formats(self) -> None:
        uid = "3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e"
        ref1 = parse_paipu_input(f"{uid}@1")
        self.assertEqual(ref1.paipu_id, uid)
        self.assertEqual(ref1.look_seat, 1)
        self.assertEqual(ref1.canonical_id, f"{uid}@1")

        ref2 = parse_paipu_input(uid.upper())
        self.assertEqual(ref2.paipu_id, uid)
        self.assertIsNone(ref2.look_seat)

        ref3 = parse_paipu_input(f"ホロじゃん牌譜: https://jp-prd-replay.holo-jong.com/replay/{uid}.rec")
        self.assertEqual(ref3.paipu_id, uid)

    def test_invalid_formats(self) -> None:
        for bad in ("", "not-a-uuid", "3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@4", "3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@9"):
            with self.assertRaises(InvalidPaipuIdError):
                parse_paipu_input(bad)


class TestTilesAndMelds(unittest.TestCase):
    def test_tile_conversion(self) -> None:
        self.assertEqual(tile_str_to_tenhou("m1"), 11)
        self.assertEqual(tile_str_to_tenhou("m0"), 51)
        self.assertEqual(tile_str_to_tenhou("p0_"), 52)
        self.assertEqual(tile_str_to_tenhou("s0*"), 53)
        self.assertEqual(tile_str_to_tenhou("z7"), 47)

    def test_parse_shoupai_both_styles(self) -> None:
        self.assertEqual(parse_shoupai("z7s5p3"), [47, 35, 23])
        self.assertEqual(parse_shoupai("m120z7"), [11, 12, 51, 47])

    def test_fulou_encodings(self) -> None:
        # Chi
        self.assertEqual(encode_fulou_to_tenhou("m3-45"), ("c131415", False))
        self.assertEqual(encode_fulou_to_tenhou("s12-3"), ("c323133", False))
        self.assertEqual(encode_fulou_to_tenhou("m789-"), ("c191718", False))
        self.assertEqual(encode_fulou_to_tenhou("p40-6"), ("c522426", False))
        # Pon
        self.assertEqual(encode_fulou_to_tenhou("m222-"), ("p121212", False))
        self.assertEqual(encode_fulou_to_tenhou("z222="), ("42p4242", False))
        self.assertEqual(encode_fulou_to_tenhou("m333+"), ("1313p13", False))
        self.assertEqual(encode_fulou_to_tenhou("p550-"), ("p522525", False))
        # Daiminkan
        self.assertEqual(encode_fulou_to_tenhou("m2222-"), ("m12121212", True))
        self.assertEqual(encode_fulou_to_tenhou("p5550="), ("25m522525", True))
        self.assertEqual(encode_fulou_to_tenhou("z1111+"), ("414141m41", True))

    def test_gang_encodings(self) -> None:
        # Ankan
        self.assertEqual(encode_gang_to_tenhou("z1111"), "414141a41")
        self.assertEqual(encode_gang_to_tenhou("m5550"), "151515a51")
        # Kakan
        self.assertEqual(encode_gang_to_tenhou("m222-2"), "k12121212")
        self.assertEqual(encode_gang_to_tenhou("z222=2"), "42k424242")
        self.assertEqual(encode_gang_to_tenhou("m555+0"), "1515k5115")


class TestMsgPackLz4(unittest.TestCase):
    def test_lz4_block_roundtrip(self) -> None:
        # Simple literal-only LZ4 block wrapping msgpack fixarray [1, "ok"]
        inner = b"\x92\x01\xa2ok"
        token = bytes([len(inner) << 4])
        lz4_payload = bytes([len(inner)]) + token + inner
        ext = b"\xc7" + bytes([len(lz4_payload), 99]) + lz4_payload
        self.assertEqual(loads_msgpack_lz4(ext), [1, "ok"])

    def test_empty_raises(self) -> None:
        with self.assertRaises(DecodeError):
            loads_msgpack_lz4(b"")


class TestConverterAndNaga(unittest.TestCase):
    def test_synthetic_round_conversion(self) -> None:
        rec = _make_minimal_record()
        tenhou = convert_replay_to_tenhou(rec)
        self.assertEqual(tenhou["ver"], 2.3)
        self.assertEqual(tenhou["ratingc"], "PF4")
        self.assertEqual(tenhou["name"], ["Player0", "Player1", "Player2", "Player3"])
        self.assertEqual(len(tenhou["log"]), 1)

        r0 = tenhou["log"][0]
        self.assertEqual(r0[0], [0, 0, 0])
        self.assertEqual(r0[1], [25000, 25000, 25000, 25000])
        self.assertEqual(r0[2], [11])
        self.assertEqual(r0[3], [29])
        self.assertEqual(r0[6], ["r42"])
        self.assertEqual(r0[9], [60])
        self.assertEqual(r0[16][0], "和了")
        self.assertEqual(r0[16][1], [4900, -3900, 0, 0])
        self.assertEqual(r0[16][2][:4], [0, 1, 0, "40符2飜3900点"])
        self.assertIn("役牌 中(1飜)", r0[16][2])

        rounds = build_naga_rounds(tenhou)
        self.assertEqual(len(rounds), 1)
        self.assertTrue(rounds[0].url.startswith("https://tenhou.net/5/#json="))
        self.assertIn("A%E3%81%95%E3%82%93", rounds[0].anonymous_url)
        self.assertEqual(format_naga_urls(rounds, anonymous=True), rounds[0].anonymous_url)

    def test_double_wind_yaku_split_to_tenhou_format(self) -> None:
        cases = [
            (0, 0, "ダブ東", "東"),
            (1, 1, "ダブ南", "南"),
            (2, 2, "ダブ西", "西"),
            (3, 3, "ダブ北", "北"),
            (1, 1, "ダブル南", "南"),
        ]
        for zhuangfeng, winner_mf, raw_name, wind in cases:
            events = [
                [
                    2,
                    {
                        "zhuangfeng": zhuangfeng,
                        "jushu": 0,
                        "changbang": 0,
                        "lizhibang": [0, 0, 0, 0, 0],
                        "defen": ["25000", "25000", "25000", "25000"],
                        "baopai": "m1",
                        "shoupai": [
                            "m123p456s789z1122",
                            "m112233p445566s7",
                            "m456p789s123z3344",
                            "m789p123s456z5566",
                        ],
                    },
                ],
                [
                    9,
                    {
                        "hules": [
                            {
                                "l": winner_mf,
                                "fangzhongjia": (winner_mf + 1) % 4,
                                "fu": 30,
                                "fanshu": 4,
                                "manguantype": 0,
                                "damanguan": None,
                                "defen": "7700",
                                "baopai": ["m1"],
                                "fubaopai": [],
                                "hupai": [
                                    {"name": raw_name, "fanshu": "2", "baojia": None},
                                    {"name": "ダブル立直", "fanshu": "2", "baojia": None},
                                ],
                                "fenpei": ["0", "0", "0", "0"],
                            }
                        ]
                    },
                ],
            ]
            tenhou = convert_replay_to_tenhou(_make_minimal_record(round_events=events))
            detail = tenhou["log"][0][16][2]
            self.assertEqual(
                detail[4:],
                [f"場風 {wind}(1飜)", f"自風 {wind}(1飜)", "両立直(2飜)"],
            )

        # Also verify build_naga_rounds rewrites legacy/raw double-wind yaku strings in Tenhou JSON.
        raw_tenhou = convert_replay_to_tenhou(_make_minimal_record())
        raw_tenhou["log"][0][0] = [4, 0, 0]  # South 1
        raw_tenhou["log"][0][16] = [
            "和了",
            [-2000, 2000, 0, 0],
            [1, 0, 1, "30符2飜2000点", "ダブ南(2飜)", "ドラ(1飜)"],
        ]
        naga_rounds = build_naga_rounds(raw_tenhou)
        naga_detail = naga_rounds[0].round_json["log"][0][16][2]
        self.assertEqual(naga_detail[4:], ["場風 南(1飜)", "自風 南(1飜)", "ドラ(1飜)"])
        # Input must not be mutated
        self.assertEqual(raw_tenhou["log"][0][16][2][4:], ["ダブ南(2飜)", "ドラ(1飜)"])

    def test_unsupported_player_count_rejected(self) -> None:
        rec = _make_minimal_record(player_count=2)
        with self.assertRaises(ConversionError):
            convert_replay_to_tenhou(rec)

    def test_sanma_conversion_kita_pon_kakan_and_mjai(self) -> None:
        # 3-player East-only game with qijia=1, kita (tag 19 + tag 5), pon across empty seat 3,
        # kakan (tag 8), and honba=1 (200 total -> 100 per loser).
        players = [
            [0, [seat, f"UID{seat}", [f"UID{seat}", f"Sanma{seat}"], False, False]]
            for seat in range(3)
        ]
        rule = [None] * 54
        rule[1] = 3
        rule[6] = 200
        rule[14] = 1  # Tonpu
        rule[35] = [0, 1, 1]
        rule[51] = True

        # With qijia=1: Tenhou seat 0 = orig 1 (Sanma1), seat 1 = orig 2 (Sanma2), seat 2 = orig 0 (Sanma0).
        # Round 1: zf=0, js=1, cb=1 -> dealer is Tenhou seat 1 (menfeng 0 -> seat 1, mf 1 -> seat 2, mf 2 -> seat 0)
        events = [
            [0, {"qijia": 1, "playercount": 3}],
            [
                2,
                {
                    "zhuangfeng": 0,
                    "jushu": 1,
                    "changbang": 1,
                    "lizhibang": [0, 0, 0, 0, 0],
                    "defen": ["35000", "35000", "35000"],
                    "baopai": "s7",
                    "shoupai": [
                        "m19p123456s123z77",
                        "m19p234567s234z45",
                        "m19p345678s345z67",
                    ],
                },
            ],
            # menfeng 0 (seat 1) draws z1 and discards z7
            [3, {"l": 0, "p": "z1"}],
            [6, {"l": 0, "p": "z7", "lizhiflag": 0}],
            # menfeng 1 (seat 2) draws z4, does kita (z4_), gets nukidora draw (tag 5) s9, discards s9_
            [3, {"l": 1, "p": "z4"}],
            [19, {"l": 1, "m": "z4_"}],
            [5, {"l": 1, "p": "s9"}],
            [6, {"l": 1, "p": "s9_", "lizhiflag": 0}],
            # menfeng 2 (seat 0) draws p9, discards z7 -> seat 1 (mf 0) calls Pon on seat 0's discard!
            # In Tenhou 4-seat layout: caller=seat 1, target=seat 0 -> (0-1)%4 = 3 -> kamicha '-' -> "p474747"
            [3, {"l": 2, "p": "p9"}],
            [6, {"l": 2, "p": "z7", "lizhiflag": 0}],
            [7, {"l": 0, "m": "z777="}],  # Even if source dir was '=', converter resolves to '-' for seat 1 <- seat 0
            [6, {"l": 0, "p": "z1_", "lizhiflag": 0}],
            # Next turn in 3P wraps from seat 1 -> seat 2 (mf 1) -> seat 0 (mf 2) -> seat 1 (mf 0)
            [3, {"l": 1, "p": "p1"}],
            [6, {"l": 1, "p": "p1_", "lizhiflag": 0}],
            [3, {"l": 2, "p": "p2"}],
            [6, {"l": 2, "p": "p2_", "lizhiflag": 0}],
            # seat 1 (mf 0) draws 4th z7, declares Kakan (must reuse resolved '-' dir -> "k47474747"), draws s1, wins tsumo!
            [3, {"l": 0, "p": "z7"}],
            [8, [123456, [], 0, "z777=7"]],
            [4, {"l": 0, "p": "s1"}],
            [
                9,
                {
                    "hules": [
                        {
                            "l": 0,
                            "fangzhongjia": None,
                            "fu": 40,
                            "fanshu": 5,
                            "manguantype": 1,
                            "damanguan": None,
                            "defen": "8000",
                            "baopai": ["s7"],
                            "fubaopai": [],
                            "hupai": [
                                {"name": "嶺上開花", "fanshu": "1", "baojia": None},
                                {"name": "三元牌 中", "fanshu": "1", "baojia": None},
                                {"name": "抜きドラ", "fanshu": "1", "baojia": None},
                            ],
                            "fenpei": ["8200", "-4100", "-4100"],
                        }
                    ]
                },
            ],
        ]
        rec = [
            ["1.0"],
            ["8502bdd6-ae1f-4009-8204-828c200f6064", "2026-12-04T01:15:44Z", "2026-12-04T01:15:47Z"],
            [players],
            [102, rule],
            [["30900", "43200", "30900"], ["-4.1", "8.2", "-4.1"], [2, 1, 3]],
            {"recordbeginindex": 0, "messagelogs": events},
        ]

        tenhou = convert_replay_to_tenhou(rec, paipu_id="8502bdd6-ae1f-4009-8204-828c200f6064")
        self.assertEqual(tenhou["ratingc"], "PF3")
        self.assertEqual(tenhou["title"][0], "ホロじゃん 三人東喰赤")
        self.assertEqual(tenhou["name"], ["Sanma1", "Sanma2", "Sanma0", ""])
        self.assertEqual(tenhou["rule"], {"disp": "三東喰赤", "aka51": 0, "aka52": 1, "aka53": 1})
        self.assertNotIn("aka", tenhou["rule"])

        r0 = tenhou["log"][0]
        self.assertEqual(r0[0], [1, 1, 0])
        self.assertEqual(r0[1], [35000, 35000, 35000, 0])
        # Seat 3 is empty dummy slot
        self.assertEqual(r0[13], [])
        self.assertEqual(r0[14], [])
        self.assertEqual(r0[15], [])
        # Seat 2 (mf 1) extracted Kita (f44) and drew replacement s9 (39)
        self.assertEqual(r0[11][:2], [44, 39])
        self.assertEqual(r0[12][:2], ["f44", 60])
        # Seat 1 (mf 0) Pon from seat 0 resolved to kamicha 'p474747' and Kakan resolved to 'k47474747'
        self.assertIn("p474747", r0[8])
        self.assertIn("k47474747", r0[9])
        # Outcome: 1 honba (100 per loser) subtracted -> 4000点∀
        self.assertEqual(r0[16][0], "和了")
        self.assertEqual(r0[16][1], [-4100, 8200, -4100, 0])
        self.assertEqual(r0[16][2][:4], [1, 1, 1, "満貫4000点∀"])
        self.assertIn("抜きドラ(1飜)", r0[16][2])

        # Mortal / Gokujan doc & URL
        mortal_doc = build_mortal_tenhou_doc(tenhou, anonymous=True)
        self.assertEqual(mortal_doc["ratingc"], "PF3")
        self.assertEqual(mortal_doc["name"], ["Aさん", "Bさん", "Cさん", ""])
        self.assertNotIn("aka", mortal_doc["rule"])
        mortal_url = build_mortal_tenhou_url(tenhou, target_seat=2)
        self.assertTrue(mortal_url.startswith("https://tenhou.net/6/?tw=2#json="))
        self.assertTrue(mortal_url.endswith("&tw=2&ts=0"))

        # NAGA / Tenhou/5 rounds
        rounds = build_naga_rounds(tenhou)
        self.assertEqual(len(rounds), 1)
        self.assertEqual(rounds[0].label_ko, "동2국")
        self.assertEqual(rounds[0].round_json["ratingc"], "PF3")

        # MJAI conversion handles nukidora, 3P turn wraparound, pon, kakan, and 4th "?" dummy hand
        mjai = convert_tenhou_to_mjai(tenhou)
        self.assertEqual(mjai[1]["tehais"][3], ["?"] * 13)
        self.assertIn({"type": "nukidora", "actor": 2, "pai": "N"}, mjai)
        self.assertIn({"type": "pon", "actor": 1, "target": 0, "pai": "C", "consumed": ["C", "C"]}, mjai)
        self.assertIn({"type": "kakan", "actor": 1, "pai": "C", "consumed": ["C", "C", "C"]}, mjai)
        self.assertEqual(mjai[-3]["type"], "hora")
        self.assertEqual(mjai[-3]["actor"], 1)
        self.assertEqual(mjai[-3]["target"], 1)

    def test_abortive_draw_and_daiminkan(self) -> None:
        events = [
            [
                2,
                {
                    "zhuangfeng": 0,
                    "jushu": 1,
                    "changbang": 0,
                    "lizhibang": [0, 0, 0, 0, 0],
                    "defen": ["25000", "25000", "25000", "25000"],
                    "baopai": "p5",
                    "shoupai": [
                        "m123p456s789z1122",
                        "m112233p445566s7",
                        "m456p789s123z3344",
                        "m789p123s456z5566",
                    ],
                },
            ],
            [3, {"l": 0, "p": "m9"}],
            [6, {"l": 0, "p": "m9_", "lizhiflag": 0}],
            [7, {"l": 1, "m": "m9999-"}],  # Daiminkan by menfeng 1 -> seat (1+1)%4 = 2
            [4, {"l": 1, "p": "s1"}],
            [6, {"l": 1, "p": "s1_", "lizhiflag": 0}],
            [17, {"pingjutype": 3, "shoupai": ["", "", "", ""], "fenpei": ["0", "0", "0", "0"]}],
        ]
        tenhou = convert_replay_to_tenhou(_make_minimal_record(round_events=events))
        r = tenhou["log"][0]
        # Seat 2 (menfeng 1 in East 2) has daiminkan in draws and 0 in discards before rinshan discard
        self.assertEqual(r[11], ["m19191919", 31])
        self.assertEqual(r[12], [0, 60])
        self.assertEqual(r[16], ["九種九牌"])

    def test_mortal_tenhou_and_mjai_conversion(self) -> None:
        self.assertEqual(tenhou_tile_to_mjai(11), "1m")
        self.assertEqual(tenhou_tile_to_mjai(51), "5mr")
        self.assertEqual(tenhou_tile_to_mjai(52), "5pr")
        self.assertEqual(tenhou_tile_to_mjai(53), "5sr")
        self.assertEqual(tenhou_tile_to_mjai(41), "E")
        self.assertEqual(tenhou_tile_to_mjai(47), "C")

        tenhou = convert_replay_to_tenhou(_make_minimal_record(qijia=2))
        mortal_doc = build_mortal_tenhou_doc(tenhou, anonymous=True)
        self.assertEqual(mortal_doc["name"], ["Aさん", "Bさん", "Cさん", "Dさん"])
        self.assertEqual(mortal_doc["rule"]["disp"], "四南喰赤")
        self.assertEqual(mortal_doc["rule"]["aka"], 1)
        self.assertEqual(len(mortal_doc["log"]), 1)

        mortal_str = format_mortal_tenhou_json(tenhou)
        parsed = json.loads(mortal_str)
        self.assertEqual(parsed["name"], ["Player2", "Player3", "Player0", "Player1"])

        mortal_url = build_mortal_tenhou_url(tenhou, target_seat=2, ts=0)
        self.assertTrue(mortal_url.startswith("https://tenhou.net/6/?tw=2#json=%7B"))
        self.assertTrue(mortal_url.endswith("&tw=2&ts=0"))

        mjai_events = convert_tenhou_to_mjai(tenhou)
        types = [e["type"] for e in mjai_events]
        self.assertEqual(
            types,
            [
                "start_game",
                "start_kyoku",
                "tsumo",
                "reach",
                "dahai",
                "reach_accepted",
                "tsumo",
                "dahai",
                "hora",
                "end_kyoku",
                "end_game",
            ],
        )
        self.assertEqual(mjai_events[1]["bakaze"], "E")
        self.assertEqual(mjai_events[1]["kyoku"], 1)
        self.assertEqual(mjai_events[1]["dora_marker"], "1m")
        self.assertEqual(mjai_events[4], {"type": "dahai", "actor": 0, "pai": "S", "tsumogiri": False})
        self.assertEqual(mjai_events[7], {"type": "dahai", "actor": 1, "pai": "S", "tsumogiri": True})
        self.assertEqual(mjai_events[8]["actor"], 0)
        self.assertEqual(mjai_events[8]["target"], 1)
        self.assertEqual(mjai_events[8]["ura_markers"], ["9p"])

        jsonl = format_mjai_jsonl(tenhou)
        self.assertEqual(len(jsonl.splitlines()), len(mjai_events))

    def test_mjai_daiminkan_and_ryukyoku(self) -> None:
        events = [
            [
                2,
                {
                    "zhuangfeng": 0,
                    "jushu": 1,
                    "changbang": 0,
                    "lizhibang": [0, 0, 0, 0, 0],
                    "defen": ["25000", "25000", "25000", "25000"],
                    "baopai": "p5",
                    "shoupai": [
                        "m123p456s789z1122",
                        "m112233p445566s7",
                        "m456p789s123z3344",
                        "m789p123s456z5566",
                    ],
                },
            ],
            [3, {"l": 0, "p": "m9"}],
            [6, {"l": 0, "p": "m9_", "lizhiflag": 0}],
            [7, {"l": 1, "m": "m9999-"}],
            [4, {"l": 1, "p": "s1"}],
            [6, {"l": 1, "p": "s1_", "lizhiflag": 0}],
            [10, {"baopai": "s9"}],
            [17, {"pingjutype": 3, "shoupai": ["", "", "", ""], "fenpei": ["0", "0", "0", "0"]}],
        ]
        tenhou = convert_replay_to_tenhou(_make_minimal_record(round_events=events))
        mjai = convert_tenhou_to_mjai(tenhou)
        types = [e["type"] for e in mjai]
        self.assertEqual(
            types,
            [
                "start_game",
                "start_kyoku",
                "tsumo",
                "dahai",
                "daiminkan",
                "tsumo",
                "dahai",
                "dora",
                "ryukyoku",
                "end_kyoku",
                "end_game",
            ],
        )
        self.assertEqual(
            mjai[4],
            {"type": "daiminkan", "actor": 2, "target": 1, "pai": "9m", "consumed": ["9m", "9m", "9m"]},
        )
        self.assertEqual(mjai[7], {"type": "dora", "dora_marker": "9s"})

    def test_mortal_east_to_south_conversion_and_edge_cases(self) -> None:
        # 4P East-only match with:
        # 0: East 1 0h (normal win -> shifts to South 1, then collides with South-entry #3 -> rolled back to East 1!)
        # 1: East 2 0h (double-ron both with 場風 東 -> stays East 2, NEVER negative!)
        # 2: East 3 0h (normal ryukyoku -> shifts to South 3 = 6)
        # 3: South 1 0h (South-entry win with 場風 南 -> stays South 1 = 4, triggering collision with #0!)
        east_tenhou = {
            "ver": 2.3,
            "ref": "east-test",
            "ratingc": "PF4",
            "title": ["ホロじゃん 四人東喰赤", "2026-12-06 00:00 UTC"],
            "name": ["P0", "P1", "P2", "P3"],
            "rule": {"disp": "四東喰赤", "aka": 1, "aka51": 1, "aka52": 1, "aka53": 1},
            "log": [
                [
                    [0, 0, 0],
                    [25000, 25000, 25000, 25000],
                    [11], [], [], [], [], [], [], [], [], [], [], [], [], [],
                    ["和了", [2000, -2000, 0, 0], [0, 1, 0, "30符2飜2000点", "立直(1飜)", "断幺九(1飜)"]],
                ],
                [
                    [1, 0, 0],
                    [27000, 23000, 25000, 25000],
                    [12], [], [], [], [], [], [], [], [], [], [], [], [], [],
                    [
                        "和了",
                        [2000, -2000, 0, 0],
                        [0, 1, 0, "30符2飜2000点", "場風 東(1飜)", "ドラ(1飜)"],
                        [0, -2000, 2000, 0],
                        [2, 1, 2, "30符2飜2000点", "場風 東(1飜)", "赤ドラ(1飜)"],
                    ],
                ],
                [
                    [2, 0, 0],
                    [29000, 19000, 27000, 25000],
                    [13], [], [], [], [], [], [], [], [], [], [], [], [], [],
                    ["流局", [1500, 1500, -1500, -1500]],
                ],
                [
                    [4, 0, 0],
                    [30500, 20500, 25500, 23500],
                    [14], [], [], [], [], [], [], [], [], [], [], [], [], [],
                    ["和了", [0, 2000, -2000, 0], [1, 2, 1, "30符2飜2000点", "場風 南(1飜)", "自風 南(1飜)"]],
                ],
            ],
        }
        self.assertTrue(is_four_player_east_game(east_tenhou))

        # Default (Gokujan/Miai) keeps original East-only format untouched
        raw_doc = build_mortal_tenhou_doc(east_tenhou)
        self.assertEqual(raw_doc["rule"]["disp"], "四東喰赤")
        self.assertEqual([h[0][0] for h in raw_doc["log"]], [0, 1, 2, 4])

        # Mortal-only East->South conversion
        conv_doc, stats = convert_east_to_south_for_mortal(raw_doc)
        self.assertTrue(stats["applied"])
        self.assertEqual(conv_doc["rule"]["disp"], "四南喰赤")
        self.assertEqual(conv_doc["title"][0], "ホロじゃん 四人南喰赤")
        self.assertEqual([h[0][0] for h in conv_doc["log"]], [0, 1, 6, 4])
        self.assertEqual(stats["shifted_count"], 1)
        self.assertEqual(stats["round_wind_rollback_count"], 2)
        self.assertEqual(stats["collision_rollback_count"], 1)
        # Original payload must NEVER be mutated
        self.assertEqual([h[0][0] for h in east_tenhou["log"]], [0, 1, 2, 4])

        # MJAI parity when east_to_south=True
        mjai_evts = convert_tenhou_to_mjai(east_tenhou, east_to_south=True)
        bakazes = [e["bakaze"] for e in mjai_evts if e["type"] == "start_kyoku"]
        self.assertEqual(bakazes, ["E", "E", "S", "S"])

        # Hanchan and 3P East-only must NOT be converted
        hanchan = json.loads(json.dumps(east_tenhou))
        hanchan["rule"]["disp"] = "四南喰赤"
        hanchan["title"][0] = "ホロじゃん 四人南喰赤"
        self.assertFalse(is_four_player_east_game(hanchan))
        _, h_stats = convert_east_to_south_for_mortal(hanchan)
        self.assertFalse(h_stats["applied"])

        sanma_east = json.loads(json.dumps(east_tenhou))
        sanma_east["ratingc"] = "PF3"
        sanma_east["rule"]["disp"] = "三東喰赤"
        sanma_east["name"][3] = ""
        self.assertFalse(is_four_player_east_game(sanma_east))

    def test_epsilon_mjai_3p_kiriage_four_kans_and_closing_round(self) -> None:
        # 1. 4P East-only game with Kiriage Mangan (4han 30fu child Ron 8000 -> 7700)
        #    and 4-Kan immediate abort (四槓散了) right after ankan
        events = [
            [
                2,
                {
                    "zhuangfeng": 0,
                    "jushu": 0,
                    "changbang": 0,
                    "lizhibang": [0, 0, 0, 0, 0],
                    "defen": ["25000", "25000", "25000", "25000"],
                    "baopai": "m1",
                    "shoupai": [
                        "m123p456s789z1122",
                        "m234p567s234m55p88",
                        "m456p789s123z3344",
                        "m789p123s456z5566",
                    ],
                },
            ],
            [3, {"l": 0, "p": "m5"}],
            [6, {"l": 0, "p": "m5_", "lizhiflag": 0}],
            [
                9,
                {
                    "hules": [
                        {
                            "l": 1,
                            "fangzhongjia": 0,
                            "fu": 30,
                            "fanshu": 4,
                            "manguantype": 1,
                            "damanguan": None,
                            "defen": "8000",
                            "baopai": ["m1"],
                            "fubaopai": [],
                            "hupai": [
                                {"name": "平和", "fanshu": "1", "baojia": None},
                                {"name": "ドラ", "fanshu": "3", "baojia": None},
                            ],
                            "fenpei": ["-8000", "8000", "0", "0"],
                        }
                    ]
                },
            ],
            # Round 2: East 2, scores after HoloMahjong 8000 ron: [17000, 33000, 25000, 25000]
            # Seat 1 (menfeng 0) does ankan and round aborts immediately with 四槓散了
            [
                2,
                {
                    "zhuangfeng": 0,
                    "jushu": 1,
                    "changbang": 0,
                    "lizhibang": [0, 0, 0, 0, 0],
                    "defen": ["33000", "25000", "25000", "17000"],
                    "baopai": "p1",
                    "shoupai": [
                        "m111p456s789z1122",
                        "m234p567s234m55p88",
                        "m456p789s123z3344",
                        "m789p123s456z5566",
                    ],
                },
            ],
            [3, {"l": 0, "p": "m1"}],
            [8, [123456, [], 0, "m1111"]],
            [17, {"pingjutype": 5, "shoupai": ["", "", "", ""], "fenpei": ["0", "0", "0", "0"]}],
        ]
        rec = _make_minimal_record(round_events=events)
        tenhou = convert_replay_to_tenhou(rec)
        rmeta = extract_replay_round_meta(rec)
        eps_evts, stats = convert_tenhou_to_epsilon_mjai(tenhou, round_meta=rmeta)

        self.assertEqual(eps_evts[0], {"type": "start_game", "names": ["Player0", "Player1", "Player2", "Player3"]})
        self.assertEqual(stats["kiriage_count"], 1)
        self.assertEqual(stats["four_kans_healed_count"], 1)
        self.assertTrue(stats["closing_round_appended"])

        # Round 1 hora adjusted from 8000 -> 7700
        horas = [e for e in eps_evts if e["type"] == "hora"]
        self.assertEqual(horas[0]["deltas"], [-7700, 7700, 0, 0])
        # Round 2 start_kyoku scores shifted by [+300, -300, 0, 0] -> [17300, 32700, 25000, 25000]
        sks = [e for e in eps_evts if e["type"] == "start_kyoku"]
        self.assertEqual(sks[1]["scores"], [17300, 32700, 25000, 25000])
        # Round 2 healed with synthetic kan dora + rinshan tsumo + dahai before ryukyoku(sukaikan)
        ryu = [e for e in eps_evts if e["type"] == "ryukyoku"]
        self.assertEqual(ryu[0], {"type": "ryukyoku", "reason": "sukaikan", "deltas": [0, 0, 0, 0]})
        # Synthetic closing bust round appended at East 2 1-honba (round 1 repeated after 四槓散了)
        self.assertEqual(len(sks), 3)
        self.assertEqual(sks[2]["bakaze"], "E")
        self.assertEqual(sks[2]["kyoku"], 2)
        self.assertEqual(sks[2]["honba"], 1)
        self.assertEqual(sks[2]["scores"], [17300, 32700, 25000, 25000])

        # Anonymous mode replaces player names
        anon_evts, _ = convert_tenhou_to_epsilon_mjai(tenhou, anonymous=True, round_meta=rmeta)
        self.assertEqual(anon_evts[0]["names"], ["Aさん", "Bさん", "Cさん", "Dさん"])

        # 2. 3P Sanma uses 3-element arrays, `kita`, and kan dora before replacement draw
        players3 = [
            [0, [seat, f"UID{seat}", [f"UID{seat}", f"Sanma{seat}"], False, False]]
            for seat in range(3)
        ]
        rule3 = [None] * 54
        rule3[1] = 3
        rule3[6] = 200
        rule3[14] = 2
        rule3[35] = [0, 1, 1]
        rule3[51] = True
        rec3 = [
            ["1.0"],
            ["sanma-eps-id", "2026-12-08T00:00:00Z", "2026-12-08T00:00:05Z"],
            [players3],
            [102, rule3],
            [["35000", "35000", "35000"], ["0", "0", "0"], [1, 2, 3]],
            {
                "recordbeginindex": 0,
                "messagelogs": [
                    [
                        2,
                        {
                            "zhuangfeng": 0,
                            "jushu": 0,
                            "changbang": 0,
                            "lizhibang": [0, 0, 0, 0, 0],
                            "defen": ["35000", "35000", "35000"],
                            "baopai": "s7",
                            "shoupai": [
                                "m19p123456s123z44",
                                "m19p234567s234z55",
                                "m19p345678s345z66",
                            ],
                        },
                    ],
                    [3, {"l": 0, "p": "z4"}],
                    [19, {"l": 0, "m": "z4_"}],
                    [5, {"l": 0, "p": "s9"}],
                    [6, {"l": 0, "p": "s9_", "lizhiflag": 0}],
                    [17, {"pingjutype": 1, "shoupai": ["", "", ""], "fenpei": ["0", "0", "0"]}],
                ],
            },
        ]
        tenhou3 = convert_replay_to_tenhou(rec3)
        rmeta3 = extract_replay_round_meta(rec3)
        eps3, stats3 = convert_tenhou_to_epsilon_mjai(tenhou3, round_meta=rmeta3)
        self.assertEqual(eps3[0], {"type": "start_game", "names": ["Sanma0", "Sanma1", "Sanma2"]})
        self.assertEqual(len(eps3[1]["scores"]), 3)
        self.assertEqual(len(eps3[1]["tehais"]), 3)
        self.assertIn({"type": "kita", "actor": 0, "pai": "N"}, eps3)
        self.assertFalse(any(e["type"] == "nukidora" for e in eps3))
        self.assertTrue(stats3["closing_round_appended"])
        eps3_jsonl = format_epsilon_mjai_jsonl(tenhou3, round_meta=rmeta3)
        self.assertEqual(len(eps3_jsonl.splitlines()), len(eps3))

    def test_local_http_server_endpoints(self) -> None:
        srv = web_server.ThreadingHTTPServer(("127.0.0.1", 0), web_server.HoloPaipuHandler)
        port = srv.server_address[1]
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        opener = build_opener(ProxyHandler({}))
        try:
            with opener.open(f"http://127.0.0.1:{port}/api/health", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertTrue(json.loads(resp.read())["ok"])
                self.assertEqual(resp.headers.get("X-Content-Type-Options"), "nosniff")
                self.assertEqual(resp.headers.get("X-Frame-Options"), "DENY")
                self.assertEqual(resp.headers.get("Referrer-Policy"), "no-referrer")
                self.assertEqual(
                    resp.headers.get("Content-Security-Policy"),
                    "default-src 'none'; frame-ancestors 'none'",
                )
                self.assertEqual(resp.headers.get("Cross-Origin-Opener-Policy"), "same-origin")
                self.assertEqual(resp.headers.get("Cross-Origin-Resource-Policy"), "same-origin")

            with opener.open(f"http://127.0.0.1:{port}/", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertIn(b"HOLO PAIPU", resp.read())
                csp = resp.headers.get("Content-Security-Policy", "")
                self.assertIn("script-src 'self'", csp)
                self.assertIn("style-src 'self'", csp)
                self.assertIn("frame-ancestors 'none'", csp)
                self.assertEqual(resp.headers.get("X-Frame-Options"), "DENY")
                self.assertEqual(resp.headers.get("Cache-Control"), "private, no-cache, must-revalidate")

            with opener.open(f"http://127.0.0.1:{port}/decoder.js?v=test", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertEqual(resp.headers.get("Cache-Control"), "private, no-cache, must-revalidate")

            with opener.open(f"http://127.0.0.1:{port}/robots.txt", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertIn(b"Disallow: /api/", resp.read())

            with opener.open(f"http://127.0.0.1:{port}/.well-known/security.txt", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertIn(b"holo-paipu.cnabe.stream", resp.read())

            sample_env = os.getenv("HOLO_SAMPLE_REC", "")
            sample = Path(sample_env) if sample_env else None
            if sample and sample.is_file():
                sample_bytes = sample.read_bytes()
                uid = "3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e"
                with patch.object(web_server, "_get_rec_bytes", return_value=(uid, 1, sample_bytes)):
                    with opener.open(f"http://127.0.0.1:{port}/api/rec?id={uid}", timeout=5) as resp:
                        self.assertEqual(resp.status, 200)
                        self.assertEqual(resp.read(), sample_bytes)
                    with opener.open(f"http://127.0.0.1:{port}/api/convert?id={uid}@1", timeout=5) as resp:
                        self.assertEqual(resp.status, 200)
                        body = json.loads(resp.read())
                        self.assertEqual(body["look_seat"], 1)
                        self.assertEqual(len(body["rounds"]), 13)
        finally:
            srv.shutdown()
            srv.server_close()


if __name__ == "__main__":
    unittest.main()
