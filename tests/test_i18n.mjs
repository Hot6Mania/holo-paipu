import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const HoloPaipu = require('../public/decoder.js');

const indexHtml = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const appJs = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const HANGUL_RE = /[\uac00-\ud7af]/;

// Extract I18N object directly for key parity & character purity checks
const i18nMatch = appJs.match(/const I18N = (\{[\s\S]*?\n  \});/);
assert.ok(i18nMatch, 'I18N object must be found in public/app.js');
const I18N = vm.runInNewContext(`(${i18nMatch[1]})`);

// 0. Static HTML defaults to Japanese and exposes Traditional Chinese switcher button
assert.match(indexHtml, /<html lang="ja">/);
assert.match(indexHtml, /<button type="button" class="lang-btn active" data-lang="ja">日本語<\/button>/);
assert.match(indexHtml, /<button type="button" class="lang-btn" data-lang="zh-TW">繁體中文<\/button>/);

// 1. Key parity across ko, ja, zh-TW, en
const langs = ['ko', 'ja', 'zh-TW', 'en'];
const baseKeys = Object.keys(I18N.ko).sort();
const baseErrorKeys = Object.keys(I18N.ko.errors).sort();

for (const lang of langs) {
  assert.deepEqual(Object.keys(I18N[lang]).sort(), baseKeys, `Top-level I18N keys mismatch for ${lang}`);
  assert.deepEqual(
    Object.keys(I18N[lang].errors).sort(),
    baseErrorKeys,
    `I18N.${lang}.errors keys mismatch`
  );
}

// 2. Every data-i18n and data-i18n-placeholder in public/index.html exists in all languages
for (const attr of ['data-i18n', 'data-i18n-placeholder']) {
  const re = new RegExp(`${attr}="([^"]+)"`, 'g');
  let m;
  while ((m = re.exec(indexHtml)) !== null) {
    const key = m[1];
    for (const lang of langs) {
      assert.equal(
        typeof I18N[lang][key],
        'string',
        `Missing string key I18N.${lang}.${key} referenced by ${attr} in index.html`
      );
    }
  }
}

// 3. No Korean characters leak into ja, zh-TW, or en strings or function outputs
for (const lang of ['ja', 'zh-TW', 'en']) {
  for (const [k, v] of Object.entries(I18N[lang])) {
    if (typeof v === 'string') {
      assert.ok(!HANGUL_RE.test(v), `Korean leaked in I18N.${lang}.${k}: ${v}`);
    } else if (Array.isArray(v)) {
      for (const item of v) {
        assert.ok(!HANGUL_RE.test(item), `Korean leaked in I18N.${lang}.${k}: ${item}`);
      }
    } else if (typeof v === 'function') {
      const sample = v(1, 'id-1', 'East', 'Alice');
      assert.ok(!HANGUL_RE.test(sample), `Korean leaked in I18N.${lang}.${k}(): ${sample}`);
    } else if (v && typeof v === 'object') {
      for (const [ek, ev] of Object.entries(v)) {
        const sample = ev({ count: 3, status: 502 });
        assert.ok(!HANGUL_RE.test(sample), `Korean leaked in I18N.${lang}.${k}.${ek}(): ${sample}`);
      }
    }
  }
}

// 4. Minimal DOM harness to test live language switching of statusBox, feedback, rounds, errors
function createMockElement(tag = 'div', attrs = {}) {
  const classes = new Set((attrs.class || '').split(/\s+/).filter(Boolean));
  const listeners = new Map();
  const children = [];
  const attributes = { ...attrs };
  const dataset = {};
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('data-')) {
      const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      dataset[camel] = v;
    }
  }
  return {
    tagName: tag.toUpperCase(),
    id: attrs.id || '',
    dataset,
    attributes,
    children,
    textContent: '',
    value: '',
    checked: false,
    disabled: false,
    style: {},
    classList: {
      add: (...cs) => cs.forEach(c => classes.add(c)),
      remove: (...cs) => cs.forEach(c => classes.delete(c)),
      toggle: (c, force) => {
        if (force === undefined) {
          if (classes.has(c)) classes.delete(c);
          else classes.add(c);
        } else if (force) {
          classes.add(c);
        } else {
          classes.delete(c);
        }
      },
      contains: c => classes.has(c),
    },
    getAttribute: k => (k in attributes ? attributes[k] : null),
    setAttribute: (k, v) => { attributes[k] = String(v); },
    append: (...nodes) => children.push(...nodes),
    appendChild: node => { children.push(node); return node; },
    set innerHTML(val) { if (val === '') children.length = 0; },
    get innerHTML() { return ''; },
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    dispatchEvent: ev => {
      const fns = listeners.get(ev.type) || [];
      for (const fn of fns) fn(ev);
    },
    click() { this.dispatchEvent({ type: 'click', preventDefault() {}, target: this }); },
    focus() {},
    select() {},
    remove() {},
  };
}

