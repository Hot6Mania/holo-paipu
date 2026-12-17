(() => {
  'use strict';

  const NAGA_URL = 'https://naga.dmv.nico/naga_report/order_form/?show_tab=1';
  const MORTAL_URL = 'https://mjai.ekyu.moe/';
  const GOKUJAN_URL = 'https://gokujan.com/';
  const MIAI_URL = 'https://riichi.miai.moe/';
  const MJAI_REVIEWER_REPO = 'https://github.com/Equim-chan/mjai-reviewer';
  const ALLOWED_EXTERNAL_ORIGINS = new Set([
    'https://naga.dmv.nico',
    'https://mjai.ekyu.moe',
    'https://gokujan.com',
    'https://riichi.miai.moe',
    'https://github.com',
    'https://tenhou.net',
  ]);

  const I18N = {
    ko: {
      pageTitle: 'HOLO PAIPU · 홀로마작 패보 → NAGA · Mortal · Gokujan · Miai · Epsilon 변환기',
      subtitle: '홀로라이브 마작(ホロじゃん) 패보 → NAGA · Mortal · Gokujan · Miai · Epsilon 변환기',
      inputLabel: '패보 ID 붙여넣기',
      inputPlaceholder: '예시: 3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1',
      fetchBtn: '불러오기',
      loading: '패보를 불러오는 중...',
      inputHint: '게임 내 [패보] → [ID 복사]로 복사한 문자열(UUID 또는 UUID@좌석)을 그대로 붙여넣으세요. 로그인 없이 바로 변환됩니다.',
      orDivider: '또는',
      dropTitle: '로컬 .rec 파일 열기 / 드래그 앤 드롭',
      dropSub: '브라우저 안에서 직접 디코딩되며 서버로 업로드되지 않습니다.',
      dlEpsilon: 'Epsilon (.mjson)',
      dlTenhou: 'Tenhou/6 JSON',
      dlMjai: 'MJAI (.mjson)',
      dlRaw: '원본 JSON',
      quickTitle: '원클릭 전체국 복사 후 이동',
      quickMeta: (total, seat, wind, name) => `전체 ${total}국 · 본인 자리: ${wind} (#${seat} · ${name})`,
      quickOpenNaga: '전체국 복사 후 NAGA 열기',
      quickOpenMortal: '전체국 복사 후 Mortal 열기',
      quickOpenGokujan: '전체국 복사 후 Gokujan 열기',
      quickOpenMiai: '전체국 복사 후 Miai 열기',
      quickOpenTenhou6: 'Tenhou/6 뷰어로 열기',
      quickDlEpsilon: 'Epsilon (.mjson) 저장',
      sanmaNotice: '3인 마작(산마) 패보로 변환되었습니다. Epsilon AI Reviewer(.mjson) · Gokujan · Miai · Tenhou/6 뷰어 · mjai-reviewer3p(mortal-sanma)에서 사용할 수 있습니다. (NAGA · Mortal Web은 4인 마작 전용)',
      playersHint: '플레이어 카드를 클릭하면 시점(POV) 및 Mortal · Gokujan · Miai 대상 플레이어 번호(0~3)를 변경할 수 있습니다.',
      playersHintSanma: '플레이어 카드를 클릭하면 시점(POV) 및 Gokujan · Miai · Tenhou/6 대상 플레이어 번호(0~2)를 변경할 수 있습니다.',
      roundsTitle: '국 선택',
      selAll: '전체',
      selEast: '동장',
      selSouth: '남장',
      selNone: '해제',
      anonLabel: '익명화 (A~Dさん)',
      anonLabelSanma: '익명화 (A~Cさん)',
      batchWarning: 'NAGA 커스텀 분석은 한 번에 최대 30국까지 제출할 수 있습니다. 30국 이하로 나누어 제출해 주세요.',
      nagaSanmaWarning: 'NAGA는 4인 마작 전용이므로 3인 마작 URL은 Tenhou/5 국별 뷰어 용도로만 사용하세요. AI 분석은 Epsilon(.mjson) · Gokujan · Miai · MJAI(mjai-reviewer3p)를 이용해 주세요.',
      tabNaga: 'NAGA (국별 URL)',
      tabMortal: 'Mortal · Gokujan · Miai · Epsilon',
      mortalFmtUrl: 'tenhou.net/6 뷰어 URL',
      mortalFmtTenhou: 'tenhou.net/6 JSON (Mortal · Gokujan · Miai)',
      mortalFmtEpsilon: 'Epsilon (.mjson)',
      mortalFmtMjai: 'MJAI JSONL (.mjson)',
      mortalPartialWarn: 'Mortal · Gokujan · Miai · Epsilon은 전체 국을 넣어야 순위 조건과 국 연속성까지 정확히 분석합니다. (국 선택에서 "전체" 추천)',
      mortalEastNotice: '4인 동풍전 패보입니다. Mortal 복기 시에만 동장→남장으로 자동 변환됩니다 (NAGA · Gokujan · Miai는 원본 동풍전 유지, Epsilon은 종료용 더미 1국 자동 추가). ⚠️ 동장→남장 변환 특성상 장풍패(東/南) 판단 기준에 왜곡이 생기며, 장풍패 화료 국 및 국 번호 충돌 국은 오류 방지를 위해 원래 장풍을 유지합니다.',
      mortalEastToggleLabel: 'Mortal용 동풍전 → 남장 변환 적용',
      mortalEastWarnDetail: 'Mortal은 반장전 모델이므로 동장→남장으로 변환해 제출합니다. 장풍패(東/南) 판단 기준에 왜곡이 발생할 수 있으며, 장풍패(場風)로 화료한 국과 변환 후 국 번호가 겹치는 국은 오류 방지를 위해 원래 장풍을 유지합니다. (Gokujan · Miai 버튼은 항상 원본 동풍전 그대로 복사합니다.)',
      mortalEastStats: (shifted, rw, col, total) => {
        const parts = [`남장 변환 ${shifted}/${total}국`];
        if (rw > 0) parts.push(`장풍패 유지 ${rw}국`);
        if (col > 0) parts.push(`충돌 유지 ${col}국`);
        return parts.join(' · ');
      },
      epsilonAdjustSummary: stats => {
        if (!stats || typeof stats !== 'object') return '';
        const parts = [];
        if (stats.kiriageCount > 0) parts.push(`절상 만관 천봉 점수 보정 ${stats.kiriageCount}회`);
        if (stats.doubleYakumanCount > 0) parts.push(`더블 역만 1배 보정 ${stats.doubleYakumanCount}회`);
        if (stats.fourKansHealedCount > 0) parts.push(`사깡산료 영상타패 보정 ${stats.fourKansHealedCount}국`);
        if (stats.nagashiAdjustedCount > 0) parts.push(`유국만관 정산 보정 ${stats.nagashiAdjustedCount}국`);
        if (stats.tripleRonConvertedCount > 0) parts.push(`삼가화료 유국 보정 ${stats.tripleRonConvertedCount}국`);
        if (stats.bridgeRoundCount > 0) parts.push(`연장 브리지 ${stats.bridgeRoundCount}국`);
        if (stats.closingRoundAppended) parts.push('동풍전/조기종료용 마무리 1국 추가');
        return parts.length ? `Epsilon 호환 보정 적용됨: ${parts.join(' · ')}` : '';
      },
      copyCli: 'CLI 복사',
      exportTitleNaga: 'NAGA 제출용 URL',
      exportTitleNagaSanma: 'Tenhou/5 국별 뷰어 URL (3인 마작)',
      exportTitleMortalUrl: 'Tenhou/6 웹 뷰어 URL (?tw 포함)',
      exportTitleMortalJson: 'Mortal · Gokujan · Miai 제출용 tenhou.net/6 JSON',
      exportTitleMortalJsonSanma: 'Gokujan · Miai · 3인 마작 tenhou.net/6 JSON (PF3)',
      exportTitleMortalEpsilon: 'Epsilon AI Reviewer용 MJAI (.mjson)',
      exportTitleMortalEpsilonSanma: 'Epsilon AI Reviewer용 3인 마작 MJAI (.mjson)',
      exportTitleMortalMjai: 'MJAI JSONL 이벤트 로그 (.mjson)',
      copyOpenNaga: '복사 후 NAGA 열기',
      copyOpenMortal: '복사 후 Mortal 열기',
      copyOpenGokujan: '복사 후 Gokujan 열기',
      copyOpenMiai: '복사 후 Miai 열기',
      copyOpenTenhou6: 'Tenhou/6 뷰어 열기',
      copyOpenRepo: '복사 후 mjai-reviewer 열기',
      copyBtnNaga: 'URL 복사',
      copyBtnUrl: 'URL 복사',
      copyBtnJson: 'JSON 복사',
      copyBtnMjai: 'MJAI 복사',
      dlTxt: 'TXT 저장',
      dlMortalJson: 'JSON 저장',
      dlEpsilonFile: '.epsilon.mjson 저장',
      dlMjson: '.mjson 저장',
      footerNote: '비공식 팬 도구 · 모든 디코딩과 변환은 브라우저에서 수행되며 계정 정보나 쿠키를 수집하지 않습니다.',
      sourceLink: '소스 코드 (GitHub)',
      seatLabel: ['동가', '남가', '서가', '북가'],
      povTag: '시점',
      honba: n => `${n}본장`,
      riichi: n => `공탁 ${n}`,
      copiedNaga: n => `${n}개 국의 NAGA URL을 복사했습니다. NAGA 분석 페이지에 그대로 붙여넣으세요.`,
      copiedNagaOpen: n => `${n}개 국의 NAGA URL을 복사하고 NAGA 페이지를 열었습니다. 바로 붙여넣으세요!`,
      copiedMortalUrl: (seat, wind, name) => `Tenhou/6 뷰어 URL(tw=${seat} · ${wind} ${name})을 복사했습니다.`,
      copiedMortal: (seat, wind, name) => `tenhou.net/6 JSON을 복사했습니다. Mortal · Gokujan · Miai에 붙여넣고 ${wind} (#${seat} · ${name})를 선택하세요.`,
      copiedMortalEast: (seat, wind, name) => `Mortal용 동풍전→남장 변환 JSON을 복사했습니다. Mortal에 붙여넣고 ${wind} (#${seat} · ${name})를 선택하세요. (장풍패 판단 왜곡 주의)`,
      copiedMortalSanma: (seat, wind, name) => `3인 마작 tenhou.net/6 JSON을 복사했습니다. Gokujan · Miai 등에 붙여넣고 ${wind} (#${seat} · ${name})를 선택하세요.`,
      copiedMortalOpen: (seat, wind, name) => `tenhou.net/6 JSON을 복사하고 Mortal(mjai.ekyu.moe)을 열었습니다! 붙여넣기 후 Target player = ${seat} (${wind} · ${name})를 선택하세요.`,
      copiedMortalEastOpen: (seat, wind, name) => `동풍전→남장 변환 JSON을 복사하고 Mortal(mjai.ekyu.moe)을 열었습니다! Target player = ${seat} (${wind} · ${name}) 선택 · 장풍패(東/南) 왜곡 주의`,
      copiedGokujanOpen: (seat, wind, name) => `tenhou.net/6 JSON을 복사하고 Gokujan(gokujan.com)을 열었습니다! 붙여넣기 후 관점 = ${wind} (#${seat} · ${name})를 선택하세요.`,
      copiedMiaiOpen: (seat, wind, name) => `tenhou.net/6 JSON을 복사하고 Miai(riichi.miai.moe)를 열었습니다! 붙여넣기 후 본인 자리 = ${wind} (#${seat} · ${name})를 선택하세요.`,
      downloadedEpsilon: (lines, adj) => `Epsilon용 .epsilon.mjson (${lines}줄)을 저장했습니다. Epsilon AI Reviewer의 [Choose a game record file]에서 바로 열어 분석하세요.${adj ? ` (${adj})` : ''}`,
      copiedEpsilon: lines => `Epsilon AI Reviewer용 MJAI JSONL (${lines}줄)을 복사했습니다.`,
      copiedMjai: lines => `MJAI JSONL (${lines}줄)을 복사했습니다.`,
      copiedMjaiOpen: lines => `MJAI JSONL (${lines}줄)을 복사하고 mjai-reviewer 페이지를 열었습니다.`,
      copiedCli: 'CLI 명령어를 복사했습니다.',
      mortalGuideUrl: (seat, wind, name) => `천봉 웹 뷰어(tenhou.net/6)에서 바로 재생하는 링크입니다 (시점: ${wind} #${seat} · ${name}). Mortal/Gokujan/Miai 분석은 "tenhou.net/6 JSON"을 사용하세요.`,
      mortalGuideTenhou: (seat, wind, name) => `Mortal(mjai.ekyu.moe) · Gokujan(gokujan.com) · Miai(riichi.miai.moe) 공용 tenhou.net/6 JSON입니다. 붙여넣기 후 대상 플레이어 "${seat}" (${wind} · ${name})를 선택하세요.`,
      mortalGuideTenhouSanma: (seat, wind, name) => `3인 마작(PF3 · 북빼기 f44 포함) tenhou.net/6 JSON입니다. Gokujan(gokujan.com) · Miai(riichi.miai.moe)에 붙여넣고 관점 "${seat}" (${wind} · ${name})를 선택하세요.`,
      mortalGuideEpsilon: lines => `Epsilon AI Reviewer 전용 MJAI JSONL (${lines}개 이벤트)입니다. 플레이어 이름·절상 만관(4판 30부/3판 60부)·동풍전 종료 조건 등을 천봉 규격에 맞게 자동 보정합니다. 저장 후 Epsilon의 [Choose a game record file]에서 여세요.`,
      mortalGuideEpsilonSanma: lines => `Epsilon AI Reviewer 3인 마작(TENHOU_3P) 전용 MJAI JSONL (${lines}개 이벤트, 3인 배열·kita·도라 순서·절상 만관 자동 보정)입니다. 저장 후 Epsilon의 [Choose a game record file]에서 여세요.`,
      mortalGuideMjai: (lines) => `Equim-chan/mjai-reviewer (convlog) 규격 MJAI JSONL (${lines}개 이벤트)입니다. 로컬 Mortal / MJAI 호환 분석 도구에 바로 사용할 수 있습니다.`,
      mortalGuideMjaiSanma: (lines) => `3인 마작(nukidora 포함) MJAI JSONL (${lines}개 이벤트)입니다. mjai-reviewer3p / mortal-sanma 호환 도구에 바로 사용할 수 있습니다. (Epsilon AI Reviewer는 "Epsilon (.mjson)"을 사용하세요.)`,
      copyFallback: '자동 복사가 제한된 브라우저입니다. 아래 입력칸을 길게 눌러 전체 선택·복사해 주세요.',
      emptySelection: '선택된 국이 없습니다.',
      loadedMsg: (n, id) => `패보 ${id} (${n}국) 변환 완료`,
      rankSuffix: r => `${r}위`,
      gameTitleHanchan: '홀로마작 4인 반장전',
      gameTitleTonpu: '홀로마작 4인 동풍전',
      gameTitleSanmaHanchan: '홀로마작 3인 반장전',
      gameTitleSanmaTonpu: '홀로마작 3인 동풍전',
      errors: {
        EMPTY_INPUT: () => '패보 ID를 입력해 주세요.',
        INVALID_INPUT: () => '유효한 홀로마작 패보 ID를 입력해 주세요.',
        UUID_NOT_FOUND: () => '홀로마작 패보 ID(예: 3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1)를 찾지 못했습니다.',
        INVALID_SEAT: () => '시점 좌석 번호(@seat)는 0~3 사이여야 합니다.',
        INVALID_UUID: () => '유효한 홀로마작 패보 UUID가 아닙니다.',
        REPLAY_NOT_FOUND: () => '해당 패보 ID를 찾을 수 없습니다. ID가 올바른지 또는 만료되지 않았는지 확인해 주세요.',
        PAYLOAD_TOO_LARGE: () => '패보 파일 크기가 허용 한도를 초과했습니다.',
        UPSTREAM_ERROR: p => `패보 서버 오류 (HTTP ${p?.status ?? '?'})`,
        UPSTREAM_UNREACHABLE: () => '패보 서버에 연결하지 못했습니다.',
        EMPTY_REPLAY: () => '패보 데이터가 비어 있습니다.',
        INVALID_RECORD: () => '유효한 홀로마작 패보(.rec) 형식이 아닙니다.',
        UNSUPPORTED_PLAYER_COUNT: p => `Tenhou/6 변환은 3인 또는 4인 마작만 지원합니다 (현재 ${p?.count ?? '?'}인 마작).`,
        INVALID_PLAYER_INFO: p => `${p?.expected ?? 4}인 마작 플레이어 정보가 부족합니다 (${p?.count ?? '?'}명).`,
        NO_ROUNDS: () => '패보에서 국 데이터를 찾지 못했습니다.',
        DECODE_FAILED: () => '.rec 패보 데이터를 디코딩하지 못했습니다. 파일이 손상되었을 수 있습니다.',
        FETCH_FAILED: () => '패보를 불러오지 못했습니다.',
        REC_PARSE_FAILED: () => '.rec 파일을 해석하지 못했습니다.',
      },
    },
    ja: {
      pageTitle: 'HOLO PAIPU · ホロじゃん牌譜 → NAGA・Mortal・Gokujan・Miai・Epsilon 変換ツール',
      subtitle: 'ホロライブ麻雀(ホロじゃん) 牌譜 → NAGA・Mortal・Gokujan・Miai・Epsilon 変換ツール',
      inputLabel: '牌譜IDを貼り付け',
      inputPlaceholder: '例: 3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1',
      fetchBtn: '読み込む',
      loading: '牌譜を取得中...',
      inputHint: 'ゲーム内「牌譜」→「IDコピー」の文字列(UUID または UUID@席番号)をそのまま貼り付けてください。ログイン不要です。',
      orDivider: 'または',
      dropTitle: 'ローカル .rec ファイルを開く / ドロップ',
      dropSub: 'ブラウザ内で直接デコードされ、サーバーには送信されません。',
      dlEpsilon: 'Epsilon (.mjson)',
      dlTenhou: 'Tenhou/6 JSON',
      dlMjai: 'MJAI (.mjson)',
      dlRaw: '生データ JSON',
      quickTitle: 'ワンクリックで全局コピーして開く',
      quickMeta: (total, seat, wind, name) => `全${total}局 · 対象: ${wind} (#${seat} · ${name})`,
      quickOpenNaga: '全局コピーしてNAGAを開く',
      quickOpenMortal: '全局コピーしてMortalを開く',
      quickOpenGokujan: '全局コピーしてGokujanを開く',
      quickOpenMiai: '全局コピーしてMiaiを開く',
      quickOpenTenhou6: 'Tenhou/6ビューアで開く',
      quickDlEpsilon: 'Epsilon (.mjson) を保存',
      sanmaNotice: '三人麻雀（三麻）牌譜として変換しました。Epsilon AI Reviewer（.mjson）・Gokujan・Miai・Tenhou/6ビューア・mjai-reviewer3p（mortal-sanma）で利用できます（NAGA・Mortal Webは四人麻雀専用）。',
      playersHint: 'プレイヤーカードをクリックすると視点(POV)と対象プレイヤー番号(0〜3)を切り替えられます。',
      playersHintSanma: 'プレイヤーカードをクリックすると視点(POV)と対象プレイヤー番号(0〜2)を切り替えられます。',
      roundsTitle: '局を選択',
      selAll: 'すべて',
      selEast: '東場',
      selSouth: '南場',
      selNone: '解除',
      anonLabel: '匿名化 (A〜Dさん)',
      anonLabelSanma: '匿名化 (A〜Cさん)',
      batchWarning: 'NAGAカスタム解析は一度に最大30局までです。30局以下に分けて提出してください。',
      nagaSanmaWarning: 'NAGAは四人麻雀専用のため、三人麻雀のURLはTenhou/5局別ビューア用としてご利用ください。AI解析にはEpsilon（.mjson）・Gokujan・Miai・MJAI（mjai-reviewer3p）をご利用ください。',
      tabNaga: 'NAGA (局別URL)',
      tabMortal: 'Mortal・Gokujan・Miai・Epsilon',
      mortalFmtUrl: 'tenhou.net/6 ビューアURL',
      mortalFmtTenhou: 'tenhou.net/6 JSON (Mortal・Gokujan・Miai)',
      mortalFmtEpsilon: 'Epsilon (.mjson)',
      mortalFmtMjai: 'MJAI JSONL (.mjson)',
      mortalPartialWarn: 'Mortal・Gokujan・Miai・Epsilonは全局を含めると順位条件・連続性まで正確に解析できます。',
      mortalEastNotice: '四人東風戦の牌譜です。Mortal提出時のみ東場→南場へ自動変換されます（NAGA・Gokujan・Miaiは東風戦のまま、Epsilonは終了用ダミー局を自動付与）。⚠️ 場風牌（東/南）の判断基準に歪みが生じ、場風牌での和了局や局番号が重複する局はエラー防止のため元の場風を維持します。',
      mortalEastToggleLabel: 'Mortal用 東風→南場変換を適用',
      mortalEastWarnDetail: 'Mortalは半荘戦モデルのため、東場→南場へ変換して提出します。場風牌（東/南）の判断基準に歪みが生じます。場風牌での和了局および変換後に局番号が重複する局はバグ防止のため元の場風を維持します。（Gokujan・Miaiボタンは常に元の東風戦のままコピーします）',
      mortalEastStats: (shifted, rw, col, total) => {
        const parts = [`南場変換 ${shifted}/${total}局`];
        if (rw > 0) parts.push(`場風維持 ${rw}局`);
        if (col > 0) parts.push(`重複維持 ${col}局`);
        return parts.join(' · ');
      },
      epsilonAdjustSummary: stats => {
        if (!stats || typeof stats !== 'object') return '';
        const parts = [];
        if (stats.kiriageCount > 0) parts.push(`切り上げ満貫を天鳳点数へ補正 ${stats.kiriageCount}回`);
        if (stats.doubleYakumanCount > 0) parts.push(`単独ダブル役満を1倍へ補正 ${stats.doubleYakumanCount}回`);
        if (stats.fourKansHealedCount > 0) parts.push(`四槓散了の嶺上打牌を補完 ${stats.fourKansHealedCount}局`);
        if (stats.nagashiAdjustedCount > 0) parts.push(`流し満貫精算を補正 ${stats.nagashiAdjustedCount}局`);
        if (stats.tripleRonConvertedCount > 0) parts.push(`三家和を途中流局へ補正 ${stats.tripleRonConvertedCount}局`);
        if (stats.bridgeRoundCount > 0) parts.push(`連荘ブリッジ ${stats.bridgeRoundCount}局`);
        if (stats.closingRoundAppended) parts.push('東風戦/早期終了用の終了ダミー1局を追加');
        return parts.length ? `Epsilon互換補正を適用済み: ${parts.join(' · ')}` : '';
      },
      copyCli: 'CLIコピー',
      exportTitleNaga: 'NAGA 提出用 URL',
      exportTitleNagaSanma: 'Tenhou/5 局別ビューア URL（三人麻雀）',
      exportTitleMortalUrl: 'Tenhou/6 ビューアURL (?tw付き)',
      exportTitleMortalJson: 'Mortal・Gokujan・Miai 提出用 tenhou.net/6 JSON',
      exportTitleMortalJsonSanma: 'Gokujan・Miai・三人麻雀用 tenhou.net/6 JSON (PF3)',
      exportTitleMortalEpsilon: 'Epsilon AI Reviewer 用 MJAI (.mjson)',
      exportTitleMortalEpsilonSanma: 'Epsilon AI Reviewer 用 三麻 MJAI (.mjson)',
      exportTitleMortalMjai: 'MJAI JSONL イベントログ (.mjson)',
      copyOpenNaga: 'コピーしてNAGAを開く',
      copyOpenMortal: 'コピーしてMortalを開く',
      copyOpenGokujan: 'コピーしてGokujanを開く',
      copyOpenMiai: 'コピーしてMiaiを開く',
      copyOpenTenhou6: 'Tenhou/6ビューアを開く',
      copyOpenRepo: 'コピーしてmjai-reviewerを開く',
      copyBtnNaga: 'URL コピー',
      copyBtnUrl: 'URL コピー',
      copyBtnJson: 'JSON コピー',
      copyBtnMjai: 'MJAI コピー',
      dlTxt: 'TXT 保存',
      dlMortalJson: 'JSON 保存',
      dlEpsilonFile: '.epsilon.mjson 保存',
      dlMjson: '.mjson 保存',
      footerNote: '非公式ファンツール・デコードと変換はブラウザ内で完結し、アカウント情報は収集しません。',
      sourceLink: 'ソースコード (GitHub)',
      seatLabel: ['東家', '南家', '西家', '北家'],
      povTag: '視点',
      honba: n => `${n}本場`,
      riichi: n => `供託 ${n}`,
      copiedNaga: n => `${n}局分のNAGA URLをコピーしました。NAGAの解析フォームに貼り付けてください。`,
      copiedNagaOpen: n => `${n}局分のNAGA URLをコピーしてNAGAを開きました。そのまま貼り付けてください！`,
      copiedMortalUrl: (seat, wind, name) => `Tenhou/6ビューアURL(tw=${seat} · ${wind} ${name})をコピーしました。`,
      copiedMortal: (seat, wind, name) => `tenhou.net/6 JSONをコピーしました。Mortal・Gokujan・Miaiに貼り付け、${wind} (#${seat} · ${name})を選択してください。`,
      copiedMortalEast: (seat, wind, name) => `Mortal用 東風→南場変換JSONをコピーしました。Mortalに貼り付け、${wind} (#${seat} · ${name})を選択してください。（場風牌の判断歪みに注意）`,
      copiedMortalSanma: (seat, wind, name) => `三人麻雀用 tenhou.net/6 JSONをコピーしました。Gokujan・Miai等に貼り付け、${wind} (#${seat} · ${name})を選択してください。`,
      copiedMortalOpen: (seat, wind, name) => `tenhou.net/6 JSONをコピーしてMortalを開きました！貼り付け後、Target player = ${seat} (${wind} · ${name})を選択してください。`,
      copiedMortalEastOpen: (seat, wind, name) => `東風→南場変換JSONをコピーしてMortalを開きました！Target player = ${seat} (${wind} · ${name}) を選択（場風牌の歪みに注意）`,
      copiedGokujanOpen: (seat, wind, name) => `tenhou.net/6 JSONをコピーしてGokujanを開きました！貼り付け後、視点 = ${wind} (#${seat} · ${name})を選択してください。`,
      copiedMiaiOpen: (seat, wind, name) => `tenhou.net/6 JSONをコピーしてMiai (riichi.miai.moe) を開きました！貼り付け後、視点 = ${wind} (#${seat} · ${name})を選択してください。`,
      downloadedEpsilon: (lines, adj) => `Epsilon用 .epsilon.mjson (${lines}行)を保存しました。Epsilon AI Reviewer の「Choose a game record file」から読み込んでください。${adj ? ` (${adj})` : ''}`,
      copiedEpsilon: lines => `Epsilon AI Reviewer 用 MJAI JSONL (${lines}行)をコピーしました。`,
      copiedMjai: lines => `MJAI JSONL (${lines}行)をコピーしました。`,
      copiedMjaiOpen: lines => `MJAI JSONL (${lines}行)をコピーしてmjai-reviewerを開きました。`,
      copiedCli: 'CLIコマンドをコピーしました。',
      mortalGuideUrl: (seat, wind, name) => `天鳳Webビューア(tenhou.net/6)で直接開くURLです（視点: ${wind} #${seat} · ${name}）。AI解析には「tenhou.net/6 JSON」を使用してください。`,
      mortalGuideTenhou: (seat, wind, name) => `Mortal・Gokujan・Miai 共通の tenhou.net/6 JSONです。貼り付け後に視点「${seat}」(${wind} · ${name})を選択してください。`,
      mortalGuideTenhouSanma: (seat, wind, name) => `三人麻雀（PF3・抜きドラ f44 対応）の tenhou.net/6 JSONです。Gokujan (gokujan.com)・Miai (riichi.miai.moe) に貼り付け、視点「${seat}」(${wind} · ${name})を選択してください。`,
      mortalGuideEpsilon: lines => `Epsilon AI Reviewer 専用 MJAI JSONL (${lines}イベント)です。プレイヤー名・切り上げ満貫（4翻30符/3翻60符）・東風戦終了条件などを天鳳仕様に合わせて自動補正します。保存後、Epsilonの「Choose a game record file」から開いてください。`,
      mortalGuideEpsilonSanma: lines => `Epsilon AI Reviewer 三人麻雀（TENHOU_3P）専用 MJAI JSONL (${lines}イベント・3人配列・kita・ドラ順・切り上げ満貫を自動補正)です。保存後、Epsilonの「Choose a game record file」から開いてください。`,
      mortalGuideMjai: (lines) => `Equim-chan/mjai-reviewer (convlog) 互換のMJAI JSONL (${lines}イベント)です。ローカルのMortalやMJAI対応ツールにそのまま渡せます。`,
      mortalGuideMjaiSanma: (lines) => `三人麻雀（nukidora対応）のMJAI JSONL (${lines}イベント)です。mjai-reviewer3p・mortal-sanma 互換ツールにそのまま渡せます。（Epsilon AI Reviewerには「Epsilon (.mjson)」をご利用ください。）`,
      copyFallback: '自動コピーが制限されています。下の欄を全選択してコピーしてください。',
      emptySelection: '局が選択されていません。',
      loadedMsg: (n, id) => `牌譜 ${id} (${n}局) の変換が完了しました`,
      rankSuffix: r => `${r}位`,
      gameTitleHanchan: 'ホロじゃん 四人南喰赤',
      gameTitleTonpu: 'ホロじゃん 四人東喰赤',
      gameTitleSanmaHanchan: 'ホロじゃん 三人南喰赤',
      gameTitleSanmaTonpu: 'ホロじゃん 三人東喰赤',
      errors: {
        EMPTY_INPUT: () => '牌譜IDを入力してください。',
        INVALID_INPUT: () => '有効なホロじゃん牌譜IDを入力してください。',
        UUID_NOT_FOUND: () => 'ホロじゃん牌譜ID（例: 3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1）が見つかりませんでした。',
        INVALID_SEAT: () => '視点の席番号（@seat）は 0〜3 の間で指定してください。',
        INVALID_UUID: () => '有効なホロじゃん牌譜UUIDではありません。',
        REPLAY_NOT_FOUND: () => '該当の牌譜IDが見つかりませんでした。IDが正しいか、期限切れでないか確認してください。',
        PAYLOAD_TOO_LARGE: () => '牌譜ファイルサイズが上限を超えています。',
        UPSTREAM_ERROR: p => `牌譜サーバーエラー (HTTP ${p?.status ?? '?'})`,
        UPSTREAM_UNREACHABLE: () => '牌譜サーバーに接続できませんでした。',
        EMPTY_REPLAY: () => '牌譜データが空です。',
        INVALID_RECORD: () => '有効なホロじゃん牌譜（.rec）形式ではありません。',
        UNSUPPORTED_PLAYER_COUNT: p => `Tenhou/6変換は三人麻雀または四人麻雀のみ対応しています（現在 ${p?.count ?? '?'}人麻雀）。`,
        INVALID_PLAYER_INFO: p => `${p?.expected ?? 4}人麻雀のプレイヤー情報が不足しています（${p?.count ?? '?'}人）。`,
        NO_ROUNDS: () => '牌譜から局データが見つかりませんでした。',
        DECODE_FAILED: () => '.rec 牌譜データをデコードできませんでした。ファイルが破損している可能性があります。',
        FETCH_FAILED: () => '牌譜を読み込めませんでした。',
        REC_PARSE_FAILED: () => '.rec ファイルを解析できませんでした。',
      },
    },
    'zh-TW': {
      pageTitle: 'HOLO PAIPU · hololive 麻將牌譜 → NAGA・Mortal・Gokujan・Miai・Epsilon 轉換工具',
      subtitle: 'hololive 麻將 (ホロじゃん) 牌譜 → NAGA・Mortal・Gokujan・Miai・Epsilon 轉換工具',
      inputLabel: '貼上牌譜 ID',
      inputPlaceholder: '範例：3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1',
      fetchBtn: '載入',
      loading: '正在載入牌譜...',
      inputHint: '請直接貼上遊戲內「牌譜」→「複製 ID」取得的字串（UUID 或 UUID@座位編號）。無需登入即可轉換。',
      orDivider: '或',
      dropTitle: '開啟 / 拖放本機 .rec 檔案',
      dropSub: '於瀏覽器內直接解碼，不會上傳至伺服器。',
      dlEpsilon: 'Epsilon (.mjson)',
      dlTenhou: 'Tenhou/6 JSON',
      dlMjai: 'MJAI (.mjson)',
      dlRaw: '原始 JSON',
      quickTitle: '一鍵複製全局並開啟',
      quickMeta: (total, seat, wind, name) => `共 ${total} 局 · 目標座位：${wind} (#${seat} · ${name})`,
      quickOpenNaga: '複製全局並開啟 NAGA',
      quickOpenMortal: '複製全局並開啟 Mortal',
      quickOpenGokujan: '複製全局並開啟 Gokujan',
      quickOpenMiai: '複製全局並開啟 Miai',
      quickOpenTenhou6: '以 Tenhou/6 檢視器開啟',
      quickDlEpsilon: '儲存 Epsilon (.mjson)',
      sanmaNotice: '已轉換為三人麻將（三麻）牌譜。可用於 Epsilon AI Reviewer（.mjson）、Gokujan、Miai、Tenhou/6 檢視器及 mjai-reviewer3p（mortal-sanma）。（NAGA、Mortal Web 僅支援四人麻將）',
      playersHint: '點擊玩家卡片即可切換視角（POV）與目標玩家編號（0～3）。',
      playersHintSanma: '點擊玩家卡片即可切換視角（POV）與目標玩家編號（0～2）。',
      roundsTitle: '選擇對局',
      selAll: '全選',
      selEast: '東場',
      selSouth: '南場',
      selNone: '清除',
      anonLabel: '匿名化 (A～Dさん)',
      anonLabelSanma: '匿名化 (A～Cさん)',
      batchWarning: 'NAGA 自訂分析單次最多可提交 30 局，請分批提交 30 局以內。',
      nagaSanmaWarning: 'NAGA 僅支援四人麻將，三人麻將 URL 僅供 Tenhou/5 單局檢視器使用。AI 分析請使用 Epsilon（.mjson）、Gokujan、Miai 或 MJAI（mjai-reviewer3p）。',
      tabNaga: 'NAGA (單局 URL)',
      tabMortal: 'Mortal・Gokujan・Miai・Epsilon',
      mortalFmtUrl: 'tenhou.net/6 檢視器 URL',
      mortalFmtTenhou: 'tenhou.net/6 JSON (Mortal・Gokujan・Miai)',
      mortalFmtEpsilon: 'Epsilon (.mjson)',
      mortalFmtMjai: 'MJAI JSONL (.mjson)',
      mortalPartialWarn: 'Mortal、Gokujan、Miai、Epsilon 建議提交完整全局，才能準確分析順位條件與對局連續性。',
      mortalEastNotice: '此為四人東風戰牌譜。僅在提交至 Mortal 時會自動將東場轉換為南場（NAGA、Gokujan、Miai 維持原始東風戰，Epsilon 則會自動補上結束用虛擬局）。⚠️ 場風牌（東／南）的判斷基準會產生偏差；以場風牌和了的局，以及轉換後局號重複的局，為避免錯誤將維持原場風。',
      mortalEastToggleLabel: '套用 Mortal 專用東風→南場轉換',
      mortalEastWarnDetail: '因 Mortal 為半莊戰模型，提交時會將東場轉換為南場。這會導致場風牌（東／南）的判斷基準產生偏差；以場風牌和了的局及轉換後局號重複的局，為防止錯誤將維持原場風。（Gokujan、Miai 按鈕一律複製原始東風戰牌譜。）',
      mortalEastStats: (shifted, rw, col, total) => {
        const parts = [`南場轉換 ${shifted}/${total} 局`];
        if (rw > 0) parts.push(`保留場風 ${rw} 局`);
        if (col > 0) parts.push(`保留重複 ${col} 局`);
        return parts.join(' · ');
      },
      epsilonAdjustSummary: stats => {
        if (!stats || typeof stats !== 'object') return '';
        const parts = [];
        if (stats.kiriageCount > 0) parts.push(`切上滿貫天鳳點數校正 ${stats.kiriageCount} 次`);
        if (stats.doubleYakumanCount > 0) parts.push(`雙倍役滿正規化為單倍 ${stats.doubleYakumanCount} 次`);
        if (stats.fourKansHealedCount > 0) parts.push(`四槓散了嶺上打牌補完 ${stats.fourKansHealedCount} 局`);
        if (stats.nagashiAdjustedCount > 0) parts.push(`流局滿貫結算校正 ${stats.nagashiAdjustedCount} 局`);
        if (stats.tripleRonConvertedCount > 0) parts.push(`三家和了轉中途流局 ${stats.tripleRonConvertedCount} 局`);
        if (stats.bridgeRoundCount > 0) parts.push(`連莊橋接 ${stats.bridgeRoundCount} 局`);
        if (stats.closingRoundAppended) parts.push('補上東風戰／提早結束用收尾 1 局');
        return parts.length ? `已套用 Epsilon 相容性校正：${parts.join(' · ')}` : '';
      },
      copyCli: '複製 CLI',
      exportTitleNaga: 'NAGA 提交用 URL',
      exportTitleNagaSanma: 'Tenhou/5 單局檢視器 URL（三人麻將）',
      exportTitleMortalUrl: 'Tenhou/6 網頁檢視器 URL（含 ?tw）',
      exportTitleMortalJson: 'Mortal・Gokujan・Miai 提交用 tenhou.net/6 JSON',
      exportTitleMortalJsonSanma: 'Gokujan・Miai・三人麻將用 tenhou.net/6 JSON (PF3)',
      exportTitleMortalEpsilon: 'Epsilon AI Reviewer 專用 MJAI (.mjson)',
      exportTitleMortalEpsilonSanma: 'Epsilon AI Reviewer 三人麻將專用 MJAI (.mjson)',
      exportTitleMortalMjai: 'MJAI JSONL 事件紀錄 (.mjson)',
      copyOpenNaga: '複製並開啟 NAGA',
      copyOpenMortal: '複製並開啟 Mortal',
      copyOpenGokujan: '複製並開啟 Gokujan',
      copyOpenMiai: '複製並開啟 Miai',
      copyOpenTenhou6: '開啟 Tenhou/6 檢視器',
      copyOpenRepo: '複製並開啟 mjai-reviewer',
      copyBtnNaga: '複製 URL',
      copyBtnUrl: '複製 URL',
      copyBtnJson: '複製 JSON',
      copyBtnMjai: '複製 MJAI',
      dlTxt: '儲存 TXT',
      dlMortalJson: '儲存 JSON',
      dlEpsilonFile: '儲存 .epsilon.mjson',
      dlMjson: '儲存 .mjson',
      footerNote: '非官方粉絲工具・所有解碼與轉換皆在瀏覽器內完成，不收集任何帳號資訊或 Cookie。',
      sourceLink: '原始碼 (GitHub)',
      seatLabel: ['東家', '南家', '西家', '北家'],
      povTag: '視角',
      honba: n => `${n}本場`,
      riichi: n => `供託 ${n}`,
      copiedNaga: n => `已複製 ${n} 局的 NAGA URL，請直接貼上至 NAGA 分析表單。`,
      copiedNagaOpen: n => `已複製 ${n} 局的 NAGA URL 並開啟 NAGA，請直接貼上！`,
      copiedMortalUrl: (seat, wind, name) => `已複製 Tenhou/6 檢視器 URL（tw=${seat} · ${wind} ${name}）。`,
      copiedMortal: (seat, wind, name) => `已複製 tenhou.net/6 JSON。貼上至 Mortal、Gokujan 或 Miai 後，請選擇 ${wind} (#${seat} · ${name})。`,
      copiedMortalEast: (seat, wind, name) => `已複製 Mortal 專用東風→南場轉換 JSON。貼上至 Mortal 後，請選擇 ${wind} (#${seat} · ${name})。（請注意場風牌判斷偏差）`,
      copiedMortalSanma: (seat, wind, name) => `已複製三人麻將 tenhou.net/6 JSON。貼上至 Gokujan、Miai 等工具後，請選擇 ${wind} (#${seat} · ${name})。`,
      copiedMortalOpen: (seat, wind, name) => `已複製 tenhou.net/6 JSON 並開啟 Mortal！貼上後請選擇 Target player = ${seat} (${wind} · ${name})。`,
      copiedMortalEastOpen: (seat, wind, name) => `已複製東風→南場轉換 JSON 並開啟 Mortal！請選擇 Target player = ${seat} (${wind} · ${name})（請注意場風牌偏差）`,
      copiedGokujanOpen: (seat, wind, name) => `已複製 tenhou.net/6 JSON 並開啟 Gokujan！貼上後請選擇視角 = ${wind} (#${seat} · ${name})。`,
      copiedMiaiOpen: (seat, wind, name) => `已複製 tenhou.net/6 JSON 並開啟 Miai (riichi.miai.moe)！貼上後請選擇視角 = ${wind} (#${seat} · ${name})。`,
      downloadedEpsilon: (lines, adj) => `已儲存 Epsilon 專用 .epsilon.mjson（共 ${lines} 行）。請在 Epsilon AI Reviewer 點選「Choose a game record file」開啟分析。${adj ? `（${adj}）` : ''}`,
      copiedEpsilon: lines => `已複製 Epsilon AI Reviewer 專用 MJAI JSONL（共 ${lines} 行）。`,
      copiedMjai: lines => `已複製 MJAI JSONL（共 ${lines} 行）。`,
      copiedMjaiOpen: lines => `已複製 MJAI JSONL（共 ${lines} 行）並開啟 mjai-reviewer 頁面。`,
      copiedCli: '已複製 CLI 指令。',
      mortalGuideUrl: (seat, wind, name) => `可直接在天鳳網頁檢視器（tenhou.net/6）播放的連結（視角：${wind} #${seat} · ${name}）。進行 AI 分析請使用「tenhou.net/6 JSON」。`,
      mortalGuideTenhou: (seat, wind, name) => `Mortal、Gokujan、Miai 共用的 tenhou.net/6 JSON。貼上後請選擇目標玩家「${seat}」（${wind} · ${name}）。`,
      mortalGuideTenhouSanma: (seat, wind, name) => `三人麻將（PF3、含拔北寶牌 f44）的 tenhou.net/6 JSON。請貼上至 Gokujan (gokujan.com) 或 Miai (riichi.miai.moe) 並選擇視角「${seat}」（${wind} · ${name}）。`,
      mortalGuideEpsilon: lines => `Epsilon AI Reviewer 專用 MJAI JSONL（共 ${lines} 個事件）。會自動依天鳳規格校正玩家名稱、切上滿貫（4番30符／3番60符）與東風戰結束條件。儲存後請在 Epsilon 點選「Choose a game record file」開啟。`,
      mortalGuideEpsilonSanma: lines => `Epsilon AI Reviewer 三人麻將（TENHOU_3P）專用 MJAI JSONL（共 ${lines} 個事件，自動校正 3 人陣列、kita、寶牌順序與切上滿貫）。儲存後請在 Epsilon 點選「Choose a game record file」開啟。`,
      mortalGuideMjai: (lines) => `相容於 Equim-chan/mjai-reviewer (convlog) 規格的 MJAI JSONL（共 ${lines} 個事件），可直接用於本機 Mortal 或其他支援 MJAI 的分析工具。`,
      mortalGuideMjaiSanma: (lines) => `三人麻將（含 nukidora）MJAI JSONL（共 ${lines} 個事件），可直接用於 mjai-reviewer3p／mortal-sanma 相容工具。（Epsilon AI Reviewer 請改用「Epsilon (.mjson)」。）`,
      copyFallback: '此瀏覽器限制自動複製，請全選下方欄位內容後手動複製。',
      emptySelection: '尚未選擇任何對局。',
      loadedMsg: (n, id) => `牌譜 ${id}（共 ${n} 局）轉換完成`,
      rankSuffix: r => `${r}位`,
      gameTitleHanchan: 'hololive 麻將 四人半莊戰',
      gameTitleTonpu: 'hololive 麻將 四人東風戰',
      gameTitleSanmaHanchan: 'hololive 麻將 三人半莊戰',
      gameTitleSanmaTonpu: 'hololive 麻將 三人東風戰',
      errors: {
        EMPTY_INPUT: () => '請輸入牌譜 ID。',
        INVALID_INPUT: () => '請輸入有效的 hololive 麻將牌譜 ID。',
        UUID_NOT_FOUND: () => '找不到 hololive 麻將牌譜 ID（範例：3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1）。',
        INVALID_SEAT: () => '視角座位編號（@seat）必須介於 0～3 之間。',
        INVALID_UUID: () => '無效的 hololive 麻將牌譜 UUID。',
        REPLAY_NOT_FOUND: () => '找不到該牌譜 ID，請確認 ID 是否正確或已過期。',
        PAYLOAD_TOO_LARGE: () => '牌譜檔案大小超出允許上限。',
        UPSTREAM_ERROR: p => `牌譜伺服器錯誤 (HTTP ${p?.status ?? '?'})`,
        UPSTREAM_UNREACHABLE: () => '無法連線至牌譜伺服器。',
        EMPTY_REPLAY: () => '牌譜資料為空。',
        INVALID_RECORD: () => '非有效的 hololive 麻將牌譜（.rec）格式。',
        UNSUPPORTED_PLAYER_COUNT: p => `Tenhou/6 轉換僅支援三人或四人麻將（目前為 ${p?.count ?? '?'} 人麻將）。`,
        INVALID_PLAYER_INFO: p => `${p?.expected ?? 4} 人麻將的玩家資訊不足（僅 ${p?.count ?? '?'} 人）。`,
        NO_ROUNDS: () => '在牌譜中找不到任何對局資料。',
        DECODE_FAILED: () => '無法解碼 .rec 牌譜資料，檔案可能已損毀。',
        FETCH_FAILED: () => '無法載入牌譜。',
        REC_PARSE_FAILED: () => '無法解析 .rec 檔案。',
      },
    },
    en: {
      pageTitle: 'HOLO PAIPU · HoloMahjong Replay → NAGA · Mortal · Gokujan · Miai · Epsilon Converter',
      subtitle: 'HoloMahjong (Holo-Jan) Replay → NAGA · Mortal · Gokujan · Miai · Epsilon Converter',
      inputLabel: 'Paste Replay ID',
      inputPlaceholder: 'Example: 3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1',
      fetchBtn: 'Load',
      loading: 'Fetching replay...',
      inputHint: 'Paste the copied Replay ID (UUID or UUID@seat) from in-game Paipu. No login required.',
      orDivider: 'or',
      dropTitle: 'Open or Drop local .rec file',
      dropSub: 'Decoded locally in your browser; nothing is uploaded.',
      dlEpsilon: 'Epsilon (.mjson)',
      dlTenhou: 'Tenhou/6 JSON',
      dlMjai: 'MJAI (.mjson)',
      dlRaw: 'Raw JSON',
      quickTitle: 'One-Click Copy Full Game & Open',
      quickMeta: (total, seat, wind, name) => `All ${total} rounds · POV: ${wind} (#${seat} · ${name})`,
      quickOpenNaga: 'Copy All & Open NAGA',
      quickOpenMortal: 'Copy All & Open Mortal',
      quickOpenGokujan: 'Copy All & Open Gokujan',
      quickOpenMiai: 'Copy All & Open Miai',
      quickOpenTenhou6: 'Open in Tenhou/6 Viewer',
      quickDlEpsilon: 'Save for Epsilon (.mjson)',
      sanmaNotice: 'Converted as a 3-player (Sanma) replay. Compatible with Epsilon AI Reviewer (.mjson), Gokujan, Miai, Tenhou/6 Viewer, and mjai-reviewer3p (mortal-sanma). (NAGA and Mortal Web support 4-player only.)',
      playersHint: 'Click any player card to set your POV and target player index (0–3).',
      playersHintSanma: 'Click any player card to set your POV and target player index (0–2).',
      roundsTitle: 'Select Rounds',
      selAll: 'All',
      selEast: 'East',
      selSouth: 'South',
      selNone: 'None',
      anonLabel: 'Anonymize (A–D)',
      anonLabelSanma: 'Anonymize (A–C)',
      batchWarning: 'NAGA custom analysis accepts up to 30 rounds per submission. Please split larger batches.',
      nagaSanmaWarning: 'NAGA supports 4-player only. Use these per-round URLs for the Tenhou/5 viewer, or use Epsilon (.mjson) / Gokujan / Miai / MJAI (mjai-reviewer3p) for 3P AI analysis.',
      tabNaga: 'NAGA (Per-round URLs)',
      tabMortal: 'Mortal · Gokujan · Miai · Epsilon',
      mortalFmtUrl: 'tenhou.net/6 Viewer URL',
      mortalFmtTenhou: 'tenhou.net/6 JSON (Mortal · Gokujan · Miai)',
      mortalFmtEpsilon: 'Epsilon (.mjson)',
      mortalFmtMjai: 'MJAI JSONL (.mjson)',
      mortalPartialWarn: 'For accurate placement/All-Last evaluation and continuity, submit the full game.',
      mortalEastNotice: '4-player East-only replay. Automatically converted to South round ONLY for Mortal (NAGA, Gokujan, and Miai keep the original East format; Epsilon appends a synthetic closing round). ⚠️ Round-wind (East/South) judgment is distorted; hands won with prevalent wind or colliding round numbers stay in their original round to prevent errors.',
      mortalEastToggleLabel: 'Apply East→South conversion for Mortal',
      mortalEastWarnDetail: 'Mortal expects Hanchan (South) logs, so East rounds are shifted to South rounds. Round-wind (East/South) judgment will be distorted; hands won with prevalent wind or colliding round numbers stay unchanged to prevent errors. (Gokujan & Miai buttons always copy the original East log.)',
      mortalEastStats: (shifted, rw, col, total) => {
        const parts = [`Shifted ${shifted}/${total}`];
        if (rw > 0) parts.push(`Wind kept ${rw}`);
        if (col > 0) parts.push(`Collision kept ${col}`);
        return parts.join(' · ');
      },
      epsilonAdjustSummary: stats => {
        if (!stats || typeof stats !== 'object') return '';
        const parts = [];
        if (stats.kiriageCount > 0) parts.push(`Kiriage Mangan adjusted (${stats.kiriageCount})`);
        if (stats.doubleYakumanCount > 0) parts.push(`Double Yakuman normalized (${stats.doubleYakumanCount})`);
        if (stats.fourKansHealedCount > 0) parts.push(`4-Kan abort rinshan padded (${stats.fourKansHealedCount})`);
        if (stats.nagashiAdjustedCount > 0) parts.push(`Nagashi Mangan adjusted (${stats.nagashiAdjustedCount})`);
        if (stats.tripleRonConvertedCount > 0) parts.push(`Triple Ron converted to abort (${stats.tripleRonConvertedCount})`);
        if (stats.bridgeRoundCount > 0) parts.push(`Bridge rounds (${stats.bridgeRoundCount})`);
        if (stats.closingRoundAppended) parts.push('Synthetic closing round appended');
        return parts.length ? `Epsilon compatibility adjustments: ${parts.join(' · ')}` : '';
      },
      copyCli: 'Copy CLI',
      exportTitleNaga: 'NAGA Submission URLs',
      exportTitleNagaSanma: 'Tenhou/5 Per-Round Viewer URLs (3P Sanma)',
      exportTitleMortalUrl: 'Tenhou/6 Web Viewer URL (with ?tw)',
      exportTitleMortalJson: 'Mortal · Gokujan · Miai tenhou.net/6 JSON',
      exportTitleMortalJsonSanma: 'Gokujan · Miai · 3P Sanma tenhou.net/6 JSON (PF3)',
      exportTitleMortalEpsilon: 'Epsilon AI Reviewer MJAI (.mjson)',
      exportTitleMortalEpsilonSanma: 'Epsilon AI Reviewer 3P Sanma MJAI (.mjson)',
      exportTitleMortalMjai: 'MJAI JSONL Event Stream (.mjson)',
      copyOpenNaga: 'Copy & Open NAGA',
      copyOpenMortal: 'Copy & Open Mortal',
      copyOpenGokujan: 'Copy & Open Gokujan',
      copyOpenMiai: 'Copy & Open Miai',
      copyOpenTenhou6: 'Open Tenhou/6 Viewer',
      copyOpenRepo: 'Copy & Open mjai-reviewer',
      copyBtnNaga: 'Copy URLs',
      copyBtnUrl: 'Copy URL',
      copyBtnJson: 'Copy JSON',
      copyBtnMjai: 'Copy MJAI',
      dlTxt: 'Save TXT',
      dlMortalJson: 'Save JSON',
      dlEpsilonFile: 'Save .epsilon.mjson',
      dlMjson: 'Save .mjson',
      footerNote: 'Unofficial fan tool. Decoding runs in-browser with no account data or cookies stored.',
      sourceLink: 'Source Code (GitHub)',
      seatLabel: ['East', 'South', 'West', 'North'],
      povTag: 'POV',
      honba: n => `${n} honba`,
      riichi: n => `${n} sticks`,
      copiedNaga: n => `Copied ${n} NAGA round URL(s). Paste directly into NAGA custom analysis.`,
      copiedNagaOpen: n => `Copied ${n} NAGA URL(s) and opened NAGA. Paste directly into the form!`,
      copiedMortalUrl: (seat, wind, name) => `Copied Tenhou/6 viewer URL (tw=${seat} · ${wind} ${name}).`,
      copiedMortal: (seat, wind, name) => `Copied tenhou.net/6 JSON. Paste into Mortal, Gokujan, or Miai and select ${wind} (#${seat} · ${name}).`,
      copiedMortalEast: (seat, wind, name) => `Copied East→South converted JSON for Mortal. Select ${wind} (#${seat} · ${name}). (Note: round-wind judgment is distorted.)`,
      copiedMortalSanma: (seat, wind, name) => `Copied 3-player tenhou.net/6 JSON. Paste into Gokujan or Miai and select ${wind} (#${seat} · ${name}).`,
      copiedMortalOpen: (seat, wind, name) => `Copied tenhou.net/6 JSON and opened Mortal! Paste and select Target player = ${seat} (${wind} · ${name}).`,
      copiedMortalEastOpen: (seat, wind, name) => `Copied East→South converted JSON and opened Mortal! Select Target player = ${seat} (${wind} · ${name}). (Round-wind distortion applies.)`,
      copiedGokujanOpen: (seat, wind, name) => `Copied tenhou.net/6 JSON and opened Gokujan! Paste and select perspective = ${wind} (#${seat} · ${name}).`,
      copiedMiaiOpen: (seat, wind, name) => `Copied tenhou.net/6 JSON and opened Miai (riichi.miai.moe)! Paste and select ${wind} (#${seat} · ${name}).`,
      downloadedEpsilon: (lines, adj) => `Saved .epsilon.mjson (${lines} lines). Open it via "Choose a game record file" in Epsilon AI Reviewer.${adj ? ` (${adj})` : ''}`,
      copiedEpsilon: lines => `Copied Epsilon AI Reviewer MJAI JSONL (${lines} lines).`,
      copiedMjai: lines => `Copied MJAI JSONL (${lines} lines).`,
      copiedMjaiOpen: lines => `Copied MJAI JSONL (${lines} lines) and opened mjai-reviewer.`,
      copiedCli: 'Copied CLI command.',
      mortalGuideUrl: (seat, wind, name) => `Direct Tenhou/6 web viewer URL (POV: ${wind} #${seat} · ${name}). For AI reviews, use "tenhou.net/6 JSON".`,
      mortalGuideTenhou: (seat, wind, name) => `Raw tenhou.net/6 JSON for Mortal, Gokujan, and Miai. Pick Target Player "${seat}" (${wind} · ${name}) once after pasting.`,
      mortalGuideTenhouSanma: (seat, wind, name) => `3-player Sanma (PF3, kita f44) tenhou.net/6 JSON for Gokujan (gokujan.com) and Miai (riichi.miai.moe). Select perspective "${seat}" (${wind} · ${name}) after pasting.`,
      mortalGuideEpsilon: lines => `Epsilon AI Reviewer MJAI JSONL (${lines} events). Includes player names and auto-reconciles Kiriage Mangan (4h30f/3h60f) and East-only closing rules for Tenhou validation. Save and load via "Choose a game record file" in Epsilon.`,
      mortalGuideEpsilonSanma: lines => `Epsilon AI Reviewer 3P Sanma (TENHOU_3P) MJAI JSONL (${lines} events, 3-seat arrays, kita, kan-dora order, and Kiriage Mangan auto-adjusted). Save and load via "Choose a game record file" in Epsilon.`,
      mortalGuideMjai: (lines) => `Standard MJAI JSONL (${lines} events, compatible with Equim-chan/mjai-reviewer & local Mortal engines).`,
      mortalGuideMjaiSanma: (lines) => `3-player MJAI JSONL (${lines} events, includes nukidora; compatible with mjai-reviewer3p & mortal-sanma). (For Epsilon AI Reviewer, use "Epsilon (.mjson)".)`,
      copyFallback: 'Auto-copy unavailable here. Select all in the box below and copy manually.',
      emptySelection: 'No rounds selected.',
      loadedMsg: (n, id) => `Converted replay ${id} (${n} rounds)`,
      rankSuffix: r => `#${r}`,
      gameTitleHanchan: 'HoloMahjong 4P Hanchan',
      gameTitleTonpu: 'HoloMahjong 4P Tonpuusen',
      gameTitleSanmaHanchan: 'HoloMahjong 3P Hanchan',
      gameTitleSanmaTonpu: 'HoloMahjong 3P Tonpuusen',
      errors: {
        EMPTY_INPUT: () => 'Please enter a Replay ID.',
        INVALID_INPUT: () => 'Please enter a valid HoloMahjong Replay ID.',
        UUID_NOT_FOUND: () => 'Could not find a HoloMahjong Replay ID (e.g. 3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1).',
        INVALID_SEAT: () => 'POV seat number (@seat) must be between 0 and 3.',
        INVALID_UUID: () => 'Invalid HoloMahjong replay UUID.',
        REPLAY_NOT_FOUND: () => 'Replay ID not found. Please check that the ID is valid and has not expired.',
        PAYLOAD_TOO_LARGE: () => 'Replay file exceeds the maximum allowed size.',
        UPSTREAM_ERROR: p => `Replay server error (HTTP ${p?.status ?? '?'})`,
        UPSTREAM_UNREACHABLE: () => 'Could not connect to the replay server.',
        EMPTY_REPLAY: () => 'Replay data is empty.',
        INVALID_RECORD: () => 'Not a valid HoloMahjong replay (.rec) format.',
        UNSUPPORTED_PLAYER_COUNT: p => `Only 3-player or 4-player mahjong is supported for Tenhou/6 conversion (got ${p?.count ?? '?'}-player).`,
        INVALID_PLAYER_INFO: p => `Incomplete ${p?.expected ?? 4}-player information (found ${p?.count ?? '?'}).`,
        NO_ROUNDS: () => 'No round data found in the replay.',
        DECODE_FAILED: () => 'Failed to decode .rec replay data. The file may be corrupted.',
        FETCH_FAILED: () => 'Failed to load replay.',
        REC_PARSE_FAILED: () => 'Failed to parse .rec file.',
      },
    },
  };

  const LANG_STORAGE_KEY = 'holo_paipu_lang';
  const DEFAULT_LANG = 'ja';

  function normalizeLang(raw) {
    if (!raw) return null;
    const trimmed = String(raw).trim();
    if (trimmed in I18N) return trimmed;
    const lower = trimmed.toLowerCase();
    if (lower in I18N) return lower;
    if (lower === 'zh-tw' || lower === 'zh-hant' || lower === 'zh-hk' || lower === 'zh-mo' || lower === 'zh') {
      return 'zh-TW';
    }
    return null;
  }

  function detectInitialLang() {
    try {
      const paramLang = normalizeLang(new URLSearchParams(window.location.search).get('lang'));
      if (paramLang) return paramLang;
    } catch {}
    try {
      const saved = normalizeLang(window.localStorage.getItem(LANG_STORAGE_KEY));
      if (saved) return saved;
    } catch {}
    return DEFAULT_LANG;
  }

  const state = {
    lang: detectInitialLang(),
    mode: 'naga',        // 'naga' | 'mortal'
    mortalFmt: 'tenhou', // 'tenhou' | 'url' | 'epsilon' | 'mjai'
    rawRecord: null,
    tenhou: null,
    roundMeta: null,
    playerCount: 4,
    players: [],
    finalScores: null,
    finalRanks: null,
    lookSeat: null,
    rounds: [],
    selected: new Set(),
    anonymous: false,
    mortalEastToSouth: true,
    status: null,        // null | { kind: 'loading' } | { kind: 'loaded', count, ref } | { kind: 'error', code, params, fallback }
    copyFeedback: null,  // null | { key, args }
    quickFeedback: null, // null | { key, args }
  };

  const $ = id => document.getElementById(id);
  const el = {
    form: $('fetch-form'),
    input: $('paipu-input'),
    fetchBtn: $('fetch-btn'),
    dropZone: $('drop-zone'),
    recFile: $('rec-file'),
    statusBox: $('status-box'),
    resultSection: $('result-section'),
    sanmaNotice: $('sanma-notice'),
    quickMeta: $('quick-meta'),
    quickNagaBtn: $('quick-naga-btn'),
    quickMortalBtn: $('quick-mortal-btn'),
    quickGokujanBtn: $('quick-gokujan-btn'),
    quickMiaiBtn: $('quick-miai-btn'),
    quickTenhou6Btn: $('quick-tenhou6-btn'),
    quickEpsilonBtn: $('quick-epsilon-btn'),
    mortalEastQuickNotice: $('mortal-east-quick-notice'),
    quickFeedback: $('quick-feedback'),
    ruleBadge: $('rule-badge'),
    gameTitle: $('game-title'),
    gameMeta: $('game-meta'),
    playersGrid: $('players-grid'),
    playersHint: $('players-hint'),
    selectedCount: $('selected-count'),
    batchWarning: $('batch-warning'),
    roundsList: $('rounds-list'),
    anonToggle: $('anon-toggle'),
    anonLabel: $('anon-label'),
    mortalPanel: $('mortal-panel'),
    mortalSeatBar: $('mortal-seat-bar'),
    mortalPartialWarn: $('mortal-partial-warn'),
    epsilonAdjustBox: $('epsilon-adjust-box'),
    mortalEastBox: $('mortal-east-box'),
    mortalEastToggle: $('mortal-east-toggle'),
    mortalEastStats: $('mortal-east-stats'),
    mortalGuide: $('mortal-guide'),
    mortalCliCmd: $('mortal-cli-cmd'),
    copyCliBtn: $('copy-cli-btn'),
    exportTitle: $('export-title'),
    outputUrls: $('output-urls'),
    copyOpenBtn: $('copy-open-btn'),
    copyOpenGokujanBtn: $('copy-open-gokujan-btn'),
    copyOpenMiaiBtn: $('copy-open-miai-btn'),
    copyBtn: $('copy-btn'),
    dlExportBtn: $('dl-export-btn'),
    copyFeedback: $('copy-feedback'),
    dlEpsilonBtn: $('dl-epsilon-btn'),
    dlTenhouBtn: $('dl-tenhou-btn'),
    dlMjaiBtn: $('dl-mjai-btn'),
    dlRawBtn: $('dl-raw-btn'),
    selAll: $('sel-all'),
    selEast: $('sel-east'),
    selSouth: $('sel-south'),
    selNone: $('sel-none'),
  };

  function t(key) {
    return I18N[state.lang][key];
  }

  function activeTargetSeat() {
    return state.lookSeat !== null ? state.lookSeat : 0;
  }

  function activeTargetName() {
    const seat = activeTargetSeat();
    if (state.anonymous) {
      return ['Aさん', 'Bさん', 'Cさん', 'Dさん'][seat] || `Player ${seat}`;
    }
    return state.players[seat]?.name || `Player ${seat}`;
  }

  function activeTargetWind() {
    const seats = t('seatLabel');
    return seats[activeTargetSeat()] || '';
  }

  function formatErrorMessage(code, params = null, fallbackCode = 'FETCH_FAILED') {
    const errors = I18N[state.lang].errors || {};
    if (code && typeof errors[code] === 'function') {
      return errors[code](params);
    }
    if (fallbackCode && typeof errors[fallbackCode] === 'function') {
      return errors[fallbackCode](params);
    }
    return '';
  }

  function resolveFeedbackText(fb) {
    if (!fb) return '';
    const entry = t(fb.key);
    if (typeof entry === 'string') return entry;
    if (typeof entry !== 'function') return '';
    if (fb.seat !== undefined) {
      const wind = (t('seatLabel') || [])[fb.seat] || '';
      return entry(fb.seat, wind, fb.name);
    }
    if (fb.count !== undefined) return entry(fb.count);
    if (fb.lines !== undefined) {
      if (fb.stats !== undefined) {
        const adjText = t('epsilonAdjustSummary')(fb.stats);
        return entry(fb.lines, adjText);
      }
      return entry(fb.lines);
    }
    return entry();
  }

  function renderStatus() {
    const st = state.status;
    if (!st) {
      el.statusBox.textContent = '';
      el.statusBox.classList.remove('error');
      el.statusBox.classList.add('hidden');
      return;
    }
    let msg = '';
    let isError = false;
    if (st.kind === 'loading') {
      msg = t('loading');
    } else if (st.kind === 'loaded') {
      msg = t('loadedMsg')(st.count, st.ref);
    } else if (st.kind === 'error') {
      isError = true;
      msg = formatErrorMessage(st.code, st.params, st.fallbackCode);
    }
    el.statusBox.textContent = msg;
    el.statusBox.classList.toggle('error', isError);
    el.statusBox.classList.remove('hidden');
  }

  function setStatus(statusObj) {
    state.status = statusObj;
    renderStatus();
  }

  function renderFeedback() {
    el.copyFeedback.textContent = resolveFeedbackText(state.copyFeedback);
    el.quickFeedback.textContent = resolveFeedbackText(state.quickFeedback);
  }

  function setCopyFeedback(fb) {
    state.copyFeedback = fb;
    el.copyFeedback.textContent = resolveFeedbackText(fb);
  }

  function setQuickFeedback(fb) {
    state.quickFeedback = fb;
    el.quickFeedback.textContent = resolveFeedbackText(fb);
  }

  function localizeGameTitle(tenhou) {
    const rawTitle = tenhou.title?.[0] || '';
    if (rawTitle === 'ホロじゃん 四人南喰赤') return t('gameTitleHanchan');
    if (rawTitle === 'ホロじゃん 四人東喰赤') return t('gameTitleTonpu');
    if (rawTitle === 'ホロじゃん 三人南喰赤') return t('gameTitleSanmaHanchan');
    if (rawTitle === 'ホロじゃん 三人東喰赤') return t('gameTitleSanmaTonpu');
    const isSanma = state.playerCount === 3 || tenhou.ratingc === 'PF3' || (tenhou.rule?.disp || '').includes('三');
    const isEast = (tenhou.rule?.disp || rawTitle).includes('東');
    if (isSanma) return isEast ? t('gameTitleSanmaTonpu') : t('gameTitleSanmaHanchan');
    if (rawTitle) return rawTitle;
    return isEast ? t('gameTitleTonpu') : t('gameTitleHanchan');
  }

  function applyI18n() {
    document.documentElement.lang = state.lang;
    if (typeof I18N[state.lang].pageTitle === 'string') {
      document.title = I18N[state.lang].pageTitle;
    }
    document.querySelectorAll('[data-i18n]').forEach(node => {
      const k = node.getAttribute('data-i18n');
      if (typeof I18N[state.lang][k] === 'string') {
        node.textContent = I18N[state.lang][k];
      }
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(node => {
      const k = node.getAttribute('data-i18n-placeholder');
      if (typeof I18N[state.lang][k] === 'string') {
        node.setAttribute('placeholder', I18N[state.lang][k]);
      }
    });
    document.querySelectorAll('.lang-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.lang === state.lang);
    });
    if (state.tenhou) {
      state.rounds = HoloPaipu.buildNagaRounds(state.tenhou, state.lang);
      renderSummary();
      renderRounds();
      renderOutput();
    } else {
      updateExportChrome();
    }
    renderStatus();
    renderFeedback();
  }

  function loadRecBytes(bytes, paipuId, lookSeat = null) {
    const rawRecord = HoloPaipu.decodeReplayBytes(bytes);
    const converted = HoloPaipu.convertReplayToTenhou(rawRecord, paipuId);
    const playerCount = converted.playerCount || converted.players.length || 4;
    state.rawRecord = rawRecord;
    state.tenhou = converted.tenhou;
    state.roundMeta = Array.isArray(converted.roundMeta) ? converted.roundMeta : null;
    state.playerCount = playerCount;
    state.players = converted.players;
    state.finalScores = converted.finalScores;
    state.finalRanks = converted.finalRanks;
    state.lookSeat = lookSeat !== null && lookSeat >= 0 && lookSeat < playerCount
      ? (lookSeat - converted.qijia + playerCount) % playerCount
      : 0;
    if (playerCount === 3) {
      state.mode = 'mortal';
      state.mortalFmt = 'tenhou';
    }
    state.mortalEastToSouth = true;
    if (el.mortalEastToggle) el.mortalEastToggle.checked = true;
    state.rounds = HoloPaipu.buildNagaRounds(converted.tenhou, state.lang);
    state.selected = new Set(state.rounds.map(r => r.index));

    renderSummary();
    renderRounds();
    renderOutput();
    el.resultSection.classList.remove('hidden');
    setCopyFeedback(null);
    setQuickFeedback(null);
    setStatus({ kind: 'loaded', count: state.rounds.length, ref: converted.tenhou.ref });
  }

  function setTargetSeat(seatIdx) {
    state.lookSeat = seatIdx;
    renderSummary();
    renderRounds();
    renderOutput();
  }

  function renderSummary() {
    const isSanma = state.playerCount === 3;
    el.ruleBadge.textContent = state.tenhou.rule?.disp || (isSanma ? '三南喰赤' : '四南喰赤');
    el.gameTitle.textContent = localizeGameTitle(state.tenhou);
    const timeStr = state.tenhou.title?.[1] ? ` · ${state.tenhou.title[1]}` : '';
    el.gameMeta.textContent = `${state.tenhou.ref}${timeStr}`;

    el.playersGrid.innerHTML = '';
    el.playersGrid.classList.toggle('sanma', isSanma);
    if (el.playersHint) {
      el.playersHint.textContent = isSanma ? t('playersHintSanma') : t('playersHint');
    }
    if (el.anonLabel) {
      el.anonLabel.textContent = isSanma ? t('anonLabelSanma') : t('anonLabel');
    }
    const seats = t('seatLabel');
    state.players.forEach((p, idx) => {
      const card = document.createElement('div');
      card.className = 'player-card' + (state.lookSeat === idx ? ' pov' : '');
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');

      const rankText = state.finalRanks ? t('rankSuffix')(state.finalRanks[idx]) : '';
      const povBadge = state.lookSeat === idx ? ` · ${t('povTag')}` : '';
      const scoreText = state.finalScores ? `${state.finalScores[idx].toLocaleString()} pt` : '';

      const top = document.createElement('div');
      top.className = 'player-top';
      top.textContent = `#${idx} ${seats[idx]}${povBadge} ${rankText}`.trim();

      const nameEl = document.createElement('div');
      nameEl.className = 'player-name';
      nameEl.textContent = p.name;
      nameEl.title = p.name;

      const scoreEl = document.createElement('div');
      scoreEl.className = 'player-score';
      scoreEl.textContent = scoreText;

      card.append(top, nameEl, scoreEl);
      card.addEventListener('click', () => setTargetSeat(idx));
      card.addEventListener('keydown', ev => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          setTargetSeat(idx);
        }
      });
      el.playersGrid.appendChild(card);
    });
  }

  function renderRounds() {
    el.roundsList.innerHTML = '';
    const pov = state.lookSeat;
    state.rounds.forEach(r => {
      const li = document.createElement('li');
      const isSelected = state.selected.has(r.index);
      li.className = 'round-item' + (isSelected ? ' selected' : '');

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = isSelected;
      cb.addEventListener('change', () => {
        if (cb.checked) state.selected.add(r.index);
        else state.selected.delete(r.index);
        li.classList.toggle('selected', cb.checked);
        renderOutput();
      });

      const labelWrap = document.createElement('div');
      labelWrap.className = 'round-label';
      labelWrap.textContent = r.label || (state.lang === 'ko' ? r.labelKo : state.lang === 'en' ? r.labelEn : state.lang === 'zh-TW' ? (r.labelZhTw || r.labelJa) : r.labelJa);
      const extras = [];
      if (r.honba > 0) extras.push(t('honba')(r.honba));
      if (r.riichiSticks > 0) extras.push(t('riichi')(r.riichiSticks));
      if (extras.length) {
        const sub = document.createElement('span');
        sub.className = 'round-sub';
        sub.textContent = extras.join(' · ');
        labelWrap.appendChild(sub);
      }

      const summary = document.createElement('div');
      summary.className = 'round-summary';
      summary.textContent = r.scoreSummary;

      li.append(cb, labelWrap, summary);

      if (pov !== null && Array.isArray(r.deltas)) {
        const d = r.deltas[pov];
        if (d !== 0) {
          const deltaEl = document.createElement('span');
          deltaEl.className = 'round-delta ' + (d > 0 ? 'pos' : 'neg');
          deltaEl.textContent = `${d > 0 ? '+' : ''}${d.toLocaleString()}`;
          li.appendChild(deltaEl);
        }
      }

      li.addEventListener('click', ev => {
        if (ev.target === cb) return;
        cb.checked = !cb.checked;
        cb.dispatchEvent(new Event('change'));
      });

      el.roundsList.appendChild(li);
    });
  }

  function renderMortalSeatPicker() {
    el.mortalSeatBar.innerHTML = '';
    const seats = t('seatLabel');
    const cur = activeTargetSeat();
    state.players.forEach((p, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seat-chip' + (cur === idx ? ' active' : '');
      const displayName = state.anonymous ? ['Aさん', 'Bさん', 'Cさん', 'Dさん'][idx] : p.name;
      btn.textContent = `${idx}: ${seats[idx]} · ${displayName}`;
      btn.addEventListener('click', () => setTargetSeat(idx));
      el.mortalSeatBar.appendChild(btn);
    });
  }

  function isMortalEastReplay() {
    return Boolean(state.tenhou && HoloPaipu.isFourPlayerEastGame(state.tenhou));
  }

  function shouldApplyMortalEastInExport() {
    return isMortalEastReplay() && state.mortalEastToSouth && state.mode === 'mortal' && state.mortalFmt !== 'url' && state.mortalFmt !== 'epsilon';
  }

  function buildEpsilonExport(selectedIndices = null) {
    const res = HoloPaipu.convertTenhouToEpsilonMjai(state.tenhou, selectedIndices, {
      anonymous: state.anonymous,
      roundMeta: state.roundMeta,
    });
    const text = res.events.map(evt => JSON.stringify(evt)).join('\n');
    return { text, lines: res.events.length, stats: res.stats };
  }

  function currentExportText() {
    if (!state.tenhou || state.selected.size === 0) return '';
    if (state.mode === 'naga') {
      return state.rounds
        .filter(r => state.selected.has(r.index))
        .map(r => (state.anonymous ? r.anonymousUrl : r.url))
        .join('\n');
    }
    if (state.mortalFmt === 'epsilon') {
      return buildEpsilonExport(state.selected).text;
    }
    const eastOpts = { eastToSouth: shouldApplyMortalEastInExport() };
    if (state.mortalFmt === 'mjai') {
      return HoloPaipu.formatMjaiJsonl(state.tenhou, state.selected, eastOpts);
    }
    if (state.mortalFmt === 'url') {
      return HoloPaipu.buildMortalTenhouUrl(state.tenhou, activeTargetSeat(), state.selected, state.anonymous, 0);
    }
    return HoloPaipu.formatMortalTenhouJson(state.tenhou, state.selected, state.anonymous, false, eastOpts);
  }

  function updateExportChrome() {
    document.querySelectorAll('.mode-tab').forEach(tab => {
      const active = tab.dataset.mode === state.mode;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.querySelectorAll('.submode-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mortalFmt === state.mortalFmt);
    });

    const isSanma = state.playerCount === 3;
    const isMortal = state.mode === 'mortal';
    const isEast4p = isMortalEastReplay();
    const isTenhouFmt = isMortal && state.mortalFmt === 'tenhou';
    const showGokujanExtra = isTenhouFmt && !isSanma;
    const showMiaiExtra = isTenhouFmt;
    if (el.sanmaNotice) el.sanmaNotice.classList.toggle('hidden', !isSanma);
    if (el.mortalEastQuickNotice) el.mortalEastQuickNotice.classList.toggle('hidden', !isEast4p);
    el.quickNagaBtn.classList.toggle('hidden', isSanma);
    el.quickMortalBtn.classList.toggle('hidden', isSanma);
    el.quickMiaiBtn.classList.remove('hidden');
    if (el.quickTenhou6Btn) el.quickTenhou6Btn.classList.toggle('hidden', !isSanma);

    el.mortalPanel.classList.toggle('hidden', !isMortal);
    el.copyOpenGokujanBtn.classList.toggle('hidden', !showGokujanExtra);
    el.copyOpenMiaiBtn.classList.toggle('hidden', !showMiaiExtra);
    el.copyOpenGokujanBtn.textContent = t('copyOpenGokujan');
    el.copyOpenMiaiBtn.textContent = t('copyOpenMiai');

    if (!isMortal) {
      el.exportTitle.textContent = isSanma ? t('exportTitleNagaSanma') : t('exportTitleNaga');
      el.copyOpenBtn.classList.toggle('hidden', isSanma);
      el.copyOpenBtn.textContent = t('copyOpenNaga');
      el.copyBtn.textContent = t('copyBtnNaga');
      el.dlExportBtn.textContent = t('dlTxt');
    } else if (state.mortalFmt === 'url') {
      el.exportTitle.textContent = t('exportTitleMortalUrl');
      el.copyOpenBtn.classList.remove('hidden');
      el.copyOpenBtn.textContent = t('copyOpenTenhou6');
      el.copyBtn.textContent = t('copyBtnUrl');
      el.dlExportBtn.textContent = t('dlTxt');
    } else if (state.mortalFmt === 'tenhou') {
      el.exportTitle.textContent = isSanma ? t('exportTitleMortalJsonSanma') : t('exportTitleMortalJson');
      el.copyOpenBtn.classList.remove('hidden');
      el.copyOpenBtn.textContent = isSanma ? t('copyOpenGokujan') : t('copyOpenMortal');
      el.copyBtn.textContent = t('copyBtnJson');
      el.dlExportBtn.textContent = t('dlMortalJson');
    } else if (state.mortalFmt === 'epsilon') {
      el.exportTitle.textContent = isSanma ? t('exportTitleMortalEpsilonSanma') : t('exportTitleMortalEpsilon');
      el.copyOpenBtn.classList.add('hidden');
      el.copyBtn.textContent = t('copyBtnMjai');
      el.dlExportBtn.textContent = t('dlEpsilonFile');
    } else {
      el.exportTitle.textContent = t('exportTitleMortalMjai');
      el.copyOpenBtn.classList.remove('hidden');
      el.copyOpenBtn.textContent = t('copyOpenRepo');
      el.copyBtn.textContent = t('copyBtnMjai');
      el.dlExportBtn.textContent = t('dlMjson');
    }
  }

  function renderOutput() {
    updateExportChrome();
    const isSanma = state.playerCount === 3;
    const count = state.selected.size;
    const total = state.rounds.length;
    el.selectedCount.textContent = `${count} / ${total}`;
    if (isSanma && state.mode === 'naga') {
      el.batchWarning.textContent = t('nagaSanmaWarning');
      el.batchWarning.classList.remove('hidden');
    } else {
      el.batchWarning.textContent = t('batchWarning');
      el.batchWarning.classList.toggle('hidden', state.mode !== 'naga' || count <= 30);
    }

    let text = '';
    let epsilonStats = null;
    if (state.tenhou && count > 0) {
      if (state.mode === 'mortal' && state.mortalFmt === 'epsilon') {
        const eps = buildEpsilonExport(state.selected);
        text = eps.text;
        epsilonStats = eps.stats;
      } else {
        text = currentExportText();
      }
    }
    el.outputUrls.value = text;
    el.copyBtn.disabled = count === 0;
    el.copyOpenBtn.disabled = count === 0;
    el.copyOpenGokujanBtn.disabled = count === 0;
    el.copyOpenMiaiBtn.disabled = count === 0;
    el.dlExportBtn.disabled = count === 0;
    el.quickNagaBtn.disabled = total === 0;
    el.quickMortalBtn.disabled = total === 0;
    el.quickGokujanBtn.disabled = total === 0;
    el.quickMiaiBtn.disabled = total === 0;
    if (el.quickTenhou6Btn) el.quickTenhou6Btn.disabled = total === 0;
    if (el.quickEpsilonBtn) el.quickEpsilonBtn.disabled = total === 0;

    if (state.tenhou) {
      el.quickMeta.textContent = t('quickMeta')(total, activeTargetSeat(), activeTargetWind(), activeTargetName());
    }

    if (state.mode === 'mortal' && state.tenhou) {
      renderMortalSeatPicker();
      el.mortalPartialWarn.classList.toggle('hidden', count === 0 || count === total);
      const showEastBox = isMortalEastReplay() && state.mortalFmt !== 'url' && state.mortalFmt !== 'epsilon';
      if (el.mortalEastBox) el.mortalEastBox.classList.toggle('hidden', !showEastBox);
      if (showEastBox && el.mortalEastStats) {
        if (count > 0 && state.mortalEastToSouth) {
          const baseDoc = HoloPaipu.buildMortalTenhouDoc(state.tenhou, state.selected, false);
          const { stats } = HoloPaipu.convertEastToSouthForMortal(baseDoc);
          el.mortalEastStats.textContent = t('mortalEastStats')(
            stats.shiftedCount,
            stats.roundWindRollbackCount,
            stats.collisionRollbackCount,
            stats.totalRounds
          );
        } else {
          el.mortalEastStats.textContent = '';
        }
      }
      if (el.epsilonAdjustBox) {
        const adjMsg = state.mortalFmt === 'epsilon' && epsilonStats
          ? t('epsilonAdjustSummary')(epsilonStats)
          : '';
        el.epsilonAdjustBox.textContent = adjMsg;
        el.epsilonAdjustBox.classList.toggle('hidden', !adjMsg);
      }
      const seat = activeTargetSeat();
      const wind = activeTargetWind();
      const name = activeTargetName();
      const reviewerBin = isSanma ? 'mjai-reviewer3p' : 'mjai-reviewer';
      const cliEastFlag = shouldApplyMortalEastInExport() ? ' --east-to-south' : '';
      if (state.mortalFmt === 'url') {
        el.mortalGuide.textContent = t('mortalGuideUrl')(seat, wind, name);
        el.mortalCliCmd.textContent = `${reviewerBin} -e mortal -i ${state.tenhou.ref}.mortal.json -a ${seat}`;
      } else if (state.mortalFmt === 'tenhou') {
        el.mortalGuide.textContent = isSanma
          ? t('mortalGuideTenhouSanma')(seat, wind, name)
          : t('mortalGuideTenhou')(seat, wind, name);
        el.mortalCliCmd.textContent = `${reviewerBin} -e mortal -i ${state.tenhou.ref}.mortal.json -a ${seat}`;
      } else if (state.mortalFmt === 'epsilon') {
        const lineCount = text ? text.split('\n').length : 0;
        el.mortalGuide.textContent = isSanma
          ? t('mortalGuideEpsilonSanma')(lineCount)
          : t('mortalGuideEpsilon')(lineCount);
        const anonFlag = state.anonymous ? ' --anonymous' : '';
        el.mortalCliCmd.textContent = `python3 -m holo_paipu ${state.tenhou.ref} --format epsilon${anonFlag} -o ${state.tenhou.ref}.epsilon.mjson`;
      } else {
        const lineCount = text ? text.split('\n').length : 0;
        el.mortalGuide.textContent = isSanma
          ? t('mortalGuideMjaiSanma')(lineCount)
          : t('mortalGuideMjai')(lineCount);
        el.mortalCliCmd.textContent = `python3 -m holo_paipu ${state.tenhou.ref} --format mjai${cliEastFlag} -o ${state.tenhou.ref}.mjson`;
      }
    }
  }

  function mapHttpError(status, errJson) {
    const code = errJson && typeof errJson.code === 'string' ? errJson.code : null;
    if (code) {
      return {
        code,
        params: { status: errJson.upstreamStatus || status },
      };
    }
    if (status === 400) return { code: 'INVALID_UUID', params: { status } };
    if (status === 404) return { code: 'REPLAY_NOT_FOUND', params: { status } };
    if (status === 413) return { code: 'PAYLOAD_TOO_LARGE', params: { status } };
    return { code: 'UPSTREAM_ERROR', params: { status } };
  }

  async function fetchById(inputText) {
    let parsed;
    try {
      parsed = HoloPaipu.parsePaipuInput(inputText);
    } catch (err) {
      setStatus({ kind: 'error', code: err.code, params: err.params, fallbackCode: 'INVALID_INPUT' });
      return;
    }

    el.fetchBtn.disabled = true;
    setStatus({ kind: 'loading' });
    try {
      const resp = await fetch(`/api/rec?id=${encodeURIComponent(parsed.paipuId)}`);
      if (!resp.ok) {
        let errJson = null;
        try {
          errJson = await resp.json();
        } catch {}
        const mapped = mapHttpError(resp.status, errJson);
        setStatus({ kind: 'error', code: mapped.code, params: mapped.params, fallbackCode: 'FETCH_FAILED' });
        return;
      }
      const buf = await resp.arrayBuffer();
      loadRecBytes(new Uint8Array(buf), parsed.paipuId, parsed.lookSeat);
    } catch (err) {
      setStatus({
        kind: 'error',
        code: err && err.code ? err.code : 'FETCH_FAILED',
        params: err && err.params ? err.params : null,
        fallbackCode: 'FETCH_FAILED',
      });
    } finally {
      el.fetchBtn.disabled = false;
    }
  }

  async function copyTextToClipboard(text, fallbackTextarea = null) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.className = 'sr-copy-buffer';
      ta.setAttribute('readonly', '');
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) return true;
    } catch {}
    if (fallbackTextarea) {
      try {
        fallbackTextarea.focus();
        fallbackTextarea.select();
        return document.execCommand('copy');
      } catch {}
    }
    return false;
  }

  function isAllowedExternalUrl(rawUrl) {
    try {
      const parsed = new URL(String(rawUrl));
      return parsed.protocol === 'https:' && ALLOWED_EXTERNAL_ORIGINS.has(parsed.origin);
    } catch {
      return false;
    }
  }

  function openExternalUrl(url) {
    if (!isAllowedExternalUrl(url)) return false;
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
    return true;
  }

  async function handleCopy(andOpen = false, destination = null) {
    let text = currentExportText();
    if (!text) {
      setCopyFeedback({ key: 'emptySelection' });
      return;
    }

    let targetUrl = NAGA_URL;
    let feedbackObj = null;

    if (state.mode === 'naga') {
      const count = state.selected.size;
      targetUrl = NAGA_URL;
      feedbackObj = { key: andOpen ? 'copiedNagaOpen' : 'copiedNaga', count };
    } else if (state.mortalFmt === 'url') {
      const seat = activeTargetSeat();
      const name = activeTargetName();
      targetUrl = text;
      feedbackObj = { key: 'copiedMortalUrl', seat, name };
    } else if (state.mortalFmt === 'tenhou') {
      const seat = activeTargetSeat();
      const name = activeTargetName();
      const isSanma = state.playerCount === 3;
      const isEast4p = isMortalEastReplay();
      const effectiveDest = isSanma && destination === 'default' ? 'gokujan' : destination;
      if (effectiveDest === 'gokujan') {
        // Gokujan natively supports East-only; always copy unconverted original JSON.
        text = HoloPaipu.formatMortalTenhouJson(state.tenhou, state.selected, state.anonymous, false, { eastToSouth: false });
        targetUrl = GOKUJAN_URL;
        feedbackObj = { key: andOpen ? 'copiedGokujanOpen' : 'copiedMortalSanma', seat, name };
      } else if (effectiveDest === 'miai') {
        // Miai natively supports East-only; always copy unconverted original JSON.
        text = HoloPaipu.formatMortalTenhouJson(state.tenhou, state.selected, state.anonymous, false, { eastToSouth: false });
        targetUrl = MIAI_URL;
        feedbackObj = { key: 'copiedMiaiOpen', seat, name };
      } else {
        targetUrl = MORTAL_URL;
        const appliedEast = andOpen ? isEast4p : shouldApplyMortalEastInExport();
        if (andOpen && isEast4p) {
          text = HoloPaipu.formatMortalTenhouJson(state.tenhou, state.selected, state.anonymous, false, { eastToSouth: true });
        }
        feedbackObj = {
          key: andOpen
            ? (appliedEast ? 'copiedMortalEastOpen' : 'copiedMortalOpen')
            : (isSanma ? 'copiedMortalSanma' : (appliedEast ? 'copiedMortalEast' : 'copiedMortal')),
          seat,
          name,
        };
      }
    } else if (state.mortalFmt === 'epsilon') {
      const lines = text.split('\n').length;
      feedbackObj = { key: 'copiedEpsilon', lines };
    } else {
      const lines = text.split('\n').length;
      targetUrl = MJAI_REVIEWER_REPO;
      feedbackObj = { key: andOpen ? 'copiedMjaiOpen' : 'copiedMjai', lines };
    }

    const ok = await copyTextToClipboard(text, el.outputUrls);
    setCopyFeedback(ok ? feedbackObj : { key: 'copyFallback' });
    if (andOpen) {
      openExternalUrl(targetUrl);
    }
  }

  async function handleQuickCopyOpen(kind) {
    if (!state.tenhou || state.rounds.length === 0) {
      setQuickFeedback({ key: 'emptySelection' });
      return;
    }

    let text = '';
    let targetUrl = NAGA_URL;
    let feedbackObj = null;
    const seat = activeTargetSeat();
    const name = activeTargetName();

    if (kind === 'naga') {
      // Always copy ALL rounds (one tenhou.net/5/#json=... URL per line)
      text = state.rounds
        .map(r => (state.anonymous ? r.anonymousUrl : r.url))
        .join('\n');
      targetUrl = NAGA_URL;
      feedbackObj = { key: 'copiedNagaOpen', count: state.rounds.length };
    } else if (kind === 'tenhou6') {
      text = HoloPaipu.buildMortalTenhouUrl(state.tenhou, seat, null, state.anonymous, 0);
      targetUrl = text;
      feedbackObj = { key: 'copiedMortalUrl', seat, name };
    } else if (kind === 'gokujan') {
      text = HoloPaipu.formatMortalTenhouJson(state.tenhou, null, state.anonymous, false, { eastToSouth: false });
      targetUrl = GOKUJAN_URL;
      feedbackObj = { key: 'copiedGokujanOpen', seat, name };
    } else if (kind === 'miai') {
      text = HoloPaipu.formatMortalTenhouJson(state.tenhou, null, state.anonymous, false, { eastToSouth: false });
      targetUrl = MIAI_URL;
      feedbackObj = { key: 'copiedMiaiOpen', seat, name };
    } else {
      const eastConv = isMortalEastReplay();
      text = HoloPaipu.formatMortalTenhouJson(state.tenhou, null, state.anonymous, false, { eastToSouth: eastConv });
      targetUrl = MORTAL_URL;
      feedbackObj = { key: eastConv ? 'copiedMortalEastOpen' : 'copiedMortalOpen', seat, name };
    }

    const ok = await copyTextToClipboard(text, el.outputUrls);
    const nextFb = ok ? feedbackObj : { key: 'copyFallback' };
    setQuickFeedback(nextFb);
    setCopyFeedback(nextFb);
    openExternalUrl(targetUrl);
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Event listeners
  el.form.addEventListener('submit', ev => {
    ev.preventDefault();
    fetchById(el.input.value);
  });

  el.recFile.addEventListener('change', async () => {
    const file = el.recFile.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const stem = file.name.replace(/\.rec$/i, '');
      loadRecBytes(new Uint8Array(buf), stem, null);
    } catch (err) {
      setStatus({
        kind: 'error',
        code: err && err.code ? err.code : 'REC_PARSE_FAILED',
        params: err && err.params ? err.params : null,
        fallbackCode: 'REC_PARSE_FAILED',
      });
    }
    el.recFile.value = '';
  });

  ['dragenter', 'dragover'].forEach(evt => {
    el.dropZone.addEventListener(evt, ev => {
      ev.preventDefault();
      el.dropZone.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach(evt => {
    el.dropZone.addEventListener(evt, ev => {
      ev.preventDefault();
      el.dropZone.classList.remove('dragover');
    });
  });
  el.dropZone.addEventListener('drop', async ev => {
    const file = ev.dataTransfer?.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const stem = file.name.replace(/\.rec$/i, '');
      loadRecBytes(new Uint8Array(buf), stem, null);
    } catch (err) {
      setStatus({
        kind: 'error',
        code: err && err.code ? err.code : 'REC_PARSE_FAILED',
        params: err && err.params ? err.params : null,
        fallbackCode: 'REC_PARSE_FAILED',
      });
    }
  });

  el.selAll.addEventListener('click', () => {
    state.selected = new Set(state.rounds.map(r => r.index));
    renderRounds();
    renderOutput();
  });
  el.selEast.addEventListener('click', () => {
    state.selected = new Set(state.rounds.filter(r => r.roundNo < 4).map(r => r.index));
    renderRounds();
    renderOutput();
  });
  el.selSouth.addEventListener('click', () => {
    state.selected = new Set(state.rounds.filter(r => r.roundNo >= 4 && r.roundNo < 8).map(r => r.index));
    renderRounds();
    renderOutput();
  });
  el.selNone.addEventListener('click', () => {
    state.selected = new Set();
    renderRounds();
    renderOutput();
  });

  el.anonToggle.addEventListener('change', () => {
    state.anonymous = el.anonToggle.checked;
    renderOutput();
  });

  if (el.mortalEastToggle) {
    el.mortalEastToggle.addEventListener('change', () => {
      state.mortalEastToSouth = el.mortalEastToggle.checked;
      setCopyFeedback(null);
      renderOutput();
    });
  }

  document.querySelectorAll('.mode-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      state.mode = tab.dataset.mode;
      setCopyFeedback(null);
      renderOutput();
    });
  });

  document.querySelectorAll('.submode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.mortalFmt = btn.dataset.mortalFmt;
      setCopyFeedback(null);
      renderOutput();
    });
  });

  function handleDownloadEpsilon(selectedIndices = null) {
    if (!state.tenhou || state.rounds.length === 0) {
      setQuickFeedback({ key: 'emptySelection' });
      return;
    }
    const { text, lines, stats } = buildEpsilonExport(selectedIndices);
    downloadFile(
      `${state.tenhou.ref}.epsilon.mjson`,
      text + '\n',
      'application/x-ndjson;charset=utf-8'
    );
    const fb = { key: 'downloadedEpsilon', lines, stats };
    setQuickFeedback(fb);
    setCopyFeedback(fb);
  }

  el.quickNagaBtn.addEventListener('click', () => handleQuickCopyOpen('naga'));
  el.quickMortalBtn.addEventListener('click', () => handleQuickCopyOpen('mortal'));
  el.quickGokujanBtn.addEventListener('click', () => handleQuickCopyOpen('gokujan'));
  el.quickMiaiBtn.addEventListener('click', () => handleQuickCopyOpen('miai'));
  if (el.quickTenhou6Btn) el.quickTenhou6Btn.addEventListener('click', () => handleQuickCopyOpen('tenhou6'));
  if (el.quickEpsilonBtn) el.quickEpsilonBtn.addEventListener('click', () => handleDownloadEpsilon(null));
  el.copyOpenBtn.addEventListener('click', () => handleCopy(true, 'default'));
  el.copyOpenGokujanBtn.addEventListener('click', () => handleCopy(true, 'gokujan'));
  el.copyOpenMiaiBtn.addEventListener('click', () => handleCopy(true, 'miai'));
  el.copyBtn.addEventListener('click', () => handleCopy(false));

  el.copyCliBtn.addEventListener('click', async () => {
    const cmd = el.mortalCliCmd.textContent || '';
    if (!cmd) return;
    const ok = await copyTextToClipboard(cmd);
    setCopyFeedback({ key: ok ? 'copiedCli' : 'copyFallback' });
  });

  el.dlExportBtn.addEventListener('click', () => {
    const text = currentExportText();
    if (!text || !state.tenhou) return;
    if (state.mode === 'naga') {
      downloadFile(`${state.tenhou.ref}.naga.txt`, text + '\n', 'text/plain;charset=utf-8');
    } else if (state.mortalFmt === 'url') {
      downloadFile(`${state.tenhou.ref}.tenhou6.url.txt`, text + '\n', 'text/plain;charset=utf-8');
    } else if (state.mortalFmt === 'tenhou') {
      downloadFile(`${state.tenhou.ref}.mortal.json`, text + '\n', 'application/json;charset=utf-8');
    } else if (state.mortalFmt === 'epsilon') {
      handleDownloadEpsilon(state.selected);
    } else {
      downloadFile(`${state.tenhou.ref}.mjson`, text + '\n', 'application/x-ndjson;charset=utf-8');
    }
  });

  if (el.dlEpsilonBtn) {
    el.dlEpsilonBtn.addEventListener('click', () => handleDownloadEpsilon(null));
  }

  el.dlTenhouBtn.addEventListener('click', () => {
    if (!state.tenhou) return;
    downloadFile(
      `${state.tenhou.ref}.tenhou.json`,
      JSON.stringify(state.tenhou, null, 2) + '\n',
      'application/json;charset=utf-8'
    );
  });

  el.dlMjaiBtn.addEventListener('click', () => {
    if (!state.tenhou) return;
    const mjaiText = HoloPaipu.formatMjaiJsonl(state.tenhou);
    downloadFile(
      `${state.tenhou.ref}.mjson`,
      mjaiText + '\n',
      'application/x-ndjson;charset=utf-8'
    );
  });

  el.dlRawBtn.addEventListener('click', () => {
    if (!state.rawRecord || !state.tenhou) return;
    downloadFile(
      `${state.tenhou.ref}.raw.json`,
      JSON.stringify(state.rawRecord, null, 2) + '\n',
      'application/json;charset=utf-8'
    );
  });

  document.querySelectorAll('.lang-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.lang = btn.dataset.lang;
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, state.lang);
      } catch {}
      applyI18n();
    });
  });

  applyI18n();

  // Auto-load if ?id=<paipu_id> query parameter is present
  const initialId = new URLSearchParams(window.location.search).get('id');
  if (initialId) {
    el.input.value = initialId;
    fetchById(initialId);
  }
})();
