# holo-paipu

**홀로라이브 마작 -홀로쟝- (`ホロライブ麻雀 -ホロじゃん-`, HoloMahjong)**의 패보 ID(`UUID@seat`) 또는 `.rec` 파일을 받아 **Tenhou/6 JSON (Mortal · Gokujan)**, **MJAI JSONL (`.mjson`)**, 그리고 **NAGA 커스텀 분석용 국별 URL (`https://tenhou.net/5/#json=...`)**로 변환하는 경량 CLI + 24시간 무료 웹 앱입니다.

---

## 특징

* **로그인·계정 풀·DB 불필요**: HoloMahjong 패보는 공식 CDN(`https://jp-prd-replay.holo-jong.com/replay/<UUID>.rec`)에서 무인증으로 조회됩니다.
* **외부 의존성 0개**:
  * Python CLI·라이브러리·로컬 서버(`holo_paipu/`, `server.py`)는 Python 3.10+ 표준 라이브러리만으로 동작합니다 (순수 Python MessagePack + LZ4Block 디코더 내장).
  * 웹 프론트엔드(`public/decoder.js`)도 외부 라이브러리 없이 브라우저 안에서 직접 LZ4 + MessagePack 디코딩 및 Tenhou/6 · NAGA 변환을 수행합니다.
* **24시간 무료 호스팅 최적화**:
  * **Cloudflare Pages**(`public/` + `functions/api/rec.js`): 콜드 스타트·슬립 없이 24시간 무료 운영 (일 10만 요청 무료, 24시간 엣지 캐시).
  * **Vercel**(`api/rec.js`) 및 **로컬/자체 서버**(`python3 server.py`)도 그대로 지원합니다.
  * 로컬 `.rec` 파일 드래그 앤 드롭은 서버 없이 완전 오프라인으로도 변환됩니다.

---

## 빠른 시작

### 1) CLI 사용법

```bash
# 패보 ID로 바로 NAGA 국별 URL 출력
python3 -m holo_paipu 3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1

# 대국 요약 보기
python3 -m holo_paipu 3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1 --format summary

# 익명화 + 특정 국(1국, 6~9국)만 NAGA URL 저장
python3 -m holo_paipu 3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1 --anonymous --rounds 1,6-9 -o naga.txt

# Tenhou/6 JSON 저장 (Mortal / Gokujan 공용)
python3 -m holo_paipu 3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1 --format mortal -o game.mortal.json

# MJAI JSONL (.mjson) 저장 (mjai-reviewer / 로컬 Mortal용)
python3 -m holo_paipu 3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1 --format mjai -o game.mjson

# 전체 Tenhou/6 JSON 저장 (메타데이터 포함)
python3 -m holo_paipu 3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1 --format tenhou --pretty -o game.tenhou.json

# 로컬 .rec 파일 변환
python3 -m holo_paipu ./sample.rec --format naga
```

### 2) 로컬 웹 앱 실행

```bash
python3 server.py
# 브라우저에서 http://localhost:8000 접속
```

### 3) 24시간 무료 배포 (Cloudflare Workers 추천)

1. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Continue with GitHub** → 이 GitHub 저장소 연결
2. 빌드 설정:
   * **Build command**: 비워둠 (빌드 불필요)
   * **Deploy command**: `npx wrangler deploy` (기본값 그대로)
3. 배포 완료 시 `public/` 정적 UI와 `worker.js`(`/api/rec` 프록시)가 자동으로 함께 배포됩니다. (슬립 없음, DB/환경변수 불필요)

또는 CLI로 직접 배포:
```bash
npx wrangler deploy
```

---

## 패보 포맷 · API 명세 참고

* 상세 명세서: [`docs/PAIPU_API_SPEC.md`](docs/PAIPU_API_SPEC.md) (공식 CDN, `.rec` LZ4+MessagePack 구조, `ReplayRecordObject`/이벤트 태그, HTTP `/api/*` 명세, Tenhou/6 · NAGA · MJAI 변환 규격)
* URL 패턴: `https://jp-prd-replay.holo-jong.com/replay/{paipu_uuid}.rec`
* 인코딩: MessagePack-CSharp `Lz4Block` (ext type `99`) 압축된 `Majiang.ReplayRecordObject`
* 내부 마작 로그: `kobalab/Majiang` 호환 이벤트 시퀀스 (`Qipai`, `Zimo`, `GangZimo`, `Dapai`, `Fulou`, `Gang`, `Kaigang`, `Lizhi`, `Hules`, `Pingju`, `Jieju`)
* 제약: NAGA · Mortal · Gokujan 분석은 **4인 마작**을 지원하며, NAGA 커스텀 분석은 **회당 최대 30국** 제한이 있습니다.

---

## 테스트 실행

```bash
python3 -m unittest discover -s tests -v
node tests/test_decoder_js.mjs
```