function buildDomEnv({ browserLang = 'ko', search = '', savedLang = null, fetchImpl, convertOverride = null }) {
  const byId = new Map();
  const idList = [
    'fetch-form', 'paipu-input', 'fetch-btn', 'drop-zone', 'rec-file', 'status-box',
    'result-section', 'sanma-notice', 'quick-meta', 'quick-naga-btn', 'quick-mortal-btn', 'quick-gokujan-btn',
    'quick-miai-btn', 'quick-tenhou6-btn', 'quick-epsilon-btn', 'mortal-east-quick-notice', 'quick-feedback', 'rule-badge', 'game-title', 'game-meta',
    'players-grid', 'players-hint', 'selected-count', 'batch-warning', 'rounds-list', 'anon-toggle', 'anon-label',
    'mortal-panel', 'mortal-seat-bar', 'mortal-partial-warn', 'epsilon-adjust-box', 'mortal-east-box', 'mortal-east-toggle', 'mortal-east-stats', 'mortal-guide', 'mortal-cli-cmd', 'copy-cli-btn',
    'export-title', 'output-urls', 'copy-open-btn', 'copy-open-gokujan-btn', 'copy-open-miai-btn',
    'copy-btn', 'dl-export-btn', 'copy-feedback', 'dl-epsilon-btn', 'dl-tenhou-btn', 'dl-mjai-btn', 'dl-raw-btn',
    'sel-all', 'sel-east', 'sel-south', 'sel-none',
  ];
  for (const id of idList) byId.set(id, createMockElement('div', { id }));

  const langBtns = ['ja', 'ko', 'zh-TW', 'en'].map(l => createMockElement('button', { 'data-lang': l, class: 'lang-btn' }));
  const modeTabs = ['naga', 'mortal'].map(m => createMockElement('button', { 'data-mode': m, class: 'mode-tab' }));
  const submodeBtns = ['tenhou', 'url', 'epsilon', 'mjai'].map(f => createMockElement('button', { 'data-mortal-fmt': f, class: 'submode-btn' }));

  const i18nNodes = [];
  const placeholderNodes = [];
  for (const m of indexHtml.matchAll(/data-i18n="([^"]+)"/g)) {
    i18nNodes.push(createMockElement('span', { 'data-i18n': m[1] }));
  }
  for (const m of indexHtml.matchAll(/data-i18n-placeholder="([^"]+)"/g)) {
    placeholderNodes.push(createMockElement('input', { 'data-i18n-placeholder': m[1] }));
  }

  const storage = new Map();
  let lastCopied = '';
  const openedUrls = [];
  if (savedLang) storage.set('holo_paipu_lang', savedLang);
  class MockURL extends URL {
    static createObjectURL() { return 'blob:mock'; }
    static revokeObjectURL() {}
  }
  const document = {
    documentElement: { lang: 'ja' },
    title: '',
    body: createMockElement('body'),
    getElementById: id => byId.get(id) || null,
    createElement: tag => {
      const node = createMockElement(tag);
      if (tag === 'a') {
        node.click = () => {
          if (node.href && !node.download) openedUrls.push(node.href);
        };
      }
      return node;
    },
    execCommand: () => true,
    querySelectorAll: sel => {
      if (sel === '[data-i18n]') return i18nNodes;
      if (sel === '[data-i18n-placeholder]') return placeholderNodes;
      if (sel === '.lang-btn') return langBtns;
      if (sel === '.mode-tab') return modeTabs;
      if (sel === '.submode-btn') return submodeBtns;
      return [];
    },
  };

  const sandbox = {
    window: {
      location: { search },
      localStorage: {
        getItem: k => (storage.has(k) ? storage.get(k) : null),
        setItem: (k, v) => storage.set(k, String(v)),
      },
      open: () => ({}),
    },
    document,
    navigator: {
      languages: [browserLang],
      language: browserLang,
      clipboard: { writeText: async txt => { lastCopied = String(txt); } },
    },
    URLSearchParams,
    Uint8Array,
    Event: class { constructor(type) { this.type = type; } },
    Blob,
    URL: MockURL,
    setTimeout,
    HoloPaipu: {
      ...HoloPaipu,
      decodeReplayBytes: () => ['mock-record'],
      convertReplayToTenhou: convertOverride || ((_rec, paipuId) => ({
        tenhou: {
          ver: 2.3,
          ref: paipuId,
          title: ['ホロじゃん 四人南喰赤', '2026-11-29 12:00 UTC'],
          name: ['Alice', 'Bob', 'Carol', 'Dave'],
          rule: { disp: '四南喰赤', aka: 1, aka51: 1, aka52: 1, aka53: 1 },
          log: [
            [
              [0, 0, 0],
              [25000, 25000, 25000, 25000],
              [11], [], [], [], [], [], [], [], [], [], [], [], [], [],
              ['和了', [3900, -3900, 0, 0], [0, 1, 0, '40符2飜3900点', '立直(1飜)']],
            ],
            [
              [4, 1, 0],
              [28900, 21100, 25000, 25000],
              [12], [], [], [], [], [], [], [], [], [], [], [], [], [],
              ['流局', [1500, 1500, -1500, -1500]],
            ],
          ],
        },
        players: [
          { seat: 0, uid: '0', name: 'Alice', isAI: false },
          { seat: 1, uid: '1', name: 'Bob', isAI: false },
          { seat: 2, uid: '2', name: 'Carol', isAI: false },
          { seat: 3, uid: '3', name: 'Dave', isAI: false },
        ],
        finalScores: [30400, 22600, 23500, 23500],
        finalRanks: [1, 4, 2, 3],
        qijia: 0,
        playerCount: 4,
      })),
    },
    fetch: fetchImpl,
  };

  vm.runInNewContext(appJs, sandbox);
  return {
    byId,
    langBtns,
    modeTabs,
    submodeBtns,
    document,
    getLastCopied: () => lastCopied,
    getOpenedUrls: () => openedUrls,
  };
}

