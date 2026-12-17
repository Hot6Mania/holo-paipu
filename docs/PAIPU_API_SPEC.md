# HoloMahjong 패보 & holo-paipu API 명세서

**홀로라이브 마작 -홀로쟝- (`ホロライブ麻雀 -ホロじゃん-`, HoloMahjong)**의 공식 리플레이(`.rec`) 조회·디코딩 규격과 `holo-paipu` 서비스의 HTTP API / 변환 포맷 명세를 정리한 문서입니다.

---

## 1. 전체 데이터 흐름

```mermaid
flowchart LR
  Game["HoloMahjong 게임<br/>UUID 또는 UUID@seat"] --> CDN["공식 리플레이 CDN<br/>GET /replay/{uuid}.rec"]
  CDN --> Proxy["holo-paipu 프록시<br/>GET /api/rec?id={uuid}"]
  Proxy --> Decode["LZ4 + MessagePack 디코더<br/>ReplayRecordObject"]
  Decode --> Tenhou["Tenhou/6 JSON<br/>Mortal · Gokujan"]
  Tenhou --> NAGA["NAGA 국별 URL<br/>tenhou.net/5/#json=..."]
  Tenhou --> MJAI["MJAI JSONL (.mjson)<br/>mjai-reviewer / 로컬 Mortal"]
```

---

## 2. 홀로마작 공식 패보 CDN 규격

### 2.1 메타데이터 엔트리포인트 (옵션)

| 항목 | 값 |
| --- | --- |
| Method / URL | `GET https://jp-prd-asset-cdn-holo-jong.akamaized.net/metadata/entry.json` |
| 인증 | 불필요 |
| 주요 필드 | `extra_values.replay_download_uri` (기본값: `https://jp-prd-replay.holo-jong.com`) |

### 2.2 리플레이 파일 다운로드

| 항목 | 값 |
| --- | --- |
| Method / URL | `GET https://jp-prd-replay.holo-jong.com/replay/{paipu_uuid}.rec` |
| 인증 | 불필요 (공개 조회) |
| 경로 파라미터 | `paipu_uuid`: 소문자 UUID v4 (`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`) |
| 성공 응답 | `200 OK`, `application/octet-stream` (MessagePack-CSharp LZ4 바이너리) |
| 실패 응답 | `404 Not Found` (잘못된 ID 또는 서버 보관 만료) |
| 권장 안전 한도 | 최대 16 MiB (`MAX_DOWNLOAD_BYTES`) |

### 2.3 패보 ID 입력 형식 (`parse_paipu_input`)

게임 내 **[패보] → [ID 복사]** 문자열 또는 공유 텍스트에서 UUID와 선택적 시점 좌석 번호(`@0`~`@3`)를 추출합니다.

| 입력 예시 | `paipu_id` | `look_seat` |
| --- | --- | --- |
| `3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1` | `3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e` | `1` |
| `3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e` | `3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e` | `null` |
| `https://jp-prd-replay.holo-jong.com/replay/3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e.rec` | `3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e` | `null` |

* `@seat` 범위는 `0`~`3`만 허용됩니다 (`@4` 이상은 오류 처리, 3인 마작은 `0`~`2` 사용).
* Tenhou/Mortal 기준 시점 좌석은 기가(`qijia`) 회전을 적용하여 계산합니다 (`N = 4` 또는 `3`):
  * `tenhou_pov_seat = (look_seat - qijia + N) % N`

---

## 3. `.rec` 바이너리 컨테이너 포맷

`.rec` 파일은 **MessagePack-CSharp**으로 직렬화되며, LZ4 확장 타입으로 압축되어 있습니다.

| MessagePack Ext Code | 타입 | 페이로드 구조 | 디코딩 방식 |
| --- | --- | --- | --- |
| `99` | `Lz4Block` | `[msgpack int: uncompressed_size][raw LZ4 block bytes]` | LZ4 블록 해제 후 내부 바이트를 다시 MessagePack 파싱 |
| `98` | `Lz4BlockArray` | `[msgpack int[]: block_lengths][msgpack bin: block_0]...` | 각 블록을 LZ4 해제·연결 후 내부 바이트를 다시 MessagePack 파싱 |
| `-1` | `Timestamp` | 4B(`u32`) / 8B(`30b ns + 34b sec`) / 12B(`u32 ns + i64 sec`) | 표준 MessagePack Timestamp 디코딩 |

