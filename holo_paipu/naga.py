"""Generate NAGA-compatible per-round Tenhou editor URLs (`https://tenhou.net/5/#json=...`)."""

from __future__ import annotations

import copy
from dataclasses import dataclass
import json
import re
from typing import Any
from urllib.parse import quote

from .tenhou import detect_player_count

TENHOU_EDITOR_PREFIX = "https://tenhou.net/5/#json="
NAGA_ORDER_FORM_URL = "https://naga.dmv.nico/naga_report/order_form/?show_tab=1"
NAGA_MAX_BATCH_ROUNDS = 30

_WINDS_KO = ("동", "남", "서", "북")
_WINDS_JA = ("東", "南", "西", "北")
_ANONYMOUS_NAMES = ["Aさん", "Bさん", "Cさん", "Dさん"]
_ANONYMOUS_NAMES_3P = ["Aさん", "Bさん", "Cさん", ""]
_NAGA_DOUBLE_WIND_RE = re.compile(r"^(?:ダブ|ダブル|連風牌?)\s*([東南西北])(?:\(\d+飜\))?$")


@dataclass(frozen=True)
class NagaRound:
    index: int
    round_no: int
    honba: int
    riichi_sticks: int
    label_ko: str
    label_ja: str
    outcome: str
    score_summary: str
    deltas: list[int]
    url: str
    anonymous_url: str
    round_json: dict[str, Any]

    def to_dict(self) -> dict[str, Any]:
        return {
            "index": self.index,
            "round_no": self.round_no,
            "honba": self.honba,
            "riichi_sticks": self.riichi_sticks,
            "label_ko": self.label_ko,
            "label_ja": self.label_ja,
            "outcome": self.outcome,
            "score_summary": self.score_summary,
            "deltas": self.deltas,
            "url": self.url,
            "anonymous_url": self.anonymous_url,
        }


def normalize_tenhou_name(name: str) -> str:
    """Convert ASCII punctuation that breaks the Tenhou/5 viewer into full-width forms."""
    out = []
    for ch in str(name):
        if ch in '!#<>"%&$*':
            out.append(chr(ord(ch) + 0xFEE0))
        else:
            out.append(ch)
    return "".join(out)