// Scenario A: Default language is Japanese even on ko-KR browser; switching to ko/ja/en updates everything live
{
  const env = buildDomEnv({
    browserLang: 'ko-KR',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    }),
  });

  // Default is Japanese
  assert.equal(env.document.documentElement.lang, 'ja');

  // Switch to Korean first, then load replay in Korean
  env.langBtns[1].click(); // ko
  assert.equal(env.document.documentElement.lang, 'ko');

  env.byId.get('paipu-input').value = '3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1';
  env.byId.get('fetch-form').dispatchEvent({ type: 'submit', preventDefault() {} });
  await new Promise(r => setImmediate(r));

  // Korean state
  assert.match(env.byId.get('status-box').textContent, /변환 완료/);
  assert.equal(env.byId.get('game-title').textContent, '홀로마작 4인 반장전');

  // Trigger quick copy feedback in Korean
  env.byId.get('quick-mortal-btn').click();
  await new Promise(r => setImmediate(r));
  assert.match(env.byId.get('quick-feedback').textContent, /남가/);

  // Switch to Japanese: statusBox, feedback, gameTitle, rounds must ALL become Japanese with ZERO Korean!
  env.langBtns[0].click(); // ja
  assert.equal(env.document.documentElement.lang, 'ja');
  assert.match(env.byId.get('status-box').textContent, /の変換が完了しました/);
  assert.ok(!HANGUL_RE.test(env.byId.get('status-box').textContent));
  assert.match(env.byId.get('quick-feedback').textContent, /南家/);
  assert.ok(!HANGUL_RE.test(env.byId.get('quick-feedback').textContent));
  assert.equal(env.byId.get('game-title').textContent, 'ホロじゃん 四人南喰赤');

  // Switch to Traditional Chinese: statusBox, feedback, gameTitle, rounds must ALL become zh-TW with ZERO Korean!
  env.langBtns[2].click(); // zh-TW
  assert.equal(env.document.documentElement.lang, 'zh-TW');
  assert.match(env.byId.get('status-box').textContent, /轉換完成/);
  assert.ok(!HANGUL_RE.test(env.byId.get('status-box').textContent));
  assert.match(env.byId.get('quick-feedback').textContent, /南家/);
  assert.ok(!HANGUL_RE.test(env.byId.get('quick-feedback').textContent));
  assert.equal(env.byId.get('game-title').textContent, 'hololive 麻將 四人半莊戰');

  // Switch to English: ZERO Korean anywhere!
  env.langBtns[3].click(); // en
  assert.equal(env.document.documentElement.lang, 'en');
  assert.match(env.byId.get('status-box').textContent, /^Converted replay /);
  assert.ok(!HANGUL_RE.test(env.byId.get('status-box').textContent));
  assert.match(env.byId.get('quick-feedback').textContent, /South/);
  assert.ok(!HANGUL_RE.test(env.byId.get('quick-feedback').textContent));
  assert.equal(env.byId.get('game-title').textContent, 'HoloMahjong 4P Hanchan');
}