안전 제한 (`msgpack_lz4.py` / `decoder.js` 공통):
* 최대 압축 해제 크기: `32 MiB`
* 최대 중첩 깊이: `64`
* 최대 컬렉션 항목 수: `2,000,000`

---

## 4. `ReplayRecordObject` 스키마

압축 해제 후 최상위 객체는 길이 6 이상의 배열(`record[0..5]`)입니다.

| 인덱스 | 이름 | 구조 / 주요 필드 |
| --- | --- | --- |
| `record[0]` | Version | 포맷 버전 배열 (예: `["1.0"]`) |
| `record[1]` | RoomInfo | `[room_id, created_at_iso, started_at_iso]` |
| `record[2]` | PlayerInfos | `record[2][0]`에 플레이어 배열. 각 항목 `[_, [seat_id, uid, [uid, nickname, ...], ?, is_ai]]` |
| `record[3]` | GameInfo / Rule | `record[3][1]`에 규칙 배열:<br>• `[1]`: `player_count` (`4` 또는 `3`)<br>• `[14]`: `bakazu` (`1`=동풍전, `2`=반장전)<br>• `[35]`: `[aka51, aka52, aka53]` (적도라 개수)<br>• `[51]`: `kuitan` (쿠이탕 여부, bool) |
| `record[4]` | FinalResult | `[final_scores[4], uma_points[4], final_ranks[4]]` (고정 좌석 순) |
| `record[5]` | MessageLogs | `{"messagelogs": [[tag, body], ...]}` 또는 `[_, [[tag, body], ...]]` |

### 좌석 인덱스 규칙
* **원본 고정 좌석(`seat_id`)**: 4인 마작 `0..3`, 3인 마작 `0..2`
* **기가 회전(`qijia`)**: Tag `0` 메시지의 `qijia` 값이 동1국 오야의 고정 좌석입니다 (`N = 4` 또는 `3`).
  * Tenhou/6 고정 좌석 `i` (`0`=동1국 동가, `1`=남가, `2`=서가, 4인 시 `3`=북가)는 원본 좌석 `(qijia + i) % N`에 대응합니다.
  * 3인 마작에서는 Tenhou/6 4번째 슬롯(`index 3`)을 빈 슬롯(`name[3] = ""`, 점수 `0`, 배패/쯔모/타패 `[]`)으로 채우고 `ratingc = "PF3"`으로 기록합니다.
* **국내 자풍(`menfeng`, `l`)**: 각 국(`jushu`, 4인 `0..3` / 3인 `0..2`) 내부에서는 오야가 `0`, 남가 `1`, 서가 `2`, (4인 시 북가 `3`)으로 기록됩니다.
  * Tenhou/6 고정 좌석 변환식: `to_seat(menfeng) = (menfeng + jushu) % N`
  * 국 번호(`round_no`): 4인·3인 모두 `zhuangfeng * 4 + jushu` (동1~3국 = `0..2`, 남1~3국 = `4..6`)를 사용합니다.

---

## 5. `messagelogs` 이벤트 태그 명세 (`kobalab/Majiang` 호환)

각 로그는 `[tag: int, body: dict | list]` 형태입니다.

