import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const HoloPaipu = require('../public/decoder.js');

// 1. Paipu ID parsing tests
const p1 = HoloPaipu.parsePaipuInput('3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1');
assert.equal(p1.paipuId, '3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e');
assert.equal(p1.lookSeat, 1);

const p2 = HoloPaipu.parsePaipuInput('  3F3E6B17-D8D9-4F14-B6D9-75E44A9EB55E  ');
assert.equal(p2.paipuId, '3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e');
assert.equal(p2.lookSeat, null);

assert.throws(() => HoloPaipu.parsePaipuInput('invalid-id'), err => err.code === 'UUID_NOT_FOUND');
assert.throws(
  () => HoloPaipu.parsePaipuInput('3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@5'),
  err => err.code === 'INVALID_SEAT'
);
assert.throws(() => HoloPaipu.parsePaipuInput('   '), err => err.code === 'INVALID_INPUT');
assert.throws(() => HoloPaipu.decodeReplayBytes(new Uint8Array()), err => err.code === 'EMPTY_REPLAY');

// 1.5. Mortal Tenhou/6 JSON & MJAI JSONL tests
assert.equal(HoloPaipu.tenhouTileToMjai(11), '1m');
assert.equal(HoloPaipu.tenhouTileToMjai(51), '5mr');
assert.equal(HoloPaipu.tenhouTileToMjai(52), '5pr');
assert.equal(HoloPaipu.tenhouTileToMjai(53), '5sr');
assert.equal(HoloPaipu.tenhouTileToMjai(41), 'E');
assert.equal(HoloPaipu.tenhouTileToMjai(47), 'C');

const synthTenhou = {
  ver: 2.3,
  ref: 'synth-id',
  title: ['ホロじゃん 四人南喰赤', '2026-11-29 12:00 UTC'],
  name: ['P0', 'P1', 'P2', 'P3'],
  rule: { disp: '四南喰赤', aka: 1, aka51: 1, aka52: 1, aka53: 1 },
  log: [
    [
      [0, 0, 0],
      [25000, 25000, 25000, 25000],
      [11],
      [29],
      [11, 12, 13, 24, 25, 26, 37, 38, 39, 41, 41, 42, 42],
      [41],
      ['r42'],
      [11, 11, 12, 12, 13, 13, 24, 24, 25, 25, 26, 26, 37],
      [42],
      [60],
      [14, 15, 16, 27, 28, 29, 31, 32, 33, 43, 43, 44, 44],
      [],
      [],
      [17, 18, 19, 21, 22, 23, 34, 35, 36, 45, 45, 46, 46],
      [],
      [],
      ['和了', [4900, -3900, 0, 0], [0, 1, 0, '40符2飜3900点', '立直(1飜)', '役牌 中(1飜)']],
    ],
  ],
};

const mortalDoc = HoloPaipu.buildMortalTenhouDoc(synthTenhou, null, true);
assert.deepEqual(mortalDoc.name, ['Aさん', 'Bさん', 'Cさん', 'Dさん']);
assert.equal(mortalDoc.rule.disp, '四南喰赤');

const mortalUrl = HoloPaipu.buildMortalTenhouUrl(synthTenhou, 1, null, false, 0);
assert.ok(mortalUrl.startsWith('https://tenhou.net/6/?tw=1#json=%7B'));
assert.ok(mortalUrl.endsWith('&tw=1&ts=0'));

const mjaiEvents = HoloPaipu.convertTenhouToMjai(synthTenhou);
assert.deepEqual(
  mjaiEvents.map(e => e.type),
  ['start_game', 'start_kyoku', 'tsumo', 'reach', 'dahai', 'reach_accepted', 'tsumo', 'dahai', 'hora', 'end_kyoku', 'end_game']
);
assert.deepEqual(mjaiEvents[4], { type: 'dahai', actor: 0, pai: 'S', tsumogiri: false });
assert.deepEqual(mjaiEvents[7], { type: 'dahai', actor: 1, pai: 'S', tsumogiri: true });
assert.deepEqual(mjaiEvents[8].ura_markers, ['9p']);

const mjaiJsonl = HoloPaipu.formatMjaiJsonl(synthTenhou);
assert.equal(mjaiJsonl.split('\n').length, mjaiEvents.length);

// 1.6. Localized buildNagaRounds checks (ko / ja / en)
const synthMultiOutcome = {
  ...synthTenhou,
  log: [
    synthTenhou.log[0],
    [
      [4, 1, 0],
      [25000, 25000, 25000, 25000],
      [11],
      [],
      [], [], [], [], [], [], [], [], [], [], [], [],
      ['流局', [1500, 1500, -1500, -1500]],
    ],
  ],
};
const roundsKo = HoloPaipu.buildNagaRounds(synthMultiOutcome, 'ko');
const roundsJa = HoloPaipu.buildNagaRounds(synthMultiOutcome, 'ja');
const roundsEn = HoloPaipu.buildNagaRounds(synthMultiOutcome, 'en');

assert.equal(roundsKo[0].label, '동1국');
assert.equal(roundsKo[0].scoreSummary, 'P0 론 40부 2판 3900점');
assert.equal(roundsKo[1].label, '남1국');
assert.equal(roundsKo[1].scoreSummary, '유국');

assert.equal(roundsJa[0].label, '東1局');
assert.equal(roundsJa[0].scoreSummary, 'P0 ロン 40符2飜3900点');
assert.equal(roundsJa[1].label, '南1局');
assert.equal(roundsJa[1].scoreSummary, '流局');

assert.equal(roundsEn[0].label, 'East 1');
assert.equal(roundsEn[0].scoreSummary, 'P0 Ron 40 fu 2 han 3900');
assert.equal(roundsEn[1].label, 'South 1');
assert.equal(roundsEn[1].scoreSummary, 'Exhaustive Draw');

// 2. Optional real .rec parity check via HOLO_SAMPLE_REC env var
const sampleRecPath = process.env.HOLO_SAMPLE_REC || '';
const samplePyJsonPath = process.env.HOLO_SAMPLE_TENHOU_JSON || '';

if (sampleRecPath && fs.existsSync(sampleRecPath)) {
  const bytes = new Uint8Array(fs.readFileSync(sampleRecPath));
  const rec = HoloPaipu.decodeReplayBytes(bytes);
  const { tenhou, players } = HoloPaipu.convertReplayToTenhou(
    rec,
    '3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e'
  );
  assert.equal(players.length, 4);
  assert.ok(tenhou.log.length > 0);

  const rounds = HoloPaipu.buildNagaRounds(tenhou, 'ko');
  assert.equal(rounds.length, tenhou.log.length);
  for (const r of rounds) {
    assert.ok(r.url.startsWith('https://tenhou.net/5/#json='));
    assert.ok(r.anonymousUrl.includes(encodeURIComponent('Aさん')));
  }

  if (samplePyJsonPath && fs.existsSync(samplePyJsonPath)) {
    const pyTenhou = JSON.parse(fs.readFileSync(samplePyJsonPath, 'utf8'));
    assert.deepEqual(tenhou, pyTenhou, 'JS and Python Tenhou/6 outputs must match identically!');
    console.log(`JS <-> Python Tenhou/6 parity: EXACT MATCH across all ${tenhou.log.length} rounds!`);
  }
}

console.log('ALL JS decoder & converter tests PASSED!');
