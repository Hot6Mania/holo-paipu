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
    convert_replay_to_tenhou,
    convert_tenhou_to_mjai,
    decode_replay_bytes,
    format_mjai_jsonl,
    format_mortal_tenhou_json,
    format_naga_urls,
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

    def test_sanma_rejected(self) -> None:
        rec = _make_minimal_record(player_count=3)
        with self.assertRaises(ConversionError):
            convert_replay_to_tenhou(rec)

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