// Scenario B: API 404 returning legacy Korean error string without `code` on default Japanese UI
{
  const env = buildDomEnv({
    browserLang: 'en-US',
    fetchImpl: async () => ({
      ok: false,
      status: 404,
      json: async () => ({ error: '해당 패보 ID를 찾을 수 없습니다.' }),
    }),
  });

  assert.equal(env.document.documentElement.lang, 'ja');
  env.byId.get('paipu-input').value = '3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e';
  env.byId.get('fetch-form').dispatchEvent({ type: 'submit', preventDefault() {} });
  await new Promise(r => setImmediate(r));

  assert.match(env.byId.get('status-box').textContent, /該当の牌譜IDが見つかりませんでした/);
  assert.ok(!HANGUL_RE.test(env.byId.get('status-box').textContent));

  // Switching to Traditional Chinese re-translates the active error!
  env.langBtns[2].click(); // zh-TW
  assert.match(env.byId.get('status-box').textContent, /找不到該牌譜 ID/);
  assert.ok(!HANGUL_RE.test(env.byId.get('status-box').textContent));

  // Switching to English re-translates the active error!
  env.langBtns[3].click(); // en
  assert.match(env.byId.get('status-box').textContent, /Replay ID not found/);
  assert.ok(!HANGUL_RE.test(env.byId.get('status-box').textContent));
}

// Scenario C: Invalid input error re-translates across languages & ?lang= / localStorage overrides work
{
  const envParam = buildDomEnv({
    search: '?lang=ko',
    fetchImpl: async () => { throw new Error('should not fetch'); },
  });
  assert.equal(envParam.document.documentElement.lang, 'ko');

  const envParamZhTw = buildDomEnv({
    search: '?lang=zh-TW',
    fetchImpl: async () => { throw new Error('should not fetch'); },
  });
  assert.equal(envParamZhTw.document.documentElement.lang, 'zh-TW');

  const envParamZhHant = buildDomEnv({
    search: '?lang=zh-Hant',
    fetchImpl: async () => { throw new Error('should not fetch'); },
  });
  assert.equal(envParamZhHant.document.documentElement.lang, 'zh-TW');

  const envSaved = buildDomEnv({
    savedLang: 'en',
    fetchImpl: async () => { throw new Error('should not fetch'); },
  });
  assert.equal(envSaved.document.documentElement.lang, 'en');

  const envSavedZh = buildDomEnv({
    savedLang: 'zh-TW',
    fetchImpl: async () => { throw new Error('should not fetch'); },
  });
  assert.equal(envSavedZh.document.documentElement.lang, 'zh-TW');

  const env = buildDomEnv({
    browserLang: 'ko-KR',
    fetchImpl: async () => { throw new Error('should not fetch'); },
  });

  env.byId.get('paipu-input').value = 'not-a-uuid';
  env.byId.get('fetch-form').dispatchEvent({ type: 'submit', preventDefault() {} });

  assert.match(env.byId.get('status-box').textContent, /ホロじゃん牌譜ID/);
  assert.ok(!HANGUL_RE.test(env.byId.get('status-box').textContent));

  env.langBtns[1].click(); // ko
  assert.match(env.byId.get('status-box').textContent, /홀로마작 패보 ID/);

  env.langBtns[2].click(); // zh-TW
  assert.match(env.byId.get('status-box').textContent, /找不到 hololive 麻將牌譜 ID/);

  env.langBtns[3].click(); // en
  assert.match(env.byId.get('status-box').textContent, /Could not find a HoloMahjong Replay ID/);
}

