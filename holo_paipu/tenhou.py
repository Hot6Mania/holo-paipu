"""Convert HoloMahjong `ReplayRecordObject` (kobalab/Majiang format) to Tenhou/6 JSON."""

from __future__ import annotations

from datetime import datetime, timezone
import re
from typing import Any

_SUIT_BASE = {"m": 10, "p": 20, "s": 30, "z": 40}
_RED_FIVE = {"m": 51, "p": 52, "s": 53}
_WINDS_JA = ("東", "南", "西", "北")

_MANGUAN_LABEL = {
    1: "満貫",
    2: "跳満",
    3: "倍満",
    4: "三倍満",
    5: "役満",
}

_PINGJU_LABEL = {
    2: "四風連打",
    3: "九種九牌",
    4: "四家立直",
    5: "四槓散了",
    6: "三家和了",
}

# Normalize HoloMahjong / kobalab yaku names to Tenhou/6 & NAGA conventions.
_YAKU_NAME_MAP = {
    "三元牌 白": "役牌 白",
    "三元牌 發": "役牌 發",
    "三元牌 発": "役牌 發",
    "三元牌 中": "役牌 中",
    "翻牌 白": "役牌 白",
    "翻牌 發": "役牌 發",
    "翻牌 発": "役牌 發",
    "翻牌 中": "役牌 中",
    "ダブル立直": "両立直",
    "役牌:白": "役牌 白",
    "役牌:發": "役牌 發",
    "役牌:発": "役牌 發",
    "役牌:中": "役牌 中",
    "役牌 発": "役牌 發",
    "場風東": "場風 東",
    "場風南": "場風 南",
    "場風西": "場風 西",
    "場風北": "場風 北",
    "自風東": "自風 東",
    "自風南": "自風 南",
    "自風西": "自風 西",
    "自風北": "自風 北",
    "数え役満": "役満",
    "国士無双十三面": "国士無双十三面待ち",
}

_DOUBLE_WIND_RE = re.compile(r"^(?:ダブ|ダブル|連風牌?)\s*([東南西北])$")


class ConversionError(ValueError):
    """Raised when a HoloMahjong replay cannot be converted to Tenhou/6 JSON."""


def _base_tile(tile: int) -> int:
    return {51: 15, 52: 25, 53: 35}.get(tile, tile)


def detect_player_count(tenhou_payload: dict[str, Any]) -> int:
    """Detect whether a Tenhou/6 JSON payload is 3-player (Sanma) or 4-player."""
    if str(tenhou_payload.get("ratingc") or "").upper() == "PF3":
        return 3
    rule = tenhou_payload.get("rule")
    disp = str(rule.get("disp") or "") if isinstance(rule, dict) else ""
    if "三" in disp or "3-Player" in disp:
        return 3
    names = tenhou_payload.get("name")
    if isinstance(names, list) and len(names) == 4 and names[3] == "":
        logs = tenhou_payload.get("log") or []
        if not logs or all(isinstance(r, list) and len(r) > 15 and not r[13] and not r[14] and not r[15] for r in logs):
            return 3
    return 4


def tile_str_to_tenhou(tile: str) -> int:
    """Convert a kobalab tile string (`m1`..`z7`, `m0`/`p0`/`s0`) to Tenhou integer."""
    clean = tile.strip().rstrip("_*")
    if len(clean) != 2 or clean[0] not in _SUIT_BASE or not clean[1].isdigit():
        raise ConversionError(f"알 수 없는 패 표기입니다: {tile!r}")
    suit, num = clean[0], int(clean[1])
    if num == 0:
        if suit not in _RED_FIVE:
            raise ConversionError(f"자패에는 적도라가 없습니다: {tile!r}")
        return _RED_FIVE[suit]
    if suit == "z" and not (1 <= num <= 7):
        raise ConversionError(f"유효하지 않은 자패입니다: {tile!r}")
    if suit != "z" and not (1 <= num <= 9):
        raise ConversionError(f"유효하지 않은 수패입니다: {tile!r}")
    return _SUIT_BASE[suit] + num