| Tag | 이벤트 | `body` 주요 필드 | 설명 |
| --- | --- | --- | --- |
| `0` | `Kaiju` / Meta | `qijia`, `playercount` | 대국 시작 메타 정보 (동1국 오야 결정) |
| `2` | `Qipai` | `zhuangfeng`(0=동,1=남), `jushu`(0~3), `changbang`(본장), `lizhibang`(배열 `[.., carry]` 또는 int), `defen[4]`(점수), `baopai`(표시패), `shoupai[4]`(배패 문자열) | 국 시작 |
| `3` | `Zimo` | `l`(자풍 0~3 / 3인은 0~2), `p`(패 문자열) | 일반 쯔모 |
| `4` | `GangZimo` | `l`, `p` | 영상패(린샨) 쯔모 |
| `5` | `NukidoraZimo` | `l`, `p` | 3인 마작 북빼기(抜きドラ) 후 보충 쯔모 |
| `6` | `Dapai` | `l`, `p`(`_` 포함 시 쯔모기리, `*` 포함 시 리치선언), `lizhiflag`(>0 시 리치) | 타패 |
| `7` | `Fulou` | `l`, `m`(부로 문자열, 방향 기호 `-`/`=`/`+`) | 치 / 퐁 / 대명깡 |
| `8` | `Gang` | 배열 `[ts, opt, l, m]` 또는 객체 `{l, m}` | 안깡 / 가깡 |
| `9` | `Hules` | `hules[]`: `l`(화료자), `fangzhongjia`(방총자, 쯔모면 `null`), `fu`, `fanshu`, `manguantype`(1~5), `damanguan`, `defen`, `baopai[]`, `fubaopai[]`, `hupai[]` (`name`, `fanshu`, `baojia`), `fenpei[N]` | 화료 (더블/트리플론 포함) |
| `10` | `Kaigang` | `baopai` | 신도라 표시패 공개 |
| `17` | `Pingju` | `pingjutype`, `fenpei[N]`, `shoupai[N]` | 유국 (`1`=황패/유시만관, `2`=사풍연타, `3`=구종구패, `4`=사가리치, `5`=사깡산료, `6`=삼가화료) |
| `18` | `Jieju` | - | 대국 종료 |
| `19` | `Kita` (`Nukidora`) | `l`, `m`(`z4` 또는 `z4_`) | 3인 마작 북빼기 (Tenhou/6 타패 `"f44"`, MJAI `"nukidora"`) |
| `20` | `Lizhi` | `l`, `lizhiType`, `lizhibang`, `defen` | 리치 공탁 반영 |

---

## 6. 패 · 부로 변환 규격

### 6.1 패(Tile) 매핑

| 종류 | kobalab (원본) | Tenhou/6 (정수) | MJAI (문자열) |
| --- | --- | --- | --- |
| 만수 1~9 | `m1` ~ `m9` | `11` ~ `19` | `1m` ~ `9m` |
| 통수 1~9 | `p1` ~ `p9` | `21` ~ `29` | `1p` ~ `9p` |
| 삭수 1~9 | `s1` ~ `s9` | `31` ~ `39` | `1s` ~ `9s` |
| 자패 동·남·서·북·백·발·중 | `z1` ~ `z7` | `41` ~ `47` | `E`, `S`, `W`, `N`, `P`, `F`, `C` |
| 적도라 5m / 5p / 5s | `m0` / `p0` / `s0` | `51` / `52` / `53` | `5mr` / `5pr` / `5sr` |
| 쯔모기리 | 타패 끝 `_` | `60` | `"tsumogiri": true` |
| 리치 타패 | 타패 끝 `*` 또는 `lizhiflag > 0` | `"r{tile}"` (예: `"r60"`, `"r42"`) | `reach` 후 `dahai` |

### 6.2 부로(Meld) 인코딩

kobalab 방향 기호: `-` = 상가(kamicha), `=` = 대면(toimen), `+` = 하가(shimocha)

| 행동 | kobalab 예시 | Tenhou/6 기록 위치 | Tenhou/6 표기 | MJAI `type` |
| --- | --- | --- | --- | --- |
| 치 | `s12-3` (`s2` 호출) | `draws[seat]` | `"c323133"` (`c{호출}{나머지2}`) | `chi` |
| 퐁 (상/대/하) | `m222-` / `z222=` / `m333+` | `draws[seat]` | `"p121212"` / `"42p4242"` / `"1313p13"` | `pon` |
| 대명깡 (상/대/하) | `m2222-` / `p5550=` / `z1111+` | `draws[seat]` + `discards[seat]`에 `0` 추가 | `"m12121212"` / `"25m522525"` / `"414141m41"` | `daiminkan` |
| 안깡 | `m5550` | `discards[seat]` | `"151515a51"` (`{t0}{t1}{t2}a{t3}`) | `ankan` |
| 가깡 (상/대/하) | `m222-2` / `z222=2` / `m555+0` | `discards[seat]` | `"k12121212"` / `"42k424242"` / `"1515k5115"` (`k` 직후가 추가패) | `kakan` |
| 북빼기 (3인 마작) | `z4` / `z4_` | `discards[seat]` | `"f44"` | `nukidora` |

