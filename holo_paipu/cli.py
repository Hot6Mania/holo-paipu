"""Command-line interface for fetching and converting HoloMahjong replays."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
from typing import Sequence

from .fetcher import DEFAULT_REPLAY_BASE_URL, decode_replay_bytes, fetch_replay_bytes
from .mortal import (
    build_mortal_tenhou_url,
    format_epsilon_mjai_jsonl,
    format_mjai_jsonl,
    format_mortal_tenhou_json,
)
from .naga import build_naga_rounds, format_naga_urls
from .tenhou import convert_replay_to_tenhou, detect_player_count, extract_replay_round_meta


def _parse_round_indices(spec: str | None, total: int) -> set[int] | None:
    if not spec:
        return None
    selected: set[int] = set()
    for part in spec.split(","):
        token = part.strip()
        if not token:
            continue
        if "-" in token:
            start_s, end_s = token.split("-", 1)
            start, end = int(start_s) - 1, int(end_s) - 1
            for idx in range(start, end + 1):
                if 0 <= idx < total:
                    selected.add(idx)
        else:
            idx = int(token) - 1
            if 0 <= idx < total:
                selected.add(idx)
    return selected


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="holo-paipu",
        description="HoloMahjong (ホロじゃん) 패보 ID 또는 .rec 파일을 Tenhou/6 JSON 및 NAGA URL로 변환합니다.",
    )
    parser.add_argument(
        "source",
        help="홀로마작 패보 ID (예: 3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1) 또는 로컬 .rec 파일 경로",
    )
    parser.add_argument(
        "--format",
        choices=("naga", "mortal", "mortal-url", "mjai", "epsilon", "tenhou", "raw", "summary"),
        default="naga",
        help="출력 형식 (기본: naga = NAGA URL, mortal-url = tenhou.net/6/#json=...&tw=좌석&ts=0, mortal = Tenhou/6 JSON, mjai = MJAI JSONL, epsilon = Epsilon AI Reviewer MJAI JSONL)",
    )
    parser.add_argument(
        "--anonymous",
        action="store_true",
        help="플레이어 이름을 Aさん~Dさん으로 익명화 (naga / mortal / epsilon 모드)",
    )
    parser.add_argument(
        "--rounds",
        default=None,
        help="선택할 국 번호(1부터 시작, 예: 1,3-5). 미지정 시 전체 국 출력",
    )
    parser.add_argument(
        "--save-rec",
        type=Path,
        default=None,
        help="다운로드한 원본 .rec 파일을 지정 경로에 저장",
    )
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=None,
        help="변환 결과를 파일로 저장 (미지정 시 표준 출력)",
    )
    parser.add_argument(
        "--base-url",
        default=DEFAULT_REPLAY_BASE_URL,
        help=f"리플레이 CDN 베이스 URL (기본: {DEFAULT_REPLAY_BASE_URL})",
    )
    parser.add_argument(
        "--pretty",
        action="store_true",
        help="JSON 출력 시 들여쓰기 적용",
    )
    parser.add_argument(
        "--east-to-south",
        action="store_true",
        help="4인 동풍전을 Mortal(반장전 모델)용 남장으로 변환 (--format mortal / mjai 전용)",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    source_path = Path(args.source)
    paipu_id: str | None = None
    look_seat: int | None = None

    if source_path.is_file():
        raw_bytes = source_path.read_bytes()
        paipu_id = source_path.stem
    else:
        ref, raw_bytes, _url = fetch_replay_bytes(args.source, base_url=args.base_url)
        paipu_id = ref.paipu_id
        look_seat = ref.look_seat
        if args.save_rec:
            args.save_rec.parent.mkdir(parents=True, exist_ok=True)
            args.save_rec.write_bytes(raw_bytes)

    record = decode_replay_bytes(raw_bytes)

    if args.format == "raw":
        text = json.dumps(
            record,
            ensure_ascii=False,
            indent=2 if args.pretty else None,
            default=str,
        )
    else:
        tenhou = convert_replay_to_tenhou(record, paipu_id=paipu_id)
        if args.format == "tenhou":
            text = json.dumps(
                tenhou,
                ensure_ascii=False,
                indent=2 if args.pretty else None,
                separators=None if args.pretty else (",", ":"),
            )
        else:
            rounds = build_naga_rounds(tenhou)
            selected = _parse_round_indices(args.rounds, len(rounds))
            if args.format == "mortal":
                text = format_mortal_tenhou_json(
                    tenhou,
                    selected_indices=selected,
                    anonymous=args.anonymous,
                    pretty=args.pretty,
                    east_to_south=args.east_to_south,
                )
            elif args.format == "mortal-url":
                text = build_mortal_tenhou_url(
                    tenhou,
                    target_seat=look_seat if look_seat is not None else 0,
                    selected_indices=selected,
                    anonymous=args.anonymous,
                )
            elif args.format == "mjai":
                text = format_mjai_jsonl(
                    tenhou,
                    selected_indices=selected,
                    east_to_south=args.east_to_south,
                )
            elif args.format == "epsilon":
                round_meta = extract_replay_round_meta(record)
                text = format_epsilon_mjai_jsonl(
                    tenhou,
                    selected_indices=selected,
                    anonymous=args.anonymous,
                    round_meta=round_meta,
                )
            elif args.format == "summary":
                player_count = detect_player_count(tenhou)
                active_names = tenhou["name"][:player_count]
                seat_info = ""
                if look_seat is not None and 0 <= look_seat < player_count:
                    seat_info = f" (시점 좌석: {look_seat} / {active_names[look_seat]})"
                header = [
                    f"Paipu ID: {tenhou['ref']}{seat_info}",
                    f"Rule: {tenhou['rule']['disp']} | Players: {', '.join(active_names)}",
                    f"Rounds ({len(rounds)}):",
                ]
                for item in rounds:
                    if selected is not None and item.index not in selected:
                        continue
                    honba_txt = f" {item.honba}본장" if item.honba else ""
                    header.append(f"  {item.index + 1:2d}. {item.label_ko}{honba_txt} | {item.score_summary}")
                text = "\n".join(header)
            else:
                text = format_naga_urls(rounds, selected_indices=selected, anonymous=args.anonymous)

    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(text + "\n", encoding="utf-8")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