def parse_shoupai(shoupai: str) -> list[int]:
    """Parse a kobalab hand string (either `z7s5p3...` or `m123p456...`) into Tenhou ints."""
    # Ignore any meld section after ',' (if present) and strip markers.
    main = shoupai.split(",", 1)[0]
    tiles: list[int] = []
    current_suit: str | None = None
    for ch in main:
        if ch in _SUIT_BASE:
            current_suit = ch
        elif ch.isdigit():
            if current_suit is None:
                raise ConversionError(f"배패 문자열에 패 종류가 누락되었습니다: {shoupai!r}")
            tiles.append(tile_str_to_tenhou(f"{current_suit}{ch}"))
        elif ch in ("_", "*", " "):
            continue
    return tiles


def _parse_meld_digits(meld: str) -> tuple[str, list[int], str | None, int | None, list[int]]:
    """Parse a kobalab meld string like `m222-`, `s12-3`, `m222-2`, `m5550`.

    Returns:
      (suit, before_dir_tiles, direction_char, called_index_in_before, after_dir_tiles)
    """
    m = meld.strip()
    if len(m) < 4 or m[0] not in _SUIT_BASE:
        raise ConversionError(f"알 수 없는 면자 표기입니다: {meld!r}")
    suit = m[0]
    body = m[1:]

    dir_char: str | None = None
    dir_pos: int | None = None
    for idx, ch in enumerate(body):
        if ch in ("-", "=", "+"):
            dir_char = ch
            dir_pos = idx
            break

    if dir_char is None:
        tiles = [tile_str_to_tenhou(f"{suit}{ch}") for ch in body if ch.isdigit()]
        return suit, tiles, None, None, []

    left = body[:dir_pos]
    right = body[dir_pos + 1 :]
    left_tiles = [tile_str_to_tenhou(f"{suit}{ch}") for ch in left if ch.isdigit()]
    right_tiles = [tile_str_to_tenhou(f"{suit}{ch}") for ch in right if ch.isdigit()]

    # In kobalab/Majiang:
    # - Chi: `p6-78`, `s12-3`, `m789-` -> the digit immediately before `-` is called;
    #   digits after `-` are the remaining tiles of the sequence.
    # - Pon: `m222-`, `z222=`, `m333+` -> digit immediately before dir is called; right is empty.
    # - Daiminkan: `m2222-` -> digit immediately before dir is called; right is empty.
    # - Kakan: `m222-2`, `z222=2`, `m555+0` -> left has 3 tiles (last is called), right has 1 added tile!
    if not left_tiles:
        raise ConversionError(f"면자 표기에 호출 패가 없습니다: {meld!r}")
    called_idx = len(left_tiles) - 1
    return suit, left_tiles, dir_char, called_idx, right_tiles


def encode_fulou_to_tenhou(meld: str, *, dir_override: str | None = None) -> tuple[str, bool]:
    """Encode a `FulouMessage` meld (chi / pon / daiminkan) to Tenhou/6 draw-list notation.

    Returns (encoded_string, is_daiminkan).
    """
    _, left, dir_char, called_idx, right = _parse_meld_digits(meld)
    if dir_char is None or called_idx is None:
        raise ConversionError(f"부로(Fulou)에 방향 기호가 없습니다: {meld!r}")

    effective_dir = dir_override if dir_override in ("-", "=", "+") else dir_char
    called = left[called_idx]
    others = left[:called_idx] + right
    all_tiles = [called] + others

    if len(all_tiles) == 3 and len({_base_tile(t) for t in all_tiles}) == 3:
        # Chi: always from kamicha, `"c" + called + other1 + other2`
        return f"c{called}{others[0]}{others[1]}", False

    if len(all_tiles) == 3:
        # Pon
        if effective_dir == "-":
            return f"p{called}{others[0]}{others[1]}", False
        if effective_dir == "=":
            return f"{others[0]}p{called}{others[1]}", False
        return f"{others[0]}{others[1]}p{called}", False

    if len(all_tiles) == 4:
        # Daiminkan
        if effective_dir == "-":
            return f"m{called}{others[0]}{others[1]}{others[2]}", True
        if effective_dir == "=":
            return f"{others[0]}m{called}{others[1]}{others[2]}", True
        return f"{others[0]}{others[1]}{others[2]}m{called}", True

    raise ConversionError(f"지원하지 않는 부로 패 개수입니다: {meld!r}")


