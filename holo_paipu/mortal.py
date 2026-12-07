"""Generate Mortal / mjai-reviewer compatible Tenhou/6 JSON and MJAI JSONL logs.

References:
  - https://github.com/Equim-chan/mjai-reviewer (convlog)
  - https://mjai.ekyu.moe/
"""

from __future__ import annotations

import copy
import json
import re
from typing import Any

from urllib.parse import quote

from .naga import normalize_tenhou_name
from .tenhou import detect_player_count

TENHOU6_EDITOR_PREFIX = "https://tenhou.net/6/#json="
MORTAL_REVIEW_URL = "https://mjai.ekyu.moe/"
GOKUJAN_REVIEW_URL = "https://gokujan.com/"
MIAI_REVIEW_URL = "https://riichi.miai.moe/"
_ANONYMOUS_NAMES = ["Aさん", "Bさん", "Cさん", "Dさん"]
_ANONYMOUS_NAMES_3P = ["Aさん", "Bさん", "Cさん", ""]
_WINDS_MJAI = ("E", "S", "W", "N")
_HONOR_MJAI = {
    41: "E",
    42: "S",
    43: "W",
    44: "N",
    45: "P",
    46: "F",
    47: "C",
}
_RED_MJAI = {
    51: "5mr",
    52: "5pr",
    53: "5sr",
}


def tenhou_tile_to_mjai(tile: int) -> str:
    """Convert a Tenhou/6 integer tile (11..53) into an MJAI tile string."""
    t = int(tile)
    if t in _RED_MJAI:
        return _RED_MJAI[t]
    if t in _HONOR_MJAI:
        return _HONOR_MJAI[t]
    if 11 <= t <= 19:
        return f"{t - 10}m"
    if 21 <= t <= 29:
        return f"{t - 20}p"
    if 31 <= t <= 39:
        return f"{t - 30}s"
    raise ValueError(f"Unsupported Tenhou tile code for MJAI: {tile!r}")


def _extract_two_digit_tiles(text: str) -> list[int]:
    return [int(m) for m in re.findall(r"\d{2}", text)]


def _parse_tenhou_draw_call(raw: str, actor: int) -> dict[str, Any] | None:
    """Parse a Tenhou/6 draw-list call string (`c`, `p`, `m`) into an MJAI call event."""
    if not isinstance(raw, str):
        return None

    if "c" in raw:
        idx = raw.index("c")
        called = int(raw[idx + 1 : idx + 3])
        rest = _extract_two_digit_tiles(raw[:idx] + raw[idx + 3 :])
        return {
            "type": "chi",
            "actor": actor,
            "target": (actor + 3) % 4,
            "pai": tenhou_tile_to_mjai(called),
            "consumed": [tenhou_tile_to_mjai(t) for t in rest],
        }

    if "p" in raw:
        idx = raw.index("p")
        called = int(raw[idx + 1 : idx + 3])
        rest = _extract_two_digit_tiles(raw[:idx] + raw[idx + 3 :])
        if idx == 0:
            target = (actor + 3) % 4
        elif idx == 2:
            target = (actor + 2) % 4
        else:
            target = (actor + 1) % 4
        return {
            "type": "pon",
            "actor": actor,
            "target": target,
            "pai": tenhou_tile_to_mjai(called),
            "consumed": [tenhou_tile_to_mjai(t) for t in rest],
        }

    if "m" in raw:
        idx = raw.index("m")
        called = int(raw[idx + 1 : idx + 3])
        rest = _extract_two_digit_tiles(raw[:idx] + raw[idx + 3 :])
        if idx == 0:
            target = (actor + 3) % 4
        elif idx == 2:
            target = (actor + 2) % 4
        else:
            target = (actor + 1) % 4
        return {
            "type": "daiminkan",
            "actor": actor,
            "target": target,
            "pai": tenhou_tile_to_mjai(called),
            "consumed": [tenhou_tile_to_mjai(t) for t in rest],
        }

    return None


def _parse_tenhou_self_kan(raw: str, actor: int) -> dict[str, Any] | None:
    """Parse a Tenhou/6 discard-list kan string (`a` ankan or `k` kakan) into an MJAI event."""
    if not isinstance(raw, str):
        return None

    if "a" in raw:
        tiles = _extract_two_digit_tiles(raw.replace("a", ""))
        return {
            "type": "ankan",
            "actor": actor,
            "consumed": [tenhou_tile_to_mjai(t) for t in tiles],
        }

    if "k" in raw:
        idx = raw.index("k")
        added = int(raw[idx + 1 : idx + 3])
        rest = _extract_two_digit_tiles(raw[:idx] + raw[idx + 3 :])
        return {
            "type": "kakan",
            "actor": actor,
            "pai": tenhou_tile_to_mjai(added),
            "consumed": [tenhou_tile_to_mjai(t) for t in rest],
        }

    return None


_SOUTH_RULE_RE = re.compile(r"南喰赤|半荘|南戦|\bSouth\b", re.IGNORECASE)
_EAST_RULE_RE = re.compile(r"東喰赤|東風|東戦|\bEast\b", re.IGNORECASE)
_EN_ROUND_WIND_RE = re.compile(r"prevalent\s*wind|round\s*wind", re.IGNORECASE)


def _to_south_rule_text(text: str) -> str:
    text = text.replace("東喰赤", "南喰赤").replace("東風", "半荘").replace("東戦", "南戦")
    text = re.sub(r"東$", "南", text)
    return re.sub(r"\bEast\b", "South", text)


def is_four_player_east_game(tenhou_payload: dict[str, Any]) -> bool:
    """Return True when the Tenhou/6 payload represents a 4-player East-only (Tonpuusen) match."""
    if not isinstance(tenhou_payload, dict) or detect_player_count(tenhou_payload) != 4:
        return False
    rule = tenhou_payload.get("rule")
    disp = str(rule.get("disp") or "") if isinstance(rule, dict) else ""
    title = tenhou_payload.get("title")
    title0 = ""
    if isinstance(title, list) and title:
        title0 = str(title[0][0] if isinstance(title[0], list) and title[0] else (title[0] or ""))
    combined = f"{disp} {title0}"
    if _SOUTH_RULE_RE.search(combined):
        return False
    return ("東" in disp) or bool(_EAST_RULE_RE.search(combined))


def _has_round_wind_yaku(hand: Any) -> bool:
    if not isinstance(hand, list) or len(hand) <= 16:
        return False
    outcome = hand[16]
    if not isinstance(outcome, list) or not outcome or outcome[0] != "和了":
        return False
    for i in range(1, len(outcome) - 1, 2):
        details = outcome[i + 1]
        if not isinstance(details, list):
            continue
        for yaku in details[4:]:
            if isinstance(yaku, str) and ("場風" in yaku or _EN_ROUND_WIND_RE.search(yaku)):
                return True
    return False


