# holo-paipu

**홀로라이브 마작 -홀로쟝- (`ホロライブ麻雀 -ホロじゃん-`, HoloMahjong)**의 패보 ID(`UUID@seat`) 또는 `.rec` 파일을 받아 **Tenhou/6 JSON (Mortal · Gokujan · Miai)**, **Epsilon AI Reviewer용 MJAI JSONL (`.epsilon.mjson`)**, **MJAI JSONL (`.mjson`)**, 그리고 **NAGA 커스텀 분석용 국별 URL (`https://tenhou.net/5/#json=...`)**로 변환하는 경량 CLI + 24시간 무료 웹 앱입니다.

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

# Epsilon AI Reviewer 전용 MJAI JSONL (.epsilon.mjson) 저장 (4인/3인, 동풍/반장, 절상 만관 자동 보정)
python3 -m holo_paipu 3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1 --format epsilon -o game.epsilon.mjson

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

### 4) 커스텀 도메인 연결 (`holo-paipu.cnabe.stream`)

`cnabe.stream` 도메인이 이미 Cloudflare DNS로 관리되고 있으므로 Cloudflare 대시보드에서 클릭 몇 번으로 HTTPS 인증서까지 자동 연결됩니다.

* **Cloudflare Pages로 배포 중인 경우 (현재 `holo-paipu.pages.dev`)**:
  1. Cloudflare Dashboard → **Workers & Pages** → **`holo-paipu`** → **Custom domains** 탭 → **Set up a custom domain**
  2. `holo-paipu.cnabe.stream` 입력 → **Continue** → **Activate domain**
     * Cloudflare가 `cnabe.stream` DNS에 프록시 `CNAME` 레코드(`holo-paipu` → `holo-paipu.pages.dev`)와 TLS 인증서를 자동 발급합니다.
  3. `cnabe.stream` 도메인 설정 → **SSL/TLS** → **Overview**에서 **Full (strict)**, **Edge Certificates**에서 **Always Use HTTPS**가 **On**인지 확인합니다.
* **Cloudflare Workers(`npx wrangler deploy`)로 전환하는 경우**:
  * 기존 Pages의 `holo-paipu.cnabe.stream` 바인딩을 해제한 뒤 `wrangler.toml`의 `routes` 주석을 해제하고 `npx wrangler deploy`를 실행합니다.

---

## 보안 구조 및 운영 안내

* **클라이언트 완결 처리**: 모든 `.rec` 디코딩·변환은 브라우저 내부에서 실행되며 계정 정보·쿠키·외부 트래커를 사용하지 않습니다.
* **보안 응답 헤더**: `public/_headers`, `functions/api/rec.js`, `worker.js`, `api/rec.js`, `server.py` 전 구간에 엄격한 `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`를 적용합니다.
* **공용 도메인 오탐·오타 주의**: `*.pages.dev` / `*.workers.dev` 공용 도메인은 끝 글자 오타(`.pages.de` 등 무관한 외부 도메인 연결)나 백신/브라우저의 공용 도메인 오탐 위험이 있으므로, 외부 공유 시 커스텀 도메인(`https://holo-paipu.cnabe.stream`) 사용을 권장합니다.

---

## 패보 포맷 · API 명세 참고

* 상세 명세서: [`docs/PAIPU_API_SPEC.md`](docs/PAIPU_API_SPEC.md) (공식 CDN, `.rec` LZ4+MessagePack 구조, `ReplayRecordObject`/이벤트 태그, HTTP `/api/*` 명세, Tenhou/6 · NAGA · MJAI 변환 규격)
* URL 패턴: `https://jp-prd-replay.holo-jong.com/replay/{paipu_uuid}.rec`
* 인코딩: MessagePack-CSharp `Lz4Block` (ext type `99`) 압축된 `Majiang.ReplayRecordObject`
* 내부 마작 로그: `kobalab/Majiang` 호환 이벤트 시퀀스 (`Qipai`, `Zimo`, `GangZimo`, `NukidoraZimo`, `Dapai`, `Fulou`, `Gang`, `Kaigang`, `Kita`, `Lizhi`, `Hules`, `Pingju`, `Jieju`)
* 지원 규칙: **4인 마작(PF4)** 및 **3인 마작/산마(PF3, 북빼기 `f44` / MJAI `kita`·`nukidora`)** 모두 변환을 지원합니다.
  * 4인 마작: Epsilon AI Reviewer · NAGA · Mortal · Gokujan · Miai · Tenhou/6 뷰어 (NAGA 커스텀 분석은 회당 최대 30국 제한)
  * 3인 마작: Epsilon AI Reviewer (`TENHOU_3P`, 3인 배열·`kita` 자동 변환) · Gokujan · Tenhou/6 뷰어 · `mjai-reviewer3p` / `mortal-sanma` (NAGA · Mortal Web · Miai는 4인 마작 전용)

---

## 테스트 실행

```bash
python3 -m unittest discover -s tests -v
node tests/test_decoder_js.mjs
node tests/test_i18n.mjs
node tests/test_security.mjs
```