def encode_gang_to_tenhou(meld: str, *, dir_override: str | None = None) -> str:
    """Encode a `GangMessage` meld (ankan or kakan) to Tenhou/6 discard-list notation."""
    _, left, dir_char, called_idx, right = _parse_meld_digits(meld)

    if dir_char is None:
        # Ankan: 4 tiles, e.g. `m5550` -> `151515a51`
        if len(left) != 4:
            raise ConversionError(f"안깡 패 개수가 4장이 아닙니다: {meld!r}")
        return f"{left[0]}{left[1]}{left[2]}a{left[3]}"

    # Kakan: 3 tiles before dir (last is originally called), 1 tile after dir (added tile)
    if len(left) != 3 or len(right) != 1 or called_idx is None:
        raise ConversionError(f"가깡 형식이 올바르지 않습니다: {meld!r}")
    effective_dir = dir_override if dir_override in ("-", "=", "+") else dir_char
    called = left[called_idx]
    o1, o2 = left[0], left[1]
    added = right[0]
    if effective_dir == "-":
        return f"k{added}{called}{o1}{o2}"
    if effective_dir == "=":
        return f"{o1}k{added}{called}{o2}"
    return f"{o1}{o2}k{added}{called}"


def _format_yaku(yaku_item: dict[str, Any], prevalent: str, seat_wind: str) -> list[str]:
    raw_name = str(yaku_item.get("name") or "").strip()

    # Tenhou/6 & NAGA represent double wind (ダブ東/ダブ南/ダブ西/ダブ北) as two separate 1-han yaku.
    double_wind = _DOUBLE_WIND_RE.match(raw_name)
    if double_wind:
        wind = double_wind.group(1)
        return [f"場風 {wind}(1飜)", f"自風 {wind}(1飜)"]
    if raw_name == "連風牌":
        return [f"場風 {prevalent}(1飜)", f"自風 {seat_wind}(1飜)"]

    name = _YAKU_NAME_MAP.get(raw_name, raw_name)
    name = name.replace("役牌:場風牌", f"場風 {prevalent}").replace("役牌:自風牌", f"自風 {seat_wind}")
    if name == "場風牌":
        name = f"場風 {prevalent}"
    elif name == "自風牌":
        name = f"自風 {seat_wind}"

    fanshu_raw = yaku_item.get("fanshu")
    fanshu_str = "" if fanshu_raw is None else str(fanshu_raw).strip()
    if fanshu_str.startswith("*"):
        return [f"{name}(役満)"]
    if fanshu_str.isdigit():
        return [f"{name}({int(fanshu_str)}飜)"]
    return [name]


def _format_score_desc(
    hule: dict[str, Any],
    *,
    is_tsumo: bool,
    is_dealer: bool,
    honba: int,
    fenpei_menfeng: list[int],
    honba_per_loser: int = 100,
) -> str:
    defen = int(hule.get("defen") or 0)
    fu = int(hule.get("fu") or 0)
    han = int(hule.get("fanshu") or 0)
    manguan = int(hule.get("manguantype") or 0)
    damanguan = hule.get("damanguan")

    if is_tsumo:
        if is_dealer:
            each = max(0, -fenpei_menfeng[1] - honba * honba_per_loser)
            score_part = f"{each}点∀"
        else:
            parent_pay = max(0, -fenpei_menfeng[0] - honba * honba_per_loser)
            winner_mf = int(hule.get("l") or 0)
            other_child = next((i for i in range(1, len(fenpei_menfeng)) if i != winner_mf), 1)
            child_pay = max(0, -fenpei_menfeng[other_child] - honba * honba_per_loser)
            score_part = f"{child_pay}-{parent_pay}点"
    else:
        score_part = f"{defen}点"

    if damanguan:
        return f"役満{score_part}"
    if manguan in _MANGUAN_LABEL:
        return f"{_MANGUAN_LABEL[manguan]}{score_part}"
    if manguan >= 5:
        return f"役満{score_part}"
    return f"{fu}符{han}飜{score_part}"