---

## 7. `holo-paipu` HTTP API 명세

### 7.1 `GET /api/rec` (공통 — Cloudflare Workers / Pages / Vercel / 로컬 서버)

브라우저 CORS 제약을 우회하여 공식 CDN의 원본 `.rec` 바이너리를 그대로 프록시합니다.

* **요청**
  ```http
  GET /api/rec?id=3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e
  ```
  * 쿼리 파라미터 `id` (필수): UUID 또는 `UUID@seat` (`@seat` 부분은 서버에서 자동 제거)
* **성공 응답 (`200 OK`)**
  * `Content-Type: application/octet-stream`
  * `Cache-Control: public, max-age=86400, immutable` (Cloudflare 엣지 24시간 캐시 적용)
  * `X-Content-Type-Options: nosniff`
  * Body: 원본 `.rec` 바이너리
* **에러 응답 (JSON: `{"error": "<메시지>"}`, `Cache-Control: no-store`)**

| HTTP 상태 | 원인 |
| --- | --- |
| `400 Bad Request` | 유효한 UUID 형식이 아님 |
| `404 Not Found` | 공식 CDN에 해당 패보가 없거나 만료됨 |
| `405 Method Not Allowed` | `GET` 이외의 HTTP 메서드 호출 (`Allow: GET`) |
| `413 Payload Too Large` | 파일 크기가 16 MiB 한도를 초과함 |
| `502 Bad Gateway` | 공식 패보 서버 연결 실패 또는 5xx/기타 비정상 상태 |

### 7.2 `GET /api/health` (Cloudflare Workers / 로컬 서버)

헬스 체크 엔드포인트입니다.

* **성공 응답 (`200 OK`)**
  * Cloudflare Workers (`worker.js`): `{"ok": true}`
  * 로컬 Python 서버 (`server.py`): `{"ok": true, "service": "holo-paipu"}`

### 7.3 `GET /api/convert` (로컬 Python 서버 `server.py` 전용)

서버에서 직접 `.rec` 다운로드 → 디코딩 → Tenhou/6 JSON 및 NAGA 국별 URL 생성까지 수행해 JSON으로 반환합니다.

* **요청**
  ```http
  GET /api/convert?id=3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1
  ```
* **성공 응답 (`200 OK`, `application/json; charset=utf-8`)**
  ```json
  {
    "paipu_id": "3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e",
    "look_seat": 1,
    "tenhou": {
      "ver": 2.3,
      "ref": "3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e",
      "ratingc": "PF4",
      "title": ["ホロじゃん 四人南喰赤", "2026-11-29 12:00 UTC"],
      "name": ["Player0", "Player1", "Player2", "Player3"],
      "rule": { "disp": "四南喰赤", "aka": 1, "aka51": 1, "aka52": 1, "aka53": 1 },
      "log": [ /* Tenhou/6 국 배열 */ ]
    },
    "rounds": [
      {
        "index": 0,
        "round_no": 0,
        "honba": 0,
        "riichi_sticks": 0,
        "label_ko": "동1국",
        "label_ja": "東1局",
        "outcome": "和了",
        "score_summary": "Player0 론 40符2飜3900点",
        "deltas": [4900, -3900, 0, 0],
        "url": "https://tenhou.net/5/#json=...",
        "anonymous_url": "https://tenhou.net/5/#json=..."
      }
    ]
  }
  ```
* **추가 에러 코드**: `422 Unprocessable Entity` (디코딩 실패, 3인/4인 외 규칙 등 변환 불가)