def _rewrite_round_for_naga(round_entry: list[Any], *, player_count: int = 4) -> list[Any]:
    r = copy.deepcopy(round_entry)
    outcome = r[16]
    if not isinstance(outcome, list) or not outcome or outcome[0] != "和了":
        return r

    prevalent = _WINDS_JA[(int(r[0][0]) // 4) % 4]
    dealer = int(r[0][0]) % 4

    for i in range(1, len(outcome) - 1, 2):
        changes = outcome[i]
        details = outcome[i + 1]
        if not isinstance(changes, list) or not isinstance(details, list):
            continue
        winner = details[0] if (len(details) > 0 and isinstance(details[0], int) and 0 <= details[0] < player_count) else 0
        seat = _WINDS_JA[(winner - dealer + player_count) % player_count]
        new_details: list[Any] = list(details[:4])
        for entry in details[4:]:
            if not isinstance(entry, str):
                new_details.append(entry)
                continue
            trimmed = entry.strip()
            dw_match = _NAGA_DOUBLE_WIND_RE.match(trimmed)
            if dw_match:
                wind = dw_match.group(1)
                new_details.extend([f"場風 {wind}(1飜)", f"自風 {wind}(1飜)"])
                continue
            if trimmed in ("連風牌(2飜)", "連風牌"):
                new_details.extend([f"場風 {prevalent}(1飜)", f"自風 {seat}(1飜)"])
                continue
            new_details.append(
                entry
                .replace("役牌:場風牌(1飜)", f"場風 {prevalent}(1飜)")
                .replace("役牌:自風牌(1飜)", f"自風 {seat}(1飜)")
                .replace("ダブル立直(2飜)", "両立直(2飜)")
                .replace("数え役満", "役満")
            )
        outcome[i + 1] = new_details
    return r


def build_naga_url(
    tenhou_payload: dict[str, Any],
    round_entry: list[Any],
    *,
    anonymous: bool = False,
) -> tuple[str, dict[str, Any]]:
    """Build a single-round Tenhou/5 `#json=` URL accepted by NAGA / Tenhou viewer."""
    player_count = detect_player_count(tenhou_payload)
    anon_defaults = _ANONYMOUS_NAMES_3P if player_count == 3 else _ANONYMOUS_NAMES
    raw_names = tenhou_payload.get("name")
    if anonymous or not isinstance(raw_names, list) or len(raw_names) != 4:
        names = list(anon_defaults)
    else:
        names = [normalize_tenhou_name(n) for n in raw_names]
        if player_count == 3:
            names[3] = ""

    title = tenhou_payload.get("title")
    if not isinstance(title, list):
        title = ["三人南喰赤", ""] if player_count == 3 else ["四人南喰赤", ""]

    src_rule = tenhou_payload.get("rule") if isinstance(tenhou_payload.get("rule"), dict) else {}
    rule = dict(src_rule)
    rule["disp"] = str(src_rule.get("disp") or ("三南喰赤" if player_count == 3 else "四南喰赤"))
    if not any(k in rule for k in ("aka", "aka51", "aka52", "aka53")):
        if player_count == 3:
            rule["aka51"] = 0
            rule["aka52"] = 1
            rule["aka53"] = 1
        else:
            rule["aka"] = 1

    single_doc: dict[str, Any] = {
        "title": title,
        "name": names,
        "rule": rule,
        "log": [_rewrite_round_for_naga(round_entry, player_count=player_count)],
    }
    if player_count == 3:
        single_doc["ratingc"] = "PF3"
    encoded = quote(json.dumps(single_doc, ensure_ascii=False, separators=(",", ":")), safe="")
    return f"{TENHOU_EDITOR_PREFIX}{encoded}", single_doc


def _summarize_round(round_entry: list[Any], names: list[str]) -> tuple[str, str, list[int]]:
    outcome = round_entry[16] if len(round_entry) > 16 and isinstance(round_entry[16], list) else []
    kind = str(outcome[0]) if outcome else "不明"
    total_deltas = [0, 0, 0, 0]

    if kind == "和了":
        parts: list[str] = []
        for i in range(1, len(outcome) - 1, 2):
            changes = outcome[i]
            detail = outcome[i + 1]
            if isinstance(changes, list) and len(changes) == 4:
                for p in range(4):
                    total_deltas[p] += int(changes[p])
            if isinstance(detail, list) and len(detail) >= 4:
                w = int(detail[0])
                p = int(detail[1])
                w_name = names[w] if 0 <= w < len(names) else f"P{w + 1}"
                way = "쯔모" if w == p else "론"
                parts.append(f"{w_name} {way} {detail[3]}")
        return kind, " / ".join(parts), total_deltas

    if len(outcome) >= 2 and isinstance(outcome[1], list) and len(outcome[1]) == 4:
        total_deltas = [int(x) for x in outcome[1]]
    return kind, kind, total_deltas


def build_naga_rounds(tenhou_payload: dict[str, Any]) -> list[NagaRound]:
    """Split a full Tenhou/6 payload into per-round `NagaRound` records."""
    logs = tenhou_payload.get("log") or []
    names = [str(n) for n in (tenhou_payload.get("name") or _ANONYMOUS_NAMES)]
    rounds: list[NagaRound] = []

    for idx, r in enumerate(logs):
        round_no = int(r[0][0])
        honba = int(r[0][1])
        riichi_sticks = int(r[0][2])
        wind_idx = (round_no // 4) % 4
        kyoku = (round_no % 4) + 1
        label_ko = f"{_WINDS_KO[wind_idx]}{kyoku}국"
        label_ja = f"{_WINDS_JA[wind_idx]}{kyoku}局"

        kind, summary, deltas = _summarize_round(r, names)
        url, single_doc = build_naga_url(tenhou_payload, r, anonymous=False)
        anon_url, _ = build_naga_url(tenhou_payload, r, anonymous=True)

        rounds.append(
            NagaRound(
                index=idx,
                round_no=round_no,
                honba=honba,
                riichi_sticks=riichi_sticks,
                label_ko=label_ko,
                label_ja=label_ja,
                outcome=kind,
                score_summary=summary,
                deltas=deltas,
                url=url,
                anonymous_url=anon_url,
                round_json=single_doc,
            )
        )
    return rounds


def format_naga_urls(
    rounds: list[NagaRound],
    *,
    selected_indices: set[int] | None = None,
    anonymous: bool = False,
) -> str:
    """Format selected rounds as newline-separated NAGA URLs."""
    lines = []
    for item in rounds:
        if selected_indices is not None and item.index not in selected_indices:
            continue
        lines.append(item.anonymous_url if anonymous else item.url)
    return "\n".join(lines)