def _extract_players(record: list[Any], player_count: int) -> tuple[list[str], list[dict[str, Any]]]:
    """Extract fixed-seat player names and metadata from `ReplayRecordObject[2]`."""
    player_info_wrapper = record[2]
    if not isinstance(player_info_wrapper, list) or not player_info_wrapper:
        raise ConversionError("플레이어 정보가 비어 있습니다.")
    entries = player_info_wrapper[0]
    if not isinstance(entries, list):
        raise ConversionError("플레이어 목록 형식이 올바르지 않습니다.")

    by_seat: dict[int, dict[str, Any]] = {}
    for entry in entries:
        if not isinstance(entry, list) or len(entry) < 2 or not isinstance(entry[1], list):
            continue
        struct_data = entry[1]
        seat_id = int(struct_data[0])
        uid = str(struct_data[1] or "")
        detail = struct_data[2] if len(struct_data) > 2 and isinstance(struct_data[2], list) else []
        nickname = str(detail[1]) if len(detail) > 1 and detail[1] is not None else f"Player{seat_id + 1}"
        is_ai = bool(struct_data[4]) if len(struct_data) > 4 else False
        by_seat[seat_id] = {
            "seat": seat_id,
            "uid": uid,
            "name": nickname,
            "is_ai": is_ai,
        }

    expected_seats = set(range(player_count))
    if len(by_seat) != player_count or set(by_seat.keys()) != expected_seats:
        raise ConversionError(
            f"{player_count}인 마작 플레이어 정보가 올바르지 않습니다 (확인된 플레이어 수: {len(by_seat)}명)."
        )

    players = [by_seat[s] for s in range(player_count)]
    names = [p["name"] for p in players]
    return names, players


def _extract_rule(record: list[Any]) -> tuple[dict[str, Any], int, int]:
    """Extract Tenhou/6 `rule` dict, `player_count`, and `honba_per_loser` from `ReplayRecordObject[3]`."""
    game_info = record[3]
    rule_arr = game_info[1] if isinstance(game_info, list) and len(game_info) > 1 else None
    if not isinstance(rule_arr, list) or len(rule_arr) < 36:
        inferred = 4
        if isinstance(record[2], list) and record[2] and isinstance(record[2][0], list) and len(record[2][0]) == 3:
            inferred = 3
        if inferred == 3:
            return {"disp": "三南喰赤", "aka51": 0, "aka52": 1, "aka53": 1}, 3, 100
        return {"disp": "四南喰赤", "aka": 1, "aka51": 1, "aka52": 1, "aka53": 1}, 4, 100

    player_count = int(rule_arr[1] or 4)
    bakazu = int(rule_arr[14] or 2)
    default_aka = [0, 1, 1] if player_count == 3 else [1, 1, 1]
    aka_list = rule_arr[35] if isinstance(rule_arr[35], list) and len(rule_arr[35]) >= 3 else default_aka
    kuitan = bool(rule_arr[51]) if len(rule_arr) > 51 else True

    raw_honba_total = rule_arr[6] if len(rule_arr) > 6 and isinstance(rule_arr[6], (int, float)) else None
    if raw_honba_total is not None and raw_honba_total >= 0 and player_count > 1:
        honba_per_loser = int(raw_honba_total) // (player_count - 1)
    else:
        honba_per_loser = 100

    aka51 = int(aka_list[0])
    aka52 = int(aka_list[1])
    aka53 = int(aka_list[2])
    has_aka = int((aka51 + aka52 + aka53) > 0)

    count_ch = "四" if player_count == 4 else "三"
    len_ch = "東" if bakazu == 1 else "南"
    kui_ch = "喰" if kuitan else ""
    aka_ch = "赤" if has_aka else ""
    disp = f"{count_ch}{len_ch}{kui_ch}{aka_ch}"

    rule: dict[str, Any] = {"disp": disp}
    # In tenhou.net/6, setting `aka` overwrites `aka51/aka52/aka53` with `aka`,
    # so only include `aka` when all three suits share the same count (e.g. 4P).
    if aka51 == aka52 == aka53:
        rule["aka"] = aka51
    rule["aka51"] = aka51
    rule["aka52"] = aka52
    rule["aka53"] = aka53
    return rule, player_count, honba_per_loser


