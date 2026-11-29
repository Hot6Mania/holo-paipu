(() => {
  'use strict';

  const I18N = {
    ko: {
      subtitle: '홀로라이브 마작(ホロじゃん) 패보 → Tenhou/6 · NAGA 변환기',
      inputLabel: '패보 ID 붙여넣기',
      fetchBtn: '불러오기',
      loading: '패보를 불러오는 중...',
      inputHint: '게임 내 [패보] → [ID 복사]로 복사한 문자열(UUID 또는 UUID@좌석)을 그대로 붙여넣으세요. 로그인 없이 바로 변환됩니다.',
      orDivider: '또는',
      dropTitle: '로컬 .rec 파일 열기 / 드래그 앤 드롭',
      dropSub: '브라우저 안에서 직접 디코딩되며 서버로 업로드되지 않습니다.',
      dlTenhou: 'Tenhou/6 JSON',
      dlRaw: '원본 JSON',
      roundsTitle: '국 선택',
      selAll: '전체',
      selEast: '동장',
      selSouth: '남장',
      selNone: '해제',
      anonLabel: '익명화 (A~Dさん)',
      batchWarning: 'NAGA 커스텀 분석은 한 번에 최대 30국까지 제출할 수 있습니다. 30국 이하로 나누어 제출해 주세요.',
      exportTitle: 'NAGA 제출용 URL',
      copyBtn: 'NAGA URL 복사',
      openNaga: 'NAGA 열기',
      dlTxt: 'TXT 저장',
      footerNote: '비공식 팬 도구 · 모든 디코딩과 변환은 브라우저에서 수행되며 계정 정보나 쿠키를 수집하지 않습니다.',
      seatLabel: ['동가', '남가', '서가', '북가'],
      povTag: '시점',
      honba: n => `${n}본장`,
      riichi: n => `공탁 ${n}`,
      copied: n => `${n}개 국의 NAGA URL을 복사했습니다. NAGA 분석 페이지에 그대로 붙여넣으세요.`,
      copyFallback: '자동 복사가 제한된 브라우저입니다. 아래 입력칸을 길게 눌러 전체 선택·복사해 주세요.',
      emptySelection: '선택된 국이 없습니다.',
      loadedMsg: (n, id) => `패보 ${id} (${n}국) 변환 완료`,
      rankSuffix: r => `${r}위`,
    },
    ja: {
      subtitle: 'ホロライブ麻雀(ホロじゃん) 牌譜 → Tenhou/6・NAGA 変換ツール',
      inputLabel: '牌譜IDを貼り付け',
      fetchBtn: '読み込む',
      loading: '牌譜を取得中...',
      inputHint: 'ゲーム内「牌譜」→「IDコピー」の文字列(UUID または UUID@席番号)をそのまま貼り付けてください。ログイン不要です。',
      orDivider: 'または',
      dropTitle: 'ローカル .rec ファイルを開く / ドロップ',
      dropSub: 'ブラウザ内で直接デコードされ、サーバーには送信されません。',
      dlTenhou: 'Tenhou/6 JSON',
      dlRaw: '生データ JSON',
      roundsTitle: '局を選択',
      selAll: 'すべて',
      selEast: '東場',
      selSouth: '南場',
      selNone: '解除',
      anonLabel: '匿名化 (A〜Dさん)',
      batchWarning: 'NAGAカスタム解析は一度に最大30局までです。30局以下に分けて提出してください。',
      exportTitle: 'NAGA 提出用 URL',
      copyBtn: 'NAGA URL コピー',
      openNaga: 'NAGA を開く',
      dlTxt: 'TXT 保存',
      footerNote: '非公式ファンツール・デコードと変換はブラウザ内で完結し、アカウント情報は収集しません。',
      seatLabel: ['東家', '南家', '西家', '北家'],
      povTag: '視点',
      honba: n => `${n}本場`,
      riichi: n => `供託 ${n}`,
      copied: n => `${n}局分のNAGA URLをコピーしました。NAGAの解析フォームに貼り付けてください。`,
      copyFallback: '自動コピーが制限されています。下の欄を全選択してコピーしてください。',
      emptySelection: '局が選択されていません。',
      loadedMsg: (n, id) => `牌譜 ${id} (${n}局) の変換が完了しました`,
      rankSuffix: r => `${r}位`,
    },
    en: {
      subtitle: 'HoloMahjong (Holo-Jan) Replay → Tenhou/6 & NAGA Converter',
      inputLabel: 'Paste Replay ID',
      fetchBtn: 'Load',
      loading: 'Fetching replay...',
      inputHint: 'Paste the copied Replay ID (UUID or UUID@seat) from in-game Paipu. No login required.',
      orDivider: 'or',
      dropTitle: 'Open or Drop local .rec file',
      dropSub: 'Decoded locally in your browser; nothing is uploaded.',
      dlTenhou: 'Tenhou/6 JSON',
      dlRaw: 'Raw JSON',
      roundsTitle: 'Select Rounds',
      selAll: 'All',
      selEast: 'East',
      selSouth: 'South',
      selNone: 'None',
      anonLabel: 'Anonymize (A–D)',
      batchWarning: 'NAGA custom analysis accepts up to 30 rounds per submission. Please split larger batches.',
      exportTitle: 'NAGA Submission URLs',
      copyBtn: 'Copy NAGA URLs',
      openNaga: 'Open NAGA',
      dlTxt: 'Save TXT',
      footerNote: 'Unofficial fan tool. Decoding runs in-browser with no account data or cookies stored.',
      seatLabel: ['East', 'South', 'West', 'North'],
      povTag: 'POV',
      honba: n => `${n} honba`,
      riichi: n => `${n} sticks`,
      copied: n => `Copied ${n} NAGA round URL(s). Paste directly into NAGA custom analysis.`,
      copyFallback: 'Auto-copy unavailable here. Select all in the box below and copy manually.',
      emptySelection: 'No rounds selected.',
      loadedMsg: (n, id) => `Converted replay ${id} (${n} rounds)`,
      rankSuffix: r => `#${r}`,
    },
  };

  const state = {
    lang: 'ko',
    rawRecord: null,
    tenhou: null,
    players: [],
    finalScores: null,
    finalRanks: null,
    lookSeat: null,
    rounds: [],
    selected: new Set(),
    anonymous: false,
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
    ruleBadge: $('rule-badge'),
    gameTitle: $('game-title'),
    gameMeta: $('game-meta'),
    playersGrid: $('players-grid'),
    selectedCount: $('selected-count'),
    batchWarning: $('batch-warning'),
    roundsList: $('rounds-list'),
    anonToggle: $('anon-toggle'),
    outputUrls: $('output-urls'),
    copyBtn: $('copy-btn'),
    copyFeedback: $('copy-feedback'),
    dlTenhouBtn: $('dl-tenhou-btn'),
    dlRawBtn: $('dl-raw-btn'),
    dlTxtBtn: $('dl-txt-btn'),
    selAll: $('sel-all'),
    selEast: $('sel-east'),
    selSouth: $('sel-south'),
    selNone: $('sel-none'),
  };

  function t(key) {
    return I18N[state.lang][key];
  }

  function applyI18n() {
    document.documentElement.lang = state.lang;
    document.querySelectorAll('[data-i18n]').forEach(node => {
      const k = node.getAttribute('data-i18n');
      if (typeof I18N[state.lang][k] === 'string') {
        node.textContent = I18N[state.lang][k];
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
    }
  }

  function showStatus(msg, isError = false) {
    el.statusBox.textContent = msg;
    el.statusBox.classList.toggle('error', isError);
    el.statusBox.classList.remove('hidden');
  }

  function hideStatus() {
    el.statusBox.classList.add('hidden');
  }

  function loadRecBytes(bytes, paipuId, lookSeat = null) {
    const rawRecord = HoloPaipu.decodeReplayBytes(bytes);
    const converted = HoloPaipu.convertReplayToTenhou(rawRecord, paipuId);
    state.rawRecord = rawRecord;
    state.tenhou = converted.tenhou;
    state.players = converted.players;
    state.finalScores = converted.finalScores;
    state.finalRanks = converted.finalRanks;
    state.lookSeat = lookSeat !== null ? (lookSeat - converted.qijia + 4) % 4 : null;
    state.rounds = HoloPaipu.buildNagaRounds(converted.tenhou, state.lang);
    state.selected = new Set(state.rounds.map(r => r.index));

    renderSummary();
    renderRounds();
    renderOutput();
    el.resultSection.classList.remove('hidden');
    el.copyFeedback.textContent = '';
    showStatus(t('loadedMsg')(state.rounds.length, converted.tenhou.ref), false);
  }

  function renderSummary() {
    el.ruleBadge.textContent = state.tenhou.rule?.disp || '四南喰赤';
    el.gameTitle.textContent = state.tenhou.title?.[0] || 'HoloMahjong';
    const timeStr = state.tenhou.title?.[1] ? ` · ${state.tenhou.title[1]}` : '';
    el.gameMeta.textContent = `${state.tenhou.ref}${timeStr}`;

    el.playersGrid.innerHTML = '';
    const seats = t('seatLabel');
    state.players.forEach((p, idx) => {
      const card = document.createElement('div');
      card.className = 'player-card' + (state.lookSeat === idx ? ' pov' : '');
      const rankText = state.finalRanks ? t('rankSuffix')(state.finalRanks[idx]) : '';
      const povBadge = state.lookSeat === idx ? ` · ${t('povTag')}` : '';
      const scoreText = state.finalScores ? `${state.finalScores[idx].toLocaleString()} pt` : '';

      const top = document.createElement('div');
      top.className = 'player-top';
      top.textContent = `${seats[idx]}${povBadge} ${rankText}`.trim();

      const nameEl = document.createElement('div');
      nameEl.className = 'player-name';
      nameEl.textContent = p.name;
      nameEl.title = p.name;

      const scoreEl = document.createElement('div');
      scoreEl.className = 'player-score';
      scoreEl.textContent = scoreText;

      card.append(top, nameEl, scoreEl);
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
      labelWrap.textContent = state.lang === 'ko' ? r.labelKo : r.labelJa;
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

  function selectedUrlsText() {
    return state.rounds
      .filter(r => state.selected.has(r.index))
      .map(r => (state.anonymous ? r.anonymousUrl : r.url))
      .join('\n');
  }

  function renderOutput() {
    const count = state.selected.size;
    el.selectedCount.textContent = `${count} / ${state.rounds.length}`;
    el.batchWarning.classList.toggle('hidden', count <= 30);
    el.outputUrls.value = selectedUrlsText();
    el.copyBtn.disabled = count === 0;
  }

  async function fetchById(inputText) {
    let parsed;
    try {
      parsed = HoloPaipu.parsePaipuInput(inputText);
    } catch (err) {
      showStatus(err.message, true);
      return;
    }

    el.fetchBtn.disabled = true;
    showStatus(t('loading'), false);
    try {
      const resp = await fetch(`/api/rec?id=${encodeURIComponent(parsed.paipuId)}`);
      if (!resp.ok) {
        let msg = `HTTP ${resp.status}`;
        try {
          const errJson = await resp.json();
          if (errJson && errJson.error) msg = errJson.error;
        } catch {}
        throw new Error(msg);
      }
      const buf = await resp.arrayBuffer();
      loadRecBytes(new Uint8Array(buf), parsed.paipuId, parsed.lookSeat);
    } catch (err) {
      showStatus(err.message || '패보를 불러오지 못했습니다.', true);
    } finally {
      el.fetchBtn.disabled = false;
    }
  }

  async function copyUrls() {
    const text = selectedUrlsText();
    if (!text) {
      el.copyFeedback.textContent = t('emptySelection');
      return;
    }
    const count = state.selected.size;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        el.copyFeedback.textContent = t('copied')(count);
        return;
      }
    } catch {}
    try {
      el.outputUrls.focus();
      el.outputUrls.select();
      const ok = document.execCommand('copy');
      el.copyFeedback.textContent = ok ? t('copied')(count) : t('copyFallback');
    } catch {
      el.copyFeedback.textContent = t('copyFallback');
    }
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
      showStatus(err.message || '.rec 파일을 해석하지 못했습니다.', true);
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
      showStatus(err.message || '.rec 파일을 해석하지 못했습니다.', true);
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

  el.copyBtn.addEventListener('click', copyUrls);

  el.dlTenhouBtn.addEventListener('click', () => {
    if (!state.tenhou) return;
    downloadFile(
      `${state.tenhou.ref}.tenhou.json`,
      JSON.stringify(state.tenhou, null, 2) + '\n',
      'application/json;charset=utf-8'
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

  el.dlTxtBtn.addEventListener('click', () => {
    const text = selectedUrlsText();
    if (!text || !state.tenhou) return;
    downloadFile(`${state.tenhou.ref}.naga.txt`, text + '\n', 'text/plain;charset=utf-8');
  });

  document.querySelectorAll('.lang-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.lang = btn.dataset.lang;
      applyI18n();
    });
  });

  // Auto-load if ?id=<paipu_id> query parameter is present
  const initialId = new URLSearchParams(window.location.search).get('id');
  if (initialId) {
    el.input.value = initialId;
    fetchById(initialId);
  }

  applyI18n();
})();