// Scenario D: 3-player Sanma replay UI mode, notices, quick actions, and live i18n
{
  const env = buildDomEnv({
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    }),
    convertOverride: (_rec, paipuId) => ({
      tenhou: {
        ver: 2.3,
        ref: paipuId,
        ratingc: 'PF3',
        title: ['ホロじゃん 三人東喰赤', '2026-12-04 01:15 UTC'],
        name: ['ちぃず鍋', 'kiriya', 'アム', ''],
        rule: { disp: '三東喰赤', aka51: 0, aka52: 1, aka53: 1 },
        log: [
          [
            [0, 0, 0],
            [35000, 35000, 35000, 0],
            [37], [], [], [], [], [], [], [], [], [], [], [], [], [],
            ['和了', [9000, -4000, -4000, 0], [0, 0, 0, '満貫4000点∀', '立直(1飜)']],
          ],
        ],
      },
      players: [
        { seat: 0, uid: '0', name: 'ちぃず鍋', isAI: false },
        { seat: 1, uid: '1', name: 'kiriya', isAI: false },
        { seat: 2, uid: '2', name: 'アム', isAI: false },
      ],
      finalScores: [23300, 37600, 44100],
      finalRanks: [3, 2, 1],
      qijia: 0,
      playerCount: 3,
    }),
  });

  env.byId.get('paipu-input').value = '8502bdd6-ae1f-4009-8204-828c200f6064@0';
  env.byId.get('fetch-form').dispatchEvent({ type: 'submit', preventDefault() {} });
  await new Promise(r => setImmediate(r));

  assert.equal(env.byId.get('game-title').textContent, 'ホロじゃん 三人東喰赤');
  assert.equal(env.byId.get('players-grid').classList.contains('sanma'), true);
  assert.equal(env.byId.get('sanma-notice').classList.contains('hidden'), false);
  assert.equal(env.byId.get('quick-naga-btn').classList.contains('hidden'), true);
  assert.equal(env.byId.get('quick-mortal-btn').classList.contains('hidden'), true);
  assert.equal(env.byId.get('quick-miai-btn').classList.contains('hidden'), false);
  assert.equal(env.byId.get('quick-gokujan-btn').classList.contains('hidden'), false);
  assert.equal(env.byId.get('quick-tenhou6-btn').classList.contains('hidden'), false);
  assert.equal(env.byId.get('copy-open-gokujan-btn').classList.contains('hidden'), true);
  assert.equal(env.byId.get('copy-open-miai-btn').classList.contains('hidden'), false);
  assert.match(env.byId.get('mortal-cli-cmd').textContent, /^mjai-reviewer3p /);

  // Quick Miai & Export Miai both copy 3P PF3 JSON and open riichi.miai.moe
  env.byId.get('quick-miai-btn').click();
  await new Promise(r => setImmediate(r));
  const sanmaMiaiQuick = JSON.parse(env.getLastCopied());
  assert.equal(sanmaMiaiQuick.ratingc, 'PF3');
  assert.equal(sanmaMiaiQuick.rule.disp, '三東喰赤');
  assert.equal(env.getOpenedUrls().at(-1), 'https://riichi.miai.moe/');
  assert.match(env.byId.get('quick-feedback').textContent, /Miai/);

  env.byId.get('copy-open-miai-btn').click();
  await new Promise(r => setImmediate(r));
  const sanmaMiaiExport = JSON.parse(env.getLastCopied());
  assert.equal(sanmaMiaiExport.ratingc, 'PF3');
  assert.equal(env.getOpenedUrls().at(-1), 'https://riichi.miai.moe/');
  assert.match(env.byId.get('copy-feedback').textContent, /Miai/);

  // Switch to Korean
  env.langBtns[1].click();
  assert.equal(env.byId.get('game-title').textContent, '홀로마작 3인 동풍전');
  assert.match(env.byId.get('anon-label').textContent, /A~C/);

  // Switch to Traditional Chinese: zero Korean leakage
  env.langBtns[2].click();
  assert.equal(env.byId.get('game-title').textContent, 'hololive 麻將 三人東風戰');
  assert.match(env.byId.get('anon-label').textContent, /A～C/);
  assert.ok(!HANGUL_RE.test(env.byId.get('mortal-guide').textContent));
  assert.ok(!HANGUL_RE.test(env.byId.get('export-title').textContent));

  // Switch to English: zero Korean leakage
  env.langBtns[3].click();
  assert.equal(env.byId.get('game-title').textContent, 'HoloMahjong 3P Tonpuusen');
  assert.ok(!HANGUL_RE.test(env.byId.get('mortal-guide').textContent));
  assert.ok(!HANGUL_RE.test(env.byId.get('export-title').textContent));
  assert.equal(env.byId.get('mortal-east-quick-notice').classList.contains('hidden'), true);
}