def _format_timestamp(iso_text: str | None) -> str:
    if not iso_text:
        return ""
    cleaned = re.sub(r"\.\d+Z$", "Z", iso_text.strip())
    try:
        dt = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
        return dt.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    except ValueError:
        return iso_text.strip()


def convert_replay_to_tenhou(
    record: list[Any],
    *,
    paipu_id: str | None = None,
) -> dict[str, Any]:
    """Convert a decoded HoloMahjong `ReplayRecordObject` into a Tenhou/6 JSON dict."""
    if not isinstance(record, list) or len(record) < 6:
        raise ConversionError("ReplayRecordObject 형식이 올바르지 않습니다.")

    rule, player_count, honba_per_loser = _extract_rule(record)
    if player_count not in (3, 4):
        raise ConversionError(
            f"Tenhou/6 변환은 3인 또는 4인 마작만 지원합니다 (현재 {player_count}인 마작)."
        )

    names, _ = _extract_players(record, player_count)

    room_info = record[1] if isinstance(record[1], list) else []
    room_id = str(paipu_id or (room_info[0] if len(room_info) > 0 else "holomahjong"))
    started_at = _format_timestamp(room_info[2] if len(room_info) > 2 else (room_info[1] if len(room_info) > 1 else ""))

    msg_logs_obj = record[5]
    if isinstance(msg_logs_obj, dict):
        messages = msg_logs_obj.get("messagelogs") or []
    elif isinstance(msg_logs_obj, list) and len(msg_logs_obj) >= 2:
        messages = msg_logs_obj[1] or []
    else:
        raise ConversionError("MessageLogs 항목을 찾을 수 없습니다.")

    qijia = 0
    for entry in messages:
        if isinstance(entry, list) and len(entry) == 2 and entry[0] == 0 and isinstance(entry[1], dict):
            qijia = int(entry[1].get("qijia") or 0) % player_count
            break

    # Rotate names so Tenhou seat 0 is always East-1's dealer; pad 4th slot with "" for 3P.
    tenhou_names = [names[(qijia + i) % player_count] for i in range(player_count)]
    if player_count == 3:
        tenhou_names.append("")

    # Group messages into rounds starting at each QipaiMessage (tag 2).
    rounds_raw: list[list[tuple[int, Any]]] = []
    current_round: list[tuple[int, Any]] | None = None
    for entry in messages:
        if not isinstance(entry, list) or len(entry) != 2:
            continue
        tag, body = entry[0], entry[1]
        if tag == 2:  # QipaiMessage
            current_round = [(tag, body)]
            rounds_raw.append(current_round)
        elif tag == 18:  # JiejuMessage (game end)
            current_round = None
        elif current_round is not None:
            current_round.append((tag, body))

    if not rounds_raw:
        raise ConversionError("패보에서 국(Qipai) 데이터를 찾지 못했습니다.")

    tenhou_logs: list[list[Any]] = []
    starting_total: int | None = None
    for round_events in rounds_raw:
        qipai = round_events[0][1]
        if not isinstance(qipai, dict):
            raise ConversionError("Qipai 메시지 형식이 올바르지 않습니다.")

        zhuangfeng = int(qipai.get("zhuangfeng") or 0)
        jushu = int(qipai.get("jushu") or 0)
        changbang = int(qipai.get("changbang") or 0)

        lb = qipai.get("lizhibang")
        if isinstance(lb, list) and len(lb) > 2:
            carry_riichi = int(lb[2] or 0)
        elif isinstance(lb, list) and lb:
            carry_riichi = int(lb[-1] or 0)
        elif isinstance(lb, (int, float)):
            carry_riichi = int(lb)
        else:
            carry_riichi = 0

        # Tenhou/6 uses `zhuangfeng * 4 + jushu` for both 4P (0..3, 4..7) and 3P (0..2, 4..6).
        round_no = zhuangfeng * 4 + jushu

        def to_seat(menfeng: int) -> int:
            return (menfeng + jushu) % player_count

        def unrotate(arr: list[Any], cast=int) -> list[Any]:
            out: list[Any] = [0] * 4
            for mf in range(player_count):
                out[to_seat(mf)] = cast(arr[mf])
            return out

        defen_raw = qipai.get("defen")
        if not isinstance(defen_raw, list) or len(defen_raw) < player_count:
            raise ConversionError(f"국 시작 점수(defen)가 {player_count}명 분이 아닙니다.")
        start_scores = unrotate(defen_raw, int)
        score_sum = sum(start_scores[:player_count])
        if starting_total is None:
            starting_total = score_sum + carry_riichi * 1000
        elif score_sum + carry_riichi * 1000 != starting_total:
            rem = starting_total - score_sum
            if rem >= 0 and rem % 1000 == 0:
                carry_riichi = rem // 1000

        shoupai_raw = qipai.get("shoupai")
        if not isinstance(shoupai_raw, list) or len(shoupai_raw) < player_count:
            raise ConversionError(f"배패(shoupai)가 {player_count}명 분이 아닙니다.")
        hands: list[list[int]] = [[] for _ in range(4)]
        for mf in range(player_count):
            hands[to_seat(mf)] = parse_shoupai(str(shoupai_raw[mf] or ""))

        dora: list[int] = []
        if qipai.get("baopai"):
            dora.append(tile_str_to_tenhou(str(qipai["baopai"])))
        uradora: list[int] = []

        draws: list[list[Any]] = [[] for _ in range(4)]
        discards: list[list[Any]] = [[] for _ in range(4)]
        outcome: list[Any] = ["不明"]

        prevalent = _WINDS_JA[zhuangfeng % 4]
        last_discard_seat: int | None = None
        pon_dirs: dict[tuple[int, int], str] = {}

        for tag, body in round_events[1:]:
            if tag in (3, 4, 5):  # Zimo (3) / GangZimo (4) / NukidoraZimo (5)
                seat = to_seat(int(body["l"]))
                draws[seat].append(tile_str_to_tenhou(str(body["p"])))

            elif tag == 6:  # Dapai
                seat = to_seat(int(body["l"]))
                p_str = str(body["p"])
                is_tsumogiri = "_" in p_str
                is_riichi = ("*" in p_str) or (int(body.get("lizhiflag") or 0) > 0)
                val: Any = 60 if is_tsumogiri else tile_str_to_tenhou(p_str)
                discards[seat].append(f"r{val}" if is_riichi else val)
                last_discard_seat = seat

            elif tag == 19:  # Kita / Nukidora (3P North extraction)
                seat = to_seat(int(body["l"]))
                kita_raw = body.get("m") or body.get("p") or "z4"
                kita_tile = tile_str_to_tenhou(str(kita_raw))
                discards[seat].append(f"f{kita_tile}")
                last_discard_seat = seat

            elif tag == 7:  # Fulou (chi / pon / daiminkan)
                seat = to_seat(int(body["l"]))
                meld_str = str(body["m"])
                dir_override: str | None = None
                if last_discard_seat is not None and last_discard_seat != seat:
                    dir_override = {3: "-", 2: "=", 1: "+"}.get((last_discard_seat - seat) % 4)
                encoded, is_daiminkan = encode_fulou_to_tenhou(meld_str, dir_override=dir_override)
                draws[seat].append(encoded)
                if is_daiminkan:
                    discards[seat].append(0)
                elif "p" in encoded:
                    _, left_t, orig_dir, called_i, _ = _parse_meld_digits(meld_str)
                    if called_i is not None:
                        pon_dirs[(seat, _base_tile(left_t[called_i]))] = dir_override or orig_dir or "-"

            elif tag == 8:  # Gang (ankan / kakan) - may be list [ts, opt, l, m] or dict
                if isinstance(body, list) and len(body) >= 4:
                    mf, meld_str = int(body[2]), str(body[3])
                elif isinstance(body, dict):
                    mf, meld_str = int(body["l"]), str(body["m"])
                else:
                    raise ConversionError(f"알 수 없는 Gang 메시지 형식입니다: {body!r}")
                seat = to_seat(mf)
                _, left_t, orig_dir, _, _ = _parse_meld_digits(meld_str)
                dir_override = pon_dirs.get((seat, _base_tile(left_t[0]))) if (orig_dir is not None and left_t) else None
                discards[seat].append(encode_gang_to_tenhou(meld_str, dir_override=dir_override))

            elif tag == 10:  # Kaigang
                if isinstance(body, dict) and body.get("baopai"):
                    dora.append(tile_str_to_tenhou(str(body["baopai"])))

            elif tag == 9:  # Hules
                hules = body.get("hules") or []
                result_block: list[Any] = ["和了"]
                for h in hules:
                    if not isinstance(h, dict):
                        continue
                    # Sync dora / uradora if recorded on hule
                    h_baopai = h.get("baopai") or []
                    if isinstance(h_baopai, list) and len(h_baopai) > len(dora):
                        dora = [tile_str_to_tenhou(str(t)) for t in h_baopai]
                    h_fubaopai = h.get("fubaopai") or []
                    if isinstance(h_fubaopai, list) and h_fubaopai and not uradora:
                        uradora = [tile_str_to_tenhou(str(t)) for t in h_fubaopai]

                    winner_mf = int(h["l"])
                    winner_seat = to_seat(winner_mf)
                    fz = h.get("fangzhongjia")
                    is_tsumo = fz is None
                    payer_seat = winner_seat if is_tsumo else to_seat(int(fz))

                    # Check pao (liability)
                    liable_seat = winner_seat
                    for y in h.get("hupai") or []:
                        if isinstance(y, dict) and y.get("baojia") is not None:
                            liable_seat = to_seat(int(y["baojia"]))
                            break

                    fenpei_mf = [int(x) for x in (h.get("fenpei") or [0] * player_count)]
                    deltas = unrotate(fenpei_mf, int)

                    score_desc = _format_score_desc(
                        h,
                        is_tsumo=is_tsumo,
                        is_dealer=(winner_mf == 0),
                        honba=changbang,
                        fenpei_menfeng=fenpei_mf,
                        honba_per_loser=honba_per_loser,
                    )
                    seat_wind = _WINDS_JA[winner_mf % 4]
                    yaku_list: list[str] = []
                    for y in h.get("hupai") or []:
                        if isinstance(y, dict):
                            yaku_list.extend(_format_yaku(y, prevalent, seat_wind))

                    result_block.append(deltas)
                    result_block.append([winner_seat, payer_seat, liable_seat, score_desc, *yaku_list])
                outcome = result_block

            elif tag == 17:  # Pingju
                ptype = int(body.get("pingjutype") or 1)
                fenpei_raw = body.get("fenpei") or [0] * player_count
                deltas = unrotate(fenpei_raw, int)
                shoupai_end = (body.get("shoupai") or [""] * player_count)[:player_count]

                if ptype in _PINGJU_LABEL:
                    outcome = [_PINGJU_LABEL[ptype]]
                else:
                    # Check Nagashi Mangan (8000 / 12000 settlement on exhaustive draw)
                    if any(abs(v) >= 4000 for v in deltas):
                        outcome = ["流し満貫", deltas]
                    elif all(bool(s) for s in shoupai_end):
                        outcome = ["全員聴牌"]
                    elif all(not s for s in shoupai_end):
                        outcome = ["全員不聴"]
                    else:
                        outcome = ["流局", deltas]

        round_entry: list[Any] = [
            [round_no, changbang, carry_riichi],
            start_scores,
            dora,
            uradora,
            hands[0],
            draws[0],
            discards[0],
            hands[1],
            draws[1],
            discards[1],
            hands[2],
            draws[2],
            discards[2],
            hands[3],
            draws[3],
            discards[3],
            outcome,
        ]
        tenhou_logs.append(round_entry)

    count_label = "四人" if player_count == 4 else "三人"
    title_prefix = f"ホロじゃん {count_label}{rule['disp'][1:]}"
    return {
        "ver": 2.3,
        "ref": room_id,
        "ratingc": "PF3" if player_count == 3 else "PF4",
        "title": [title_prefix, started_at],
        "name": tenhou_names,
        "rule": rule,
        "log": tenhou_logs,
    }