def convert_east_to_south_for_mortal(doc: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    """Convert a 4P East-only Tenhou/6 doc to South round for Mortal (Hanchan-only) review.

    Shifts round numbers by +4 so East 1..4 become South 1..4 (preserving All-Last pressure),
    while keeping hands won with round-wind yaku (`場風`) and any colliding (round, honba)
    hands in their original round to prevent validator errors.
    """
    cloned = copy.deepcopy(doc)
    logs = cloned.get("log") if isinstance(cloned.get("log"), list) else []
    total_rounds = len(logs)
    if not is_four_player_east_game(cloned) or total_rounds == 0:
        return cloned, {
            "applied": False,
            "total_rounds": total_rounds,
            "shifted_count": 0,
            "round_wind_rollback_count": 0,
            "collision_rollback_count": 0,
        }

    rule = cloned.get("rule")
    if isinstance(rule, dict) and isinstance(rule.get("disp"), str):
        rule["disp"] = _to_south_rule_text(rule["disp"])
    title = cloned.get("title")
    if isinstance(title, list) and title:
        if isinstance(title[0], list) and title[0] and isinstance(title[0][0], str):
            title[0][0] = _to_south_rule_text(title[0][0])
        elif isinstance(title[0], str):
            title[0] = _to_south_rule_text(title[0])

    items: list[dict[str, Any]] = []
    for hand in logs:
        if not isinstance(hand, list) or not hand or not isinstance(hand[0], list) or not hand[0]:
            items.append({"hand": hand, "orig_round": 0, "honba": 0, "shifted": False, "reason": "invalid"})
            continue
        orig_round = int(hand[0][0])
        honba = int(hand[0][1]) if len(hand[0]) > 1 else 0
        if not _has_round_wind_yaku(hand):
            hand[0][0] = orig_round + 4
            items.append({"hand": hand, "orig_round": orig_round, "honba": honba, "shifted": True, "reason": ""})
        else:
            items.append({"hand": hand, "orig_round": orig_round, "honba": honba, "shifted": False, "reason": "round_wind"})

    changed = True
    guard = 0
    while changed and guard < 16:
        changed = False
        guard += 1
        fixed_keys = {
            (int(it["hand"][0][0]), it["honba"])
            for it in items
            if not it["shifted"] and it["reason"] != "invalid"
        }
        for it in items:
            if it["shifted"] and (int(it["hand"][0][0]), it["honba"]) in fixed_keys:
                it["hand"][0][0] = it["orig_round"]
                it["shifted"] = False
                it["reason"] = "collision"
                changed = True

    return cloned, {
        "applied": True,
        "total_rounds": total_rounds,
        "shifted_count": sum(1 for it in items if it["shifted"]),
        "round_wind_rollback_count": sum(1 for it in items if it["reason"] == "round_wind"),
        "collision_rollback_count": sum(1 for it in items if it["reason"] == "collision"),
    }


def build_mortal_tenhou_doc(
    tenhou_payload: dict[str, Any],
    *,
    selected_indices: set[int] | None = None,
    anonymous: bool = False,
    east_to_south: bool = False,
) -> dict[str, Any]:
    """Build a `mjai-reviewer` / `mjai.ekyu.moe` / `gokujan.com` compatible Tenhou/6 JSON dict."""
    player_count = detect_player_count(tenhou_payload)
    anon_defaults = _ANONYMOUS_NAMES_3P if player_count == 3 else _ANONYMOUS_NAMES
    raw_names = tenhou_payload.get("name")
    if anonymous or not isinstance(raw_names, list) or len(raw_names) != 4:
        names = list(anon_defaults)
    else:
        names = [normalize_tenhou_name(n) for n in raw_names]
        if player_count == 3:
            names[3] = ""

    src_rule = tenhou_payload.get("rule") if isinstance(tenhou_payload.get("rule"), dict) else {}
    disp = str(src_rule.get("disp") or ("三南喰赤" if player_count == 3 else "四南喰赤"))
    aka_default = int(src_rule.get("aka", 1))
    aka51 = int(src_rule.get("aka51", 0 if player_count == 3 else aka_default))
    aka52 = int(src_rule.get("aka52", aka_default))
    aka53 = int(src_rule.get("aka53", aka_default))

    rule: dict[str, Any] = {"disp": disp}
    if aka51 == aka52 == aka53:
        rule["aka"] = aka51
    rule["aka51"] = aka51
    rule["aka52"] = aka52
    rule["aka53"] = aka53

    title = tenhou_payload.get("title")
    if not isinstance(title, list) or len(title) < 2:
        title = ["ホロじゃん 三人南喰赤", ""] if player_count == 3 else ["ホロじゃん 四人南喰赤", ""]
    else:
        title = [str(title[0]), str(title[1])]

    logs = tenhou_payload.get("log") or []
    filtered_logs = [
        copy.deepcopy(entry)
        for idx, entry in enumerate(logs)
        if selected_indices is None or idx in selected_indices
    ]

    doc: dict[str, Any] = {
        "title": title,
        "name": names,
        "rule": rule,
        "log": filtered_logs,
    }
    if player_count == 3:
        doc["ratingc"] = "PF3"
    if east_to_south:
        doc, _ = convert_east_to_south_for_mortal(doc)
    return doc


def format_mortal_tenhou_json(
    tenhou_payload: dict[str, Any],
    *,
    selected_indices: set[int] | None = None,
    anonymous: bool = False,
    pretty: bool = False,
    east_to_south: bool = False,
) -> str:
    """Serialize a Mortal / `mjai.ekyu.moe` / `gokujan.com` compatible Tenhou/6 JSON string."""
    doc = build_mortal_tenhou_doc(
        tenhou_payload,
        selected_indices=selected_indices,
        anonymous=anonymous,
        east_to_south=east_to_south,
    )
    return json.dumps(
        doc,
        ensure_ascii=False,
        indent=2 if pretty else None,
        separators=None if pretty else (",", ":"),
    )


def build_mortal_tenhou_url(
    tenhou_payload: dict[str, Any],
    *,
    target_seat: int = 0,
    selected_indices: set[int] | None = None,
    anonymous: bool = False,
    ts: int = 0,
) -> str:
    """Build a full-game Tenhou/6 `?tw=<seat>#json=...&tw=<seat>&ts=<ts>` viewer URL."""
    player_count = detect_player_count(tenhou_payload)
    seat = int(target_seat) % player_count
    compact = format_mortal_tenhou_json(
        tenhou_payload,
        selected_indices=selected_indices,
        anonymous=anonymous,
        pretty=False,
    )
    return f"https://tenhou.net/6/?tw={seat}#json={quote(compact, safe='')}&tw={seat}&ts={int(ts)}"


def convert_tenhou_to_mjai(
    tenhou_payload: dict[str, Any],
    *,
    selected_indices: set[int] | None = None,
    east_to_south: bool = False,
) -> list[dict[str, Any]]:
    """Convert a Tenhou/6 payload (4P or 3P Sanma) into an MJAI event stream."""
    source = tenhou_payload
    active_selected = selected_indices
    if east_to_south and is_four_player_east_game(tenhou_payload):
        source = build_mortal_tenhou_doc(
            tenhou_payload,
            selected_indices=selected_indices,
            anonymous=False,
            east_to_south=True,
        )
        active_selected = None
    player_count = detect_player_count(source)
    logs = source.get("log") or []
    events: list[dict[str, Any]] = [{"type": "start_game"}]

    for idx, r in enumerate(logs):
        if active_selected is not None and idx not in active_selected:
            continue

        round_no = int(r[0][0])
        honba = int(r[0][1])
        kyotaku = int(r[0][2])
        scores = [int(x) for x in r[1]]
        dora_list = [int(x) for x in (r[2] or [])]
        uradora_list = [int(x) for x in (r[3] or [])]

        hands = [[tenhou_tile_to_mjai(t) for t in r[4 + p * 3]] for p in range(player_count)]
        if player_count == 3:
            hands.append(["?"] * 13)
        draws = [r[5 + p * 3] for p in range(4)]
        discards = [r[6 + p * 3] for p in range(4)]
        outcome = r[16] if len(r) > 16 and isinstance(r[16], list) else ["不明"]

        bakaze = _WINDS_MJAI[(round_no // 4) % 4]
        kyoku = (round_no % 4) + 1
        oya = round_no % 4
        first_dora = tenhou_tile_to_mjai(dora_list[0]) if dora_list else "1m"

        events.append(
            {
                "type": "start_kyoku",
                "bakaze": bakaze,
                "dora_marker": first_dora,
                "kyoku": kyoku,
                "honba": honba,
                "kyotaku": kyotaku,
                "oya": oya,
                "scores": scores,
                "tehais": hands,
            }
        )

        draw_idx = [0, 0, 0, 0]
        disc_idx = [0, 0, 0, 0]
        dora_idx = 1
        pending_dora = 0
        pending_reach: int | None = None
        actor = oya
        last_draw: str | None = None

        for _step in range(512):
            if draw_idx[actor] >= len(draws[actor]):
                break

            draw_item = draws[actor][draw_idx[actor]]
            draw_idx[actor] += 1

            if isinstance(draw_item, int):
                last_draw = tenhou_tile_to_mjai(draw_item)
                events.append({"type": "tsumo", "actor": actor, "pai": last_draw})
            else:
                call_evt = _parse_tenhou_draw_call(str(draw_item), actor)
                if call_evt is None:
                    break
                events.append(call_evt)
                if call_evt["type"] == "daiminkan":
                    if disc_idx[actor] < len(discards[actor]) and discards[actor][disc_idx[actor]] == 0:
                        disc_idx[actor] += 1
                    pending_dora += 1
                    continue

            if disc_idx[actor] >= len(discards[actor]):
                break

            disc_item = discards[actor][disc_idx[actor]]
            disc_idx[actor] += 1

            if isinstance(disc_item, str) and disc_item.startswith("f"):
                kita_pai = tenhou_tile_to_mjai(int(disc_item[1:]))
                events.append({"type": "nukidora", "actor": actor, "pai": kita_pai})
                while pending_dora > 0 and dora_idx < len(dora_list):
                    events.append({"type": "dora", "dora_marker": tenhou_tile_to_mjai(dora_list[dora_idx])})
                    dora_idx += 1
                    pending_dora -= 1
                continue

            if isinstance(disc_item, str) and ("a" in disc_item or "k" in disc_item):
                kan_evt = _parse_tenhou_self_kan(disc_item, actor)
                if kan_evt is None:
                    break
                events.append(kan_evt)
                if kan_evt["type"] == "ankan":
                    while pending_dora > 0 and dora_idx < len(dora_list):
                        events.append({"type": "dora", "dora_marker": tenhou_tile_to_mjai(dora_list[dora_idx])})
                        dora_idx += 1
                        pending_dora -= 1
                    if dora_idx < len(dora_list):
                        events.append({"type": "dora", "dora_marker": tenhou_tile_to_mjai(dora_list[dora_idx])})
                        dora_idx += 1
                else:
                    while pending_dora > 0 and dora_idx < len(dora_list):
                        events.append({"type": "dora", "dora_marker": tenhou_tile_to_mjai(dora_list[dora_idx])})
                        dora_idx += 1
                        pending_dora -= 1
                    pending_dora = 1
                continue

            is_riichi = isinstance(disc_item, str) and disc_item.startswith("r")
            raw_num = int(disc_item[1:]) if is_riichi else int(disc_item)
            tsumogiri = raw_num == 60
            pai = last_draw if (tsumogiri and last_draw is not None) else tenhou_tile_to_mjai(raw_num)

            if is_riichi:
                events.append({"type": "reach", "actor": actor})
                pending_reach = actor

            events.append(
                {
                    "type": "dahai",
                    "actor": actor,
                    "pai": pai,
                    "tsumogiri": tsumogiri,
                }
            )

            while pending_dora > 0 and dora_idx < len(dora_list):
                events.append({"type": "dora", "dora_marker": tenhou_tile_to_mjai(dora_list[dora_idx])})
                dora_idx += 1
                pending_dora -= 1

            # Check whether another player called this discard (prefer pon/daiminkan over chi).
            caller: int | None = None
            chi_caller: int | None = None
            for offset in range(1, player_count):
                other = (actor + offset) % player_count
                if draw_idx[other] >= len(draws[other]):
                    continue
                nxt = draws[other][draw_idx[other]]
                if not isinstance(nxt, str):
                    continue
                parsed_call = _parse_tenhou_draw_call(nxt, other)
                if parsed_call and parsed_call["target"] == actor and parsed_call["pai"] == pai:
                    if parsed_call["type"] in ("pon", "daiminkan"):
                        caller = other
                        break
                    if parsed_call["type"] == "chi" and chi_caller is None:
                        chi_caller = other

            if caller is None:
                caller = chi_caller

            if caller is not None:
                if pending_reach is not None:
                    events.append({"type": "reach_accepted", "actor": pending_reach})
                    pending_reach = None
                actor = caller
                continue

            next_actor = (actor + 1) % player_count
            if draw_idx[next_actor] < len(draws[next_actor]):
                if pending_reach is not None:
                    events.append({"type": "reach_accepted", "actor": pending_reach})
                    pending_reach = None
                actor = next_actor
            else:
                if pending_reach is not None:
                    ronned_on_riichi = False
                    if outcome and outcome[0] == "和了":
                        for i in range(1, len(outcome) - 1, 2):
                            detail = outcome[i + 1]
                            if (
                                isinstance(detail, list)
                                and len(detail) >= 2
                                and int(detail[1]) == pending_reach
                                and int(detail[0]) != pending_reach
                            ):
                                ronned_on_riichi = True
                                break
                    if not ronned_on_riichi:
                        events.append({"type": "reach_accepted", "actor": pending_reach})
                    pending_reach = None
                break

        if outcome and outcome[0] == "和了":
            ura_mjai = [tenhou_tile_to_mjai(t) for t in uradora_list[:dora_idx]]
            for i in range(1, len(outcome) - 1, 2):
                deltas = [int(x) for x in outcome[i]] if isinstance(outcome[i], list) else [0, 0, 0, 0]
                detail = outcome[i + 1] if isinstance(outcome[i + 1], list) else []
                if len(detail) >= 2:
                    hora_evt: dict[str, Any] = {
                        "type": "hora",
                        "actor": int(detail[0]),
                        "target": int(detail[1]),
                        "deltas": deltas,
                    }
                    if ura_mjai:
                        hora_evt["ura_markers"] = ura_mjai
                    events.append(hora_evt)
        else:
            deltas = (
                [int(x) for x in outcome[1]]
                if len(outcome) >= 2 and isinstance(outcome[1], list) and len(outcome[1]) == 4
                else [0, 0, 0, 0]
            )
            events.append({"type": "ryukyoku", "deltas": deltas})

        events.append({"type": "end_kyoku"})

    events.append({"type": "end_game"})
    return events


def format_mjai_jsonl(
    tenhou_payload: dict[str, Any],
    *,
    selected_indices: set[int] | None = None,
    east_to_south: bool = False,
) -> str:
    """Serialize MJAI events as newline-delimited JSON (`.mjson`)."""
    events = convert_tenhou_to_mjai(
        tenhou_payload,
        selected_indices=selected_indices,
        east_to_south=east_to_south,
    )
    return "\n".join(json.dumps(evt, ensure_ascii=False, separators=(",", ":")) for evt in events)


_ABORTIVE_REASON_MJAI = {
    "九種九牌": "kyushukyuhai",
    "四風連打": "sufonrenta",
    "四家立直": "suchareach",
    "四槓散了": "sukaikan",
    "三家和了": "sanchaho",
}
_DOUBLE_YAKUMAN_NAMES = (
    "国士無双十三面待ち",
    "国士無双十三面",
    "大四喜",
    "四暗刻単騎",
    "純正九蓮宝燈",
)
_HAN_YAKU_RE = re.compile(r"\((\d+)飜\)")
_MJAI_BASE_RED = {"5mr": "5m", "5pr": "5p", "5sr": "5s"}
_MJAI_HONORS = ("E", "S", "W", "N", "P", "F", "C")


def _base_mjai_tile(tile: str) -> str:
    return _MJAI_BASE_RED.get(tile, tile)


def _pick_unseen_mjai_tile(used_counts: dict[str, int], player_count: int) -> str | None:
    if player_count == 3:
        pool = ["1m", "9m"] + [f"{n}p" for n in range(1, 10)] + [f"{n}s" for n in range(1, 10)] + list(_MJAI_HONORS)
    else:
        pool = (
            [f"{n}m" for n in range(1, 10)]
            + [f"{n}p" for n in range(1, 10)]
            + [f"{n}s" for n in range(1, 10)]
            + list(_MJAI_HONORS)
        )
    non_fives = [t for t in pool if t not in ("5m", "5p", "5s") and used_counts.get(t, 0) < 4]
    if non_fives:
        non_fives.sort(key=lambda t: used_counts.get(t, 0))
        picked = non_fives[0]
        used_counts[picked] = used_counts.get(picked, 0) + 1
        return picked
    fives = [t for t in ("5m", "5p", "5s") if t in pool and used_counts.get(t, 0) < 3]
    if fives:
        fives.sort(key=lambda t: used_counts.get(t, 0))
        picked = fives[0]
        used_counts[picked] = used_counts.get(picked, 0) + 1
        return picked
    return None


def _is_kiriage_mangan_win(
    detail: list[Any],
    hule_meta: dict[str, Any] | None,
    *,
    is_tsumo: bool,
) -> bool:
    if hule_meta is not None:
        fu = int(hule_meta.get("fu") or 0)
        han = int(hule_meta.get("han") or 0)
        mt = int(hule_meta.get("manguantype") or 0)
        if mt == 1 and ((han == 4 and fu == 30) or (han == 3 and fu == 60)):
            return True
        return False
    # Fallback when raw .rec round_meta is absent (Tenhou/6 JSON only)
    if len(detail) < 4 or not isinstance(detail[3], str) or not detail[3].startswith("満貫"):
        return False
    yaku_entries = [str(y) for y in detail[4:] if isinstance(y, str)]
    total_han = 0
    for y in yaku_entries:
        m = _HAN_YAKU_RE.search(y)
        if m:
            total_han += int(m.group(1))
    if total_han == 4:
        has_pinfu = any(y.startswith("平和(") for y in yaku_entries)
        if has_pinfu and not is_tsumo:
            return True
    return False


def _kiriage_delta_adjustment(
    *,
    winner: int,
    payer: int,
    oya: int,
    player_count: int,
) -> list[int]:
    """Return per-seat delta adjustment converting HoloMahjong Mangan (base=2000) to Tenhou (base=1920)."""
    adj = [0] * player_count
    is_tsumo = winner == payer
    is_dealer = winner == oya
    if not is_tsumo:
        diff = 400 if is_dealer else 300
        adj[winner] -= diff
        adj[payer] += diff
    elif is_dealer:
        for s in range(player_count):
            if s != winner:
                adj[s] += 100
                adj[winner] -= 100
    else:
        adj[oya] += 100
        adj[winner] -= 100
    return adj


def _double_yakuman_diff(detail: list[Any], hule_meta: dict[str, Any] | None) -> int:
    """Return extra yakuman multiplier paid by HoloMahjong beyond Tenhou's 1x-per-yaku rule."""
    if hule_meta is not None:
        holo_mult = int(hule_meta.get("damanguan") or 0)
        tenhou_mult = int(hule_meta.get("yakuman_yaku_count") or 0)
        if holo_mult > tenhou_mult >= 1:
            return holo_mult - tenhou_mult
        return 0
    if len(detail) < 4 or not isinstance(detail[3], str) or not detail[3].startswith("役満"):
        return 0
    yaku_entries = [str(y) for y in detail[4:] if isinstance(y, str)]
    extra = 0
    for y in yaku_entries:
        if any(y.startswith(name) for name in _DOUBLE_YAKUMAN_NAMES):
            extra += 1
    if extra == 0:
        return 0
    # Verify actual score paid indicates >1x yakuman
    score_desc = detail[3]
    is_double_paid = any(tok in score_desc for tok in ("64000", "96000", "32000", "16000-32000", "32000点∀"))
    return extra if is_double_paid else 0


def _yakuman_delta_adjustment(
    *,
    diff_mult: int,
    winner: int,
    payer: int,
    liable: int,
    oya: int,
    player_count: int,
) -> list[int]:
    adj = [0] * player_count
    is_tsumo = winner == payer
    is_dealer = winner == oya
    has_pao = liable != winner and 0 <= liable < player_count
    if not is_tsumo:
        pts = (48000 if is_dealer else 32000) * diff_mult
        adj[winner] -= pts
        if has_pao and liable != payer:
            half = pts // 2
            adj[payer] += half
            adj[liable] += pts - half
        else:
            adj[payer] += pts
    elif is_dealer:
        each = 16000 * diff_mult
        total = each * (player_count - 1)
        adj[winner] -= total
        if has_pao:
            adj[liable] += total
        else:
            for s in range(player_count):
                if s != winner:
                    adj[s] += each
    else:
        dealer_pay = 16000 * diff_mult
        child_pay = 8000 * diff_mult
        total = dealer_pay + child_pay * (player_count - 2)
        adj[winner] -= total
        if has_pao:
            adj[liable] += total
        else:
            for s in range(player_count):
                if s != winner:
                    adj[s] += dealer_pay if s == oya else child_pay
    return adj


def _tenhou_progression_next(
    *,
    eps_round: int,
    honba: int,
    kyotaku: int,
    scores: list[int],
    round_net_deltas: list[int],
    riichi_count: int,
    dealer_outcome: str,
    win_like: bool,
    player_count: int,
) -> dict[str, Any]:
    """Compute exact Tenhou Hanchan Progression.next state (matching Epsilon ReplayDriver)."""
    return_points = 40000 if player_count == 3 else 30000
    last_round = 2 * player_count - 1
    final_round = 3 * player_count - 1
    oya = eps_round % player_count

    judged = [scores[s] + round_net_deltas[s] for s in range(player_count)]
    next_kyotaku = 0 if win_like else (kyotaku + riichi_count)

    if any(sc < 0 for sc in judged):
        game_over = True
    elif eps_round < last_round:
        game_over = False
    else:
        top_seat = max(range(player_count), key=lambda s: (judged[s], -s))
        reached = judged[top_seat] >= return_points
        if dealer_outcome == "PASSES":
            game_over = reached or (eps_round == final_round)
        elif dealer_outcome == "CONTINUES":
            game_over = reached and (top_seat == oya)
        else:
            game_over = False

    if game_over:
        next_round = eps_round
        next_honba = honba
    elif dealer_outcome == "PASSES":
        next_round = eps_round + 1
        next_honba = 0 if win_like else (honba + 1)
    else:
        next_round = eps_round
        next_honba = honba + 1

    return {
        "eps_round": next_round,
        "honba": next_honba,
        "kyotaku": next_kyotaku,
        "scores": judged,
        "game_over": game_over,
    }


def _build_synthetic_bridge_round(
    *,
    eps_round: int,
    honba: int,
    kyotaku: int,
    scores: list[int],
    target_scores: list[int],
    player_count: int,
) -> tuple[list[dict[str, Any]], list[int]]:
    """Build a minimal 1-turn non-dealer Pinfu Ron (1,000 pts) bridge round to advance dealer."""
    bakaze = _WINDS_MJAI[min(3, max(0, eps_round) // player_count)]
    kyoku = (max(0, eps_round) % player_count) + 1
    oya = max(0, eps_round) % player_count

    pay = 1000 + max(0, honba) * (100 * (player_count - 1))
    eligible_losers = [s for s in range(player_count) if scores[s] >= pay]
    if not eligible_losers:
        eligible_losers = [max(range(player_count), key=lambda s: scores[s])]
    loser = min(eligible_losers, key=lambda s: (target_scores[s] - scores[s], -scores[s]))

    eligible_winners = [s for s in range(player_count) if s != oya and s != loser]
    if not eligible_winners:
        loser = oya
        eligible_winners = [s for s in range(player_count) if s != oya]
    winner = max(eligible_winners, key=lambda s: (target_scores[s] - scores[s], -scores[s]))

    winner_hand = ["1p", "2p", "3p", "7p", "8p", "9p", "2s", "3s", "4s", "6s", "7s", "9s", "9s"]
    loser_hand = ["8s", "1p", "1p", "2p", "2p", "3p", "3p", "4p", "4p", "6p", "6p", "7p", "7p"]
    filler_hands = [
        ["1s", "1s", "5s", "5s", "E", "E", "S", "S", "W", "W", "N", "N", "P"],
        ["8p", "8p", "9p", "9p", "9m", "9m", "F", "F", "C", "C", "1m", "1m", "P"],
    ]
    tehais: list[list[str]] = [[] for _ in range(player_count)]
    tehais[winner] = list(winner_hand)
    tehais[loser] = list(loser_hand)
    fi = 0
    for s in range(player_count):
        if s not in (winner, loser):
            tehais[s] = list(filler_hands[fi])
            fi += 1

    evts: list[dict[str, Any]] = [
        {
            "type": "start_kyoku",
            "bakaze": bakaze,
            "dora_marker": "1m",
            "kyoku": kyoku,
            "honba": max(0, honba),
            "kyotaku": max(0, kyotaku),
            "oya": oya,
            "scores": [int(x) for x in scores],
            "tehais": tehais,
        }
    ]
    draw_pool = ["5p", "5p", "5p", "5pr"]
    cur = oya
    for step_i in range(player_count):
        dtile = draw_pool[step_i]
        evts.append({"type": "tsumo", "actor": cur, "pai": dtile})
        if cur == loser:
            evts.append({"type": "dahai", "actor": loser, "pai": "8s", "tsumogiri": False})
            break
        evts.append({"type": "dahai", "actor": cur, "pai": dtile, "tsumogiri": True})
        cur = (cur + 1) % player_count

    deltas = [0] * player_count
    deltas[winner] = pay + max(0, kyotaku) * 1000
    deltas[loser] = -pay
    evts.append({"type": "hora", "actor": winner, "target": loser, "deltas": deltas})
    evts.append({"type": "end_kyoku"})
    post_scores = [scores[s] + deltas[s] for s in range(player_count)]
    return evts, post_scores


def _build_synthetic_closing_bust_round(
    *,
    eps_round: int,
    honba: int,
    kyotaku: int,
    scores: list[int],
    player_count: int,
) -> list[dict[str, Any]]:
    """Build a minimal 1-turn Yakuman Ron (bust/tobi) closing round for Epsilon Hanchan validation."""
    bakaze = _WINDS_MJAI[min(3, max(0, eps_round) // player_count)]
    kyoku = (max(0, eps_round) % player_count) + 1
    oya = max(0, eps_round) % player_count

    honba_pts = max(0, honba) * (100 * (player_count - 1))
    min_seat = min(range(player_count), key=lambda s: scores[s])

    if min_seat != oya and scores[min_seat] < 48000 + honba_pts:
        # 1x Yakuman (Daisangen) Dealer Ron = 48,000
        winner, loser, base_pts = oya, min_seat, 48000
        win_tile = "8s"
        winner_hand = ["P", "P", "P", "F", "F", "F", "C", "C", "C", "2s", "3s", "4s", "8s"]
        loser_hand = ["8s", "1p", "1p", "2p", "2p", "3p", "3p", "4p", "4p", "6p", "6p", "7p", "7p"]
        filler_hands = [
            ["1s", "1s", "5s", "5s", "6s", "6s", "7s", "7s", "9s", "9s", "E", "E", "S"],
            ["8p", "8p", "9p", "9p", "9m", "9m", "W", "W", "N", "N", "1m", "1m", "S"],
        ]
    else:
        # 3x Yakuman (Tsuuiisou + Daisangen + Suuankou Tanki) Ron = 96,000 child / 144,000 dealer
        loser = min_seat
        winner = next(s for s in range(player_count) if s != loser)
        base_pts = 144000 if winner == oya else 96000
        win_tile = "S"
        winner_hand = ["P", "P", "P", "F", "F", "F", "C", "C", "C", "E", "E", "E", "S"]
        loser_hand = ["S", "1p", "1p", "2p", "2p", "3p", "3p", "4p", "4p", "6p", "6p", "7p", "7p"]
        filler_hands = [
            ["1s", "1s", "2s", "2s", "3s", "3s", "4s", "4s", "6s", "6s", "7s", "7s", "W"],
            ["8p", "8p", "9p", "9p", "9m", "9m", "8s", "8s", "9s", "9s", "1m", "1m", "W"],
        ]

    tehais: list[list[str]] = [[] for _ in range(player_count)]
    tehais[winner] = list(winner_hand)
    tehais[loser] = list(loser_hand)
    fi = 0
    for s in range(player_count):
        if s not in (winner, loser):
            tehais[s] = list(filler_hands[fi])
            fi += 1

    evts: list[dict[str, Any]] = [
        {
            "type": "start_kyoku",
            "bakaze": bakaze,
            "dora_marker": "1m",
            "kyoku": kyoku,
            "honba": max(0, honba),
            "kyotaku": max(0, kyotaku),
            "oya": oya,
            "scores": [int(x) for x in scores],
            "tehais": tehais,
        }
    ]
    draw_pool = ["5p", "5p", "5p", "5pr"]
    cur = oya
    for step_i in range(player_count):
        dtile = draw_pool[step_i]
        evts.append({"type": "tsumo", "actor": cur, "pai": dtile})
        if cur == loser:
            evts.append({"type": "dahai", "actor": loser, "pai": win_tile, "tsumogiri": False})
            break
        evts.append({"type": "dahai", "actor": cur, "pai": dtile, "tsumogiri": True})
        cur = (cur + 1) % player_count

    deltas = [0] * player_count
    deltas[winner] = base_pts + honba_pts + max(0, kyotaku) * 1000
    deltas[loser] = -(base_pts + honba_pts)
    evts.append({"type": "hora", "actor": winner, "target": loser, "deltas": deltas})
    evts.append({"type": "end_kyoku"})
    return evts


def convert_tenhou_to_epsilon_mjai(
    tenhou_payload: dict[str, Any],
    *,
    selected_indices: set[int] | None = None,
    anonymous: bool = False,
    round_meta: list[dict[str, Any]] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Convert a Tenhou/6 payload (4P or 3P, East or South) into Epsilon AI Reviewer MJAI events.

    Handles all requirements of upstream KoutaChan/Epsilon `epsilon-reviewer`:
      - `start_game.names` with exact seat count (3 for 3P, 4 for 4P)
      - 3P Sanma native 3-seat arrays (`scores`, `tehais`, `deltas`) and `kita` event type
      - Kan dora ordering before `kita` replacement draws & `ura_markers` capped to revealed doras
      - Deterministic HoloMahjong -> Tenhou rule reconciliation:
        Kiriage Mangan (4h30f / 3h60f), single-yaku Double Yakuman, 4-Kan abort timing,
        Nagashi Mangan settlement, 4P Triple Ron abort, and synthetic closing round for
        East-only / early-ending games.
    """
    player_count = detect_player_count(tenhou_payload)
    starting_total = 105000 if player_count == 3 else 100000

    anon_defaults = _ANONYMOUS_NAMES[:player_count]
    raw_names = tenhou_payload.get("name")
    if anonymous or not isinstance(raw_names, list) or len(raw_names) < player_count:
        names = list(anon_defaults)
    else:
        names = [normalize_tenhou_name(n) for n in raw_names[:player_count]]

    events: list[dict[str, Any]] = [{"type": "start_game", "names": names}]
    logs = tenhou_payload.get("log") or []

    stats: dict[str, Any] = {
        "player_count": player_count,
        "kiriage_count": 0,
        "double_yakuman_count": 0,
        "four_kans_healed_count": 0,
        "nagashi_adjusted_count": 0,
        "triple_ron_converted_count": 0,
        "bridge_round_count": 0,
        "closing_round_appended": False,
    }

    cumulative_shift = [0] * player_count
    honba_diff = 0
    kyotaku_diff = 0
    prev_expected: dict[str, Any] | None = None

    for idx, r in enumerate(logs):
        if selected_indices is not None and idx not in selected_indices:
            continue

        rmeta = round_meta[idx] if (round_meta is not None and idx < len(round_meta)) else None
        hules_meta = (rmeta.get("hules") if isinstance(rmeta, dict) else None) or []
        pingju_meta = rmeta.get("pingju") if isinstance(rmeta, dict) else None

        round_no = int(r[0][0])
        bakaze_idx = (round_no // 4) % 4
        kyoku = (round_no % 4) + 1
        oya = round_no % 4
        eps_round = bakaze_idx * player_count + (kyoku - 1)

        honba = max(0, int(r[0][1]) + honba_diff)
        raw_scores = [int(x) for x in r[1][:player_count]]
        scores = [raw_scores[s] + cumulative_shift[s] for s in range(player_count)]
        kyotaku = max(0, int(r[0][2]) + kyotaku_diff)
        rem = starting_total - sum(scores)
        if rem >= 0 and rem % 1000 == 0:
            kyotaku = rem // 1000

        # Reconcile round transition if previous round had a Nagashi Mangan / Triple Ron divergence
        if prev_expected is not None and not prev_expected["game_over"]:
            if eps_round == prev_expected["eps_round"] + 1 and int(r[0][1]) == 0 and prev_expected["eps_round"] < eps_round:
                # Previous round in Tenhou expected renchan while HoloMahjong advanced dealer
                bridge_evts, post_scores = _build_synthetic_bridge_round(
                    eps_round=prev_expected["eps_round"],
                    honba=prev_expected["honba"],
                    kyotaku=prev_expected["kyotaku"],
                    scores=prev_expected["scores"],
                    target_scores=scores,
                    player_count=player_count,
                )
                events.extend(bridge_evts)
                stats["bridge_round_count"] += 1
                cumulative_shift = [post_scores[s] - raw_scores[s] for s in range(player_count)]
                scores = list(post_scores)
                honba_diff = 0
                kyotaku_diff = 0
                honba = 0
                kyotaku = 0
            elif eps_round == prev_expected["eps_round"]:
                if (
                    honba != prev_expected["honba"]
                    or scores != prev_expected["scores"]
                    or kyotaku != prev_expected["kyotaku"]
                ):
                    honba_diff += prev_expected["honba"] - honba
                    kyotaku_diff += prev_expected["kyotaku"] - kyotaku
                    cumulative_shift = [
                        prev_expected["scores"][s] - raw_scores[s] for s in range(player_count)
                    ]
                    honba = prev_expected["honba"]
                    kyotaku = prev_expected["kyotaku"]
                    scores = list(prev_expected["scores"])

        dora_list = [int(x) for x in (r[2] or [])]
        uradora_list = [int(x) for x in (r[3] or [])]
        hands = [[tenhou_tile_to_mjai(t) for t in r[4 + p * 3]] for p in range(player_count)]
        draws = [r[5 + p * 3] for p in range(4)]
        discards = [r[6 + p * 3] for p in range(4)]
        outcome = r[16] if len(r) > 16 and isinstance(r[16], list) else ["不明"]

        bakaze = _WINDS_MJAI[bakaze_idx]
        first_dora = tenhou_tile_to_mjai(dora_list[0]) if dora_list else "1m"

        used_counts: dict[str, int] = {}
        bt_d0 = _base_mjai_tile(first_dora)
        used_counts[bt_d0] = used_counts.get(bt_d0, 0) + 1
        for h in hands:
            for tile_s in h:
                bt = _base_mjai_tile(tile_s)
                used_counts[bt] = used_counts.get(bt, 0) + 1

        events.append(
            {
                "type": "start_kyoku",
                "bakaze": bakaze,
                "dora_marker": first_dora,
                "kyoku": kyoku,
                "honba": honba,
                "kyotaku": kyotaku,
                "oya": oya,
                "scores": scores,
                "tehais": hands,
            }
        )

        draw_idx = [0, 0, 0, 0]
        disc_idx = [0, 0, 0, 0]
        dora_idx = 1
        revealed_dora_count = 1
        pending_dora = 0
        pending_reach: int | None = None
        riichi_actors: set[int] = set()
        actor = oya
        last_draw: str | None = None
        last_action_type: str | None = None
        last_action_actor: int | None = None

        def _emit_dora_from_list() -> bool:
            nonlocal dora_idx, revealed_dora_count
            if dora_idx < len(dora_list):
                dm = tenhou_tile_to_mjai(dora_list[dora_idx])
                dora_idx += 1
                revealed_dora_count += 1
                bt_m = _base_mjai_tile(dm)
                used_counts[bt_m] = used_counts.get(bt_m, 0) + 1
                events.append({"type": "dora", "dora_marker": dm})
                return True
            return False

        for _step in range(512):
            if draw_idx[actor] >= len(draws[actor]):
                break

            draw_item = draws[actor][draw_idx[actor]]
            draw_idx[actor] += 1

            if isinstance(draw_item, int):
                last_draw = tenhou_tile_to_mjai(draw_item)
                bt_dr = _base_mjai_tile(last_draw)
                used_counts[bt_dr] = used_counts.get(bt_dr, 0) + 1
                events.append({"type": "tsumo", "actor": actor, "pai": last_draw})
                last_action_type = "tsumo"
                last_action_actor = actor
            else:
                call_evt = _parse_tenhou_draw_call(str(draw_item), actor)
                if call_evt is None:
                    break
                events.append(call_evt)
                last_action_type = call_evt["type"]
                last_action_actor = actor
                if call_evt["type"] == "daiminkan":
                    if disc_idx[actor] < len(discards[actor]) and discards[actor][disc_idx[actor]] == 0:
                        disc_idx[actor] += 1
                    pending_dora += 1
                    continue

            if disc_idx[actor] >= len(discards[actor]):
                break

            disc_item = discards[actor][disc_idx[actor]]
            disc_idx[actor] += 1

            if isinstance(disc_item, str) and disc_item.startswith("f"):
                kita_pai = tenhou_tile_to_mjai(int(disc_item[1:]))
                events.append({"type": "kita", "actor": actor, "pai": kita_pai})
                last_action_type = "kita"
                last_action_actor = actor
                while pending_dora > 0 and dora_idx < len(dora_list):
                    _emit_dora_from_list()
                    pending_dora -= 1
                continue

            if isinstance(disc_item, str) and ("a" in disc_item or "k" in disc_item):
                kan_evt = _parse_tenhou_self_kan(disc_item, actor)
                if kan_evt is None:
                    break
                events.append(kan_evt)
                last_action_type = kan_evt["type"]
                last_action_actor = actor
                if kan_evt["type"] == "ankan":
                    while pending_dora > 0 and dora_idx < len(dora_list):
                        _emit_dora_from_list()
                        pending_dora -= 1
                    _emit_dora_from_list()
                else:
                    while pending_dora > 0 and dora_idx < len(dora_list):
                        _emit_dora_from_list()
                        pending_dora -= 1
                    pending_dora = 1
                continue

            is_riichi = isinstance(disc_item, str) and disc_item.startswith("r")
            raw_num = int(disc_item[1:]) if is_riichi else int(disc_item)
            tsumogiri = raw_num == 60
            pai = last_draw if (tsumogiri and last_draw is not None) else tenhou_tile_to_mjai(raw_num)

            if is_riichi:
                events.append({"type": "reach", "actor": actor})
                pending_reach = actor

            events.append({"type": "dahai", "actor": actor, "pai": pai, "tsumogiri": tsumogiri})
            last_action_type = "dahai"
            last_action_actor = actor

            while pending_dora > 0 and dora_idx < len(dora_list):
                _emit_dora_from_list()
                pending_dora -= 1

            caller: int | None = None
            chi_caller: int | None = None
            for offset in range(1, player_count):
                other = (actor + offset) % player_count
                if draw_idx[other] >= len(draws[other]):
                    continue
                nxt = draws[other][draw_idx[other]]
                if not isinstance(nxt, str):
                    continue
                parsed_call = _parse_tenhou_draw_call(nxt, other)
                if parsed_call and parsed_call["target"] == actor and parsed_call["pai"] == pai:
                    if parsed_call["type"] in ("pon", "daiminkan"):
                        caller = other
                        break
                    if parsed_call["type"] == "chi" and chi_caller is None:
                        chi_caller = other

            if caller is None:
                caller = chi_caller

            if caller is not None:
                if pending_reach is not None:
                    events.append({"type": "reach_accepted", "actor": pending_reach})
                    riichi_actors.add(pending_reach)
                    pending_reach = None
                actor = caller
                continue

            next_actor = (actor + 1) % player_count
            if draw_idx[next_actor] < len(draws[next_actor]):
                if pending_reach is not None:
                    events.append({"type": "reach_accepted", "actor": pending_reach})
                    riichi_actors.add(pending_reach)
                    pending_reach = None
                actor = next_actor
            else:
                if pending_reach is not None:
                    ronned_on_riichi = False
                    if outcome and outcome[0] == "和了":
                        for i in range(1, len(outcome) - 1, 2):
                            detail = outcome[i + 1]
                            if (
                                isinstance(detail, list)
                                and len(detail) >= 2
                                and int(detail[1]) == pending_reach
                                and int(detail[0]) != pending_reach
                            ):
                                ronned_on_riichi = True
                                break
                    if not ronned_on_riichi:
                        events.append({"type": "reach_accepted", "actor": pending_reach})
                        riichi_actors.add(pending_reach)
                    pending_reach = None
                break

        # Heal 4-Kan abort timing: HoloMahjong aborts immediately after 4th Kan,
        # whereas Tenhou/Epsilon requires the rinshan tsumo + dahai before 四槓散了.
        if (
            outcome
            and outcome[0] == "四槓散了"
            and last_action_type in ("ankan", "kakan", "daiminkan")
            and last_action_actor is not None
        ):
            if last_action_type == "ankan" and events[-1].get("type") != "dora" and revealed_dora_count < 5:
                syn_dora = _pick_unseen_mjai_tile(used_counts, player_count)
                if syn_dora:
                    events.append({"type": "dora", "dora_marker": syn_dora})
                    revealed_dora_count += 1
            syn_rinshan = _pick_unseen_mjai_tile(used_counts, player_count)
            if syn_rinshan:
                events.append({"type": "tsumo", "actor": last_action_actor, "pai": syn_rinshan})
                events.append(
                    {
                        "type": "dahai",
                        "actor": last_action_actor,
                        "pai": syn_rinshan,
                        "tsumogiri": True,
                    }
                )
                while pending_dora > 0 and revealed_dora_count < 5:
                    if not _emit_dora_from_list():
                        syn_d = _pick_unseen_mjai_tile(used_counts, player_count)
                        if syn_d:
                            events.append({"type": "dora", "dora_marker": syn_d})
                            revealed_dora_count += 1
                    pending_dora -= 1
                stats["four_kans_healed_count"] += 1

        # Emit round outcome with HoloMahjong -> Tenhou scoring reconciliation
        win_like = False
        dealer_outcome = "PASSES"
        round_net_deltas = [0] * player_count

        if outcome and outcome[0] == "和了":
            win_pairs: list[tuple[list[int], list[Any]]] = []
            for i in range(1, len(outcome) - 1, 2):
                d_arr = (
                    [int(x) for x in outcome[i][:player_count]]
                    if isinstance(outcome[i], list) and len(outcome[i]) >= player_count
                    else [0] * player_count
                )
                det = outcome[i + 1] if isinstance(outcome[i + 1], list) else []
                if len(det) >= 2:
                    win_pairs.append((d_arr, det))

            if player_count == 4 and len(win_pairs) >= 3:
                # 4P Triple Ron -> Tenhou AbortiveDraw.TRIPLE_RON (sanchaho)
                holo_sum = [sum(wp[0][s] for wp in win_pairs) for s in range(player_count)]
                for s in range(player_count):
                    cumulative_shift[s] -= holo_sum[s]
                kyotaku_diff += kyotaku + len(riichi_actors)
                if not any(int(wp[1][0]) == oya for wp in win_pairs):
                    honba_diff = honba + 1
                events.append({"type": "ryukyoku", "reason": "sanchaho", "deltas": [0] * player_count})
                stats["triple_ron_converted_count"] += 1
                dealer_outcome = "ABORTIVE"
                win_like = False
                round_net_deltas = [-(1000 if s in riichi_actors else 0) for s in range(player_count)]
            else:
                ura_mjai = [tenhou_tile_to_mjai(t) for t in uradora_list[:revealed_dora_count]]
                winners: list[int] = []
                total_hora_deltas = [0] * player_count

                for w_idx, (d_arr, det) in enumerate(win_pairs):
                    winner = int(det[0])
                    payer = int(det[1])
                    liable = int(det[2]) if len(det) >= 3 else winner
                    is_tsumo = winner == payer
                    winners.append(winner)
                    hmeta = hules_meta[w_idx] if w_idx < len(hules_meta) else None

                    if _is_kiriage_mangan_win(det, hmeta, is_tsumo=is_tsumo):
                        adj = _kiriage_delta_adjustment(
                            winner=winner, payer=payer, oya=oya, player_count=player_count
                        )
                        for s in range(player_count):
                            d_arr[s] += adj[s]
                            cumulative_shift[s] += adj[s]
                        stats["kiriage_count"] += 1

                    yk_diff = _double_yakuman_diff(det, hmeta)
                    if yk_diff > 0:
                        adj = _yakuman_delta_adjustment(
                            diff_mult=yk_diff,
                            winner=winner,
                            payer=payer,
                            liable=liable,
                            oya=oya,
                            player_count=player_count,
                        )
                        for s in range(player_count):
                            d_arr[s] += adj[s]
                            cumulative_shift[s] += adj[s]
                        stats["double_yakuman_count"] += 1

                    if w_idx == 0:
                        if kyotaku_diff != 0:
                            d_arr[winner] += kyotaku_diff * 1000
                            cumulative_shift[winner] += kyotaku_diff * 1000
                            kyotaku_diff = 0
                        if honba_diff != 0:
                            if not is_tsumo:
                                h_adj = honba_diff * 100 * (player_count - 1)
                                d_arr[winner] += h_adj
                                d_arr[payer] -= h_adj
                                cumulative_shift[winner] += h_adj
                                cumulative_shift[payer] -= h_adj
                            else:
                                for s in range(player_count):
                                    if s != winner:
                                        d_arr[s] -= honba_diff * 100
                                        d_arr[winner] += honba_diff * 100
                                        cumulative_shift[s] -= honba_diff * 100
                                        cumulative_shift[winner] += honba_diff * 100
                            if winner != oya:
                                honba_diff = 0

                    hora_evt: dict[str, Any] = {
                        "type": "hora",
                        "actor": winner,
                        "target": payer,
                        "deltas": d_arr,
                    }
                    if ura_mjai:
                        hora_evt["ura_markers"] = ura_mjai
                    events.append(hora_evt)
                    for s in range(player_count):
                        total_hora_deltas[s] += d_arr[s]

                win_like = True
                dealer_outcome = "CONTINUES" if any(w == oya for w in winners) else "PASSES"
                round_net_deltas = [
                    total_hora_deltas[s] - (1000 if s in riichi_actors else 0)
                    for s in range(player_count)
                ]
        else:
            kind_str = str(outcome[0]) if outcome else "不明"
            if kind_str in _ABORTIVE_REASON_MJAI:
                events.append(
                    {
                        "type": "ryukyoku",
                        "reason": _ABORTIVE_REASON_MJAI[kind_str],
                        "deltas": [0] * player_count,
                    }
                )
                dealer_outcome = "ABORTIVE"
                win_like = False
                round_net_deltas = [-(1000 if s in riichi_actors else 0) for s in range(player_count)]
            elif kind_str == "流し満貫":
                holo_deltas = (
                    [int(x) for x in outcome[1][:player_count]]
                    if len(outcome) >= 2 and isinstance(outcome[1], list) and len(outcome[1]) >= player_count
                    else [0] * player_count
                )
                nagashi_winners = [s for s in range(player_count) if holo_deltas[s] >= 4000]
                tenhou_deltas = [0] * player_count
                for w in nagashi_winners:
                    if w == oya:
                        for s in range(player_count):
                            if s != w:
                                tenhou_deltas[s] -= 4000
                                tenhou_deltas[w] += 4000
                    else:
                        for s in range(player_count):
                            if s != w:
                                pay_amt = 4000 if s == oya else 2000
                                tenhou_deltas[s] -= pay_amt
                                tenhou_deltas[w] += pay_amt
                for s in range(player_count):
                    cumulative_shift[s] += tenhou_deltas[s] - holo_deltas[s]
                kyotaku_diff += kyotaku + len(riichi_actors)
                if oya not in nagashi_winners:
                    honba_diff = honba + 1
                events.append({"type": "ryukyoku", "deltas": tenhou_deltas})
                stats["nagashi_adjusted_count"] += 1
                tenpais_arr = pingju_meta.get("tenpais") if isinstance(pingju_meta, dict) else None
                dealer_tenpai = bool(tenpais_arr[oya]) if (isinstance(tenpais_arr, list) and oya < len(tenpais_arr)) else (oya in nagashi_winners)
                dealer_outcome = "CONTINUES" if dealer_tenpai else "PASSES"
                win_like = False
                round_net_deltas = [
                    tenhou_deltas[s] - (1000 if s in riichi_actors else 0)
                    for s in range(player_count)
                ]
            else:
                deltas = (
                    [int(x) for x in outcome[1][:player_count]]
                    if len(outcome) >= 2 and isinstance(outcome[1], list) and len(outcome[1]) >= player_count
                    else [0] * player_count
                )
                events.append({"type": "ryukyoku", "deltas": deltas})
                tenpais_arr = pingju_meta.get("tenpais") if isinstance(pingju_meta, dict) else None
                if kind_str == "全員聴牌":
                    dealer_tenpai = True
                elif kind_str == "全員不聴":
                    dealer_tenpai = False
                elif isinstance(tenpais_arr, list) and oya < len(tenpais_arr):
                    dealer_tenpai = bool(tenpais_arr[oya])
                else:
                    dealer_tenpai = deltas[oya] > 0
                dealer_outcome = "CONTINUES" if dealer_tenpai else "PASSES"
                win_like = False
                round_net_deltas = [
                    deltas[s] - (1000 if s in riichi_actors else 0)
                    for s in range(player_count)
                ]

        events.append({"type": "end_kyoku"})
        prev_expected = _tenhou_progression_next(
            eps_round=eps_round,
            honba=honba,
            kyotaku=kyotaku,
            scores=scores,
            round_net_deltas=round_net_deltas,
            riichi_count=len(riichi_actors),
            dealer_outcome=dealer_outcome,
            win_like=win_like,
            player_count=player_count,
        )

    if prev_expected is not None and not prev_expected["game_over"]:
        closing_evts = _build_synthetic_closing_bust_round(
            eps_round=prev_expected["eps_round"],
            honba=prev_expected["honba"],
            kyotaku=prev_expected["kyotaku"],
            scores=prev_expected["scores"],
            player_count=player_count,
        )
        events.extend(closing_evts)
        stats["closing_round_appended"] = True

    events.append({"type": "end_game"})
    return events, stats


def format_epsilon_mjai_jsonl(
    tenhou_payload: dict[str, Any],
    *,
    selected_indices: set[int] | None = None,
    anonymous: bool = False,
    round_meta: list[dict[str, Any]] | None = None,
) -> str:
    """Serialize Epsilon AI Reviewer compatible MJAI events as newline-delimited JSON (`.mjson`)."""
    events, _ = convert_tenhou_to_epsilon_mjai(
        tenhou_payload,
        selected_indices=selected_indices,
        anonymous=anonymous,
        round_meta=round_meta,
    )
    return "\n".join(json.dumps(evt, ensure_ascii=False, separators=(",", ":")) for evt in events)