### 7.4 웹 UI 자동 불러오기 쿼리

```text
https://<배포-도메인>/?id=3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1
```
페이지 로드 시 입력창에 자동 채워지고 즉시 `/api/rec`를 호출해 변환 결과를 표시합니다.

---

## 8. 출력 포맷 규격

### 8.1 NAGA 커스텀 분석 URL / Tenhou/5 국별 URL
* 형식: 국별로 한 줄씩 `https://tenhou.net/5/#json=<encodeURIComponent(JSON)>`
* 제약: NAGA AI 분석 자체는 4인 마작 전용(1회 최대 30국)이며, 3인 마작 URL은 Tenhou/5 국별 뷰어 용도로 사용할 수 있습니다.
* 이름 정규화: `!#<>"%&$*` 특수문자는 Tenhou/5 뷰어 호환을 위해 전각 문자로 치환
* 익명화 옵션 사용 시 플레이어 이름을 4인 `["Aさん", "Bさん", "Cさん", "Dさん"]`, 3인 `["Aさん", "Bさん", "Cさん", ""]`으로 대체

### 8.2 Mortal · Gokujan 공용 `tenhou.net/6` JSON
* 대상 서비스:
  * **4인 마작 (`PF4`)**: **Mortal** (`https://mjai.ekyu.moe/`), **Gokujan** (`https://gokujan.com/`), **Miai** (`https://riichi.miai.moe/`), **mjai-reviewer CLI**
  * **3인 마작 (`PF3`)**: **Gokujan** (`https://gokujan.com/`), **Miai** (`https://riichi.miai.moe/`), **Tenhou/6 뷰어** (`https://tenhou.net/6/`), **mjai-reviewer3p / mortal-sanma**
* 최상위 구조:
  ```json
  {
    "title": ["ホロじゃん 四人南喰赤", "2026-11-29 12:00 UTC"],
    "name": ["Player0", "Player1", "Player2", "Player3"],
    "rule": { "disp": "四南喰赤", "aka": 1, "aka51": 1, "aka52": 1, "aka53": 1 },
    "log": [ /* 국별 17원소 배열 */ ]
  }
  ```
* 각 국(`log[i]`)의 17원소 구조:
  `[[round_no, honba, riichi_sticks], start_scores[4], dora[], uradora[], hand0, draws0, discards0, hand1, draws1, discards1, hand2, draws2, discards2, hand3, draws3, discards3, outcome]`
  * 3인 마작은 `name[3] = ""`, `start_scores[3] = 0`, `hand3 = draws3 = discards3 = []`, `ratingc = "PF3"`, `rule = {"disp": "三東喰赤" | "三南喰赤", "aka51": 0, "aka52": 1, "aka53": 1}` 형식을 따릅니다.
* `rule.disp`는 `convlog` 파서 호환을 위해 `"四南喰赤"` / `"四東喰赤"` / `"三南喰赤"` / `"三東喰赤"` 등 표준 천봉 표기를 사용합니다.

### 8.3 MJAI JSONL (`.mjson`)
* `Equim-chan/mjai-reviewer` (`convlog`) 및 3인 마작 `mjai-reviewer3p` 규격의 줄바꿈 구분 JSON 이벤트 스트림입니다.
* 이벤트 순서:
  1. `{"type":"start_game"}`
  2. 국 시작: `{"type":"start_kyoku","bakaze":"E","dora_marker":"1m","kyoku":1,"honba":0,"kyotaku":0,"oya":0,"scores":[...],"tehais":[[...],[...],[...],[...]]}` (3인 마작의 4번째 `tehais`는 `["?", ...]` 13장)
  3. 진행 이벤트: `tsumo`, `dahai`, `chi`, `pon`, `daiminkan`, `ankan`, `kakan`, `nukidora`(3인 북빼기), `dora`, `reach`, `reach_accepted`
  4. 국 종료: `hora` (화료자 수만큼, 뒷도라가 있으면 `ura_markers` 포함) 또는 `ryukyoku`, 이어서 `{"type":"end_kyoku"}`
  5. 대국 종료: `{"type":"end_game"}`
