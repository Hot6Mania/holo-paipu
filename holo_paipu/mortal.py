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
                    pending_dora += 1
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
            ura_mjai = [tenhou_tile_to_mjai(t) for t in uradora_list]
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