def extract_replay_round_meta(record: list[Any]) -> list[dict[str, Any]]:
    """Extract per-round raw win/draw metadata (fu, han, manguantype, damanguan, tenpais).

    Used by the Epsilon AI Reviewer MJAI converter to perform exact HoloMahjong -> Tenhou
    scoring reconciliation (e.g. Kiriage Mangan 4han30fu/3han60fu and single-yaku Double Yakuman)
    without altering the standard Tenhou/6 JSON schema.
    """
    if not isinstance(record, list) or len(record) < 6:
        return []
    _, player_count, _ = _extract_rule(record)
    if player_count not in (3, 4):
        return []

    msg_logs_obj = record[5]
    if isinstance(msg_logs_obj, dict):
        messages = msg_logs_obj.get("messagelogs") or []
    elif isinstance(msg_logs_obj, list) and len(msg_logs_obj) >= 2:
        messages = msg_logs_obj[1] or []
    else:
        return []

    rounds_raw: list[list[tuple[int, Any]]] = []
    current_round: list[tuple[int, Any]] | None = None
    for entry in messages:
        if not isinstance(entry, list) or len(entry) != 2:
            continue
        tag, body = entry[0], entry[1]
        if tag == 2:
            current_round = [(tag, body)]
            rounds_raw.append(current_round)
        elif tag == 18:
            current_round = None
        elif current_round is not None:
            current_round.append((tag, body))

    meta_list: list[dict[str, Any]] = []
    for round_events in rounds_raw:
        qipai = round_events[0][1] if isinstance(round_events[0][1], dict) else {}
        jushu = int(qipai.get("jushu") or 0)

        def to_seat(menfeng: int) -> int:
            return (menfeng + jushu) % player_count

        hules_meta: list[dict[str, Any]] = []
        pingju_meta: dict[str, Any] | None = None

        for tag, body in round_events[1:]:
            if tag == 9 and isinstance(body, dict):
                hules_meta = []
                for h in body.get("hules") or []:
                    if not isinstance(h, dict):
                        continue
                    winner_mf = int(h["l"])
                    winner_seat = to_seat(winner_mf)
                    fz = h.get("fangzhongjia")
                    is_tsumo = fz is None
                    payer_seat = winner_seat if is_tsumo else to_seat(int(fz))
                    liable_seat = winner_seat
                    yakuman_yaku_count = 0
                    for y in h.get("hupai") or []:
                        if not isinstance(y, dict):
                            continue
                        if y.get("baojia") is not None and liable_seat == winner_seat:
                            liable_seat = to_seat(int(y["baojia"]))
                        fs = str(y.get("fanshu") or "").strip()
                        if fs.startswith("*"):
                            yakuman_yaku_count += 1
                    hules_meta.append(
                        {
                            "winner_seat": winner_seat,
                            "payer_seat": payer_seat,
                            "liable_seat": liable_seat,
                            "is_tsumo": is_tsumo,
                            "is_dealer": winner_mf == 0,
                            "fu": int(h.get("fu") or 0),
                            "han": int(h.get("fanshu") or 0),
                            "manguantype": int(h.get("manguantype") or 0),
                            "damanguan": int(h.get("damanguan") or 0),
                            "yakuman_yaku_count": yakuman_yaku_count,
                            "defen": int(h.get("defen") or 0),
                        }
                    )
            elif tag == 17 and isinstance(body, dict):
                ptype = int(body.get("pingjutype") or 1)
                fenpei_raw = body.get("fenpei") or [0] * player_count
                deltas = [int(x) for x in fenpei_raw[:player_count]]
                shoupai_end = (body.get("shoupai") or [""] * player_count)[:player_count]
                tenpais = [False] * player_count
                for mf in range(min(player_count, len(shoupai_end))):
                    tenpais[to_seat(mf)] = bool(shoupai_end[mf])
                pingju_meta = {
                    "pingjutype": ptype,
                    "tenpais": tenpais,
                    "is_nagashi": (ptype not in _PINGJU_LABEL) and any(abs(v) >= 4000 for v in deltas),
                }

        meta_list.append({"hules": hules_meta, "pingju": pingju_meta})

    return meta_list