// Scenario D: 4P East-only replay applies East->South ONLY for Mortal, never for Gokujan/Miai/NAGA
{
  const env = buildDomEnv({
    browserLang: 'ko-KR',
    savedLang: 'ko',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    }),
    convertOverride: (_rec, paipuId) => ({
      tenhou: {
        ver: 2.3,
        ref: paipuId,
        ratingc: 'PF4',
        title: ['ホロじゃん 四人東喰赤', '2026-12-06 00:00 UTC'],
        name: ['Alice', 'Bob', 'Carol', 'Dave'],
        rule: { disp: '四東喰赤', aka: 1, aka51: 1, aka52: 1, aka53: 1 },
        log: [
          [
            [0, 0, 0],
            [25000, 25000, 25000, 25000],
            [11], [], [], [], [], [], [], [], [], [], [], [], [], [],
            ['和了', [3900, -3900, 0, 0], [0, 1, 0, '40符2飜3900点', '立直(1飜)']],
          ],
          [
            [1, 0, 0],
            [28900, 21100, 25000, 25000],
            [12], [], [], [], [], [], [], [], [], [], [], [], [], [],
            ['和了', [2000, -2000, 0, 0], [0, 1, 0, '30符2飜2000点', '場風 東(1飜)']],
          ],
        ],
      },
      players: [
        { seat: 0, uid: '0', name: 'Alice', isAI: false },
        { seat: 1, uid: '1', name: 'Bob', isAI: false },
        { seat: 2, uid: '2', name: 'Carol', isAI: false },
        { seat: 3, uid: '3', name: 'Dave', isAI: false },
      ],
      finalScores: [30900, 19100, 25000, 25000],
      finalRanks: [1, 4, 2, 3],
      qijia: 0,
      playerCount: 4,
    }),
  });

  env.byId.get('paipu-input').value = '3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@0';
  env.byId.get('fetch-form').dispatchEvent({ type: 'submit', preventDefault() {} });
  await new Promise(r => setImmediate(r));

  // Quick warning banner is visible for 4P East-only
  assert.equal(env.byId.get('mortal-east-quick-notice').classList.contains('hidden'), false);

  // Quick Mortal copies converted East->South JSON
  env.byId.get('quick-mortal-btn').click();
  await new Promise(r => setImmediate(r));
  const quickMortalParsed = JSON.parse(env.getLastCopied());
  assert.equal(quickMortalParsed.rule.disp, '四南喰赤');
  assert.deepEqual(quickMortalParsed.log.map(h => h[0][0]), [4, 1]);
  assert.match(env.byId.get('quick-feedback').textContent, /동풍전→남장/);

  // Quick Gokujan & Miai MUST copy original unconverted East-only JSON
  env.byId.get('quick-gokujan-btn').click();
  await new Promise(r => setImmediate(r));
  const quickGokujanParsed = JSON.parse(env.getLastCopied());
  assert.equal(quickGokujanParsed.rule.disp, '四東喰赤');
  assert.deepEqual(quickGokujanParsed.log.map(h => h[0][0]), [0, 1]);

  env.byId.get('quick-miai-btn').click();
  await new Promise(r => setImmediate(r));
  const quickMiaiParsed = JSON.parse(env.getLastCopied());
  assert.equal(quickMiaiParsed.rule.disp, '四東喰赤');
  assert.deepEqual(quickMiaiParsed.log.map(h => h[0][0]), [0, 1]);

  // Switch to Mortal tab: east box & stats visible, textarea shows converted by default
  env.modeTabs[1].click();
  assert.equal(env.byId.get('mortal-east-box').classList.contains('hidden'), false);
  assert.match(env.byId.get('mortal-east-stats').textContent, /1\/2국/);
  assert.match(env.byId.get('mortal-east-stats').textContent, /장풍패 유지 1국/);
  assert.equal(JSON.parse(env.byId.get('output-urls').value).rule.disp, '四南喰赤');

  // Unchecking toggle shows original East-only in textarea, while copy-open Mortal still forces converted!
  env.byId.get('mortal-east-toggle').checked = false;
  env.byId.get('mortal-east-toggle').dispatchEvent({ type: 'change' });
  assert.equal(JSON.parse(env.byId.get('output-urls').value).rule.disp, '四東喰赤');

  env.byId.get('copy-open-btn').click();
  await new Promise(r => setImmediate(r));
  assert.equal(JSON.parse(env.getLastCopied()).rule.disp, '四南喰赤');

  // Re-check toggle, then verify copy-open Gokujan still copies original unconverted JSON!
  env.byId.get('mortal-east-toggle').checked = true;
  env.byId.get('mortal-east-toggle').dispatchEvent({ type: 'change' });
  env.byId.get('copy-open-gokujan-btn').click();
  await new Promise(r => setImmediate(r));
  assert.equal(JSON.parse(env.getLastCopied()).rule.disp, '四東喰赤');

  // Switch to Epsilon submode: east box hidden, epsilon-adjust-box visible (closing round appended), copyOpenBtn hidden
  env.submodeBtns[2].click(); // epsilon
  assert.equal(env.byId.get('mortal-east-box').classList.contains('hidden'), true);
  assert.equal(env.byId.get('copy-open-btn').classList.contains('hidden'), true);
  assert.equal(env.byId.get('epsilon-adjust-box').classList.contains('hidden'), false);
  assert.match(env.byId.get('epsilon-adjust-box').textContent, /마무리 1국/);
  assert.match(env.byId.get('mortal-cli-cmd').textContent, /--format epsilon/);

  // Click quick-epsilon-btn: sets downloadable feedback that live-translates across ko -> ja -> zh-TW -> en
  env.byId.get('quick-epsilon-btn').click();
  assert.match(env.byId.get('quick-feedback').textContent, /\.epsilon\.mjson/);
  env.langBtns[0].click(); // ja
  assert.ok(!HANGUL_RE.test(env.byId.get('quick-feedback').textContent));
  assert.ok(!HANGUL_RE.test(env.byId.get('epsilon-adjust-box').textContent));
  env.langBtns[2].click(); // zh-TW
  assert.match(env.byId.get('quick-feedback').textContent, /已儲存 Epsilon 專用/);
  assert.match(env.byId.get('epsilon-adjust-box').textContent, /收尾 1 局/);
  assert.ok(!HANGUL_RE.test(env.byId.get('quick-feedback').textContent));
  assert.ok(!HANGUL_RE.test(env.byId.get('epsilon-adjust-box').textContent));
  env.langBtns[3].click(); // en
  assert.ok(!HANGUL_RE.test(env.byId.get('quick-feedback').textContent));
  assert.ok(!HANGUL_RE.test(env.byId.get('epsilon-adjust-box').textContent));
}

console.log('ALL i18n checks PASSED!');
