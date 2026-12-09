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

// 1.6. Localized buildNagaRounds checks (ko / ja / zh-TW / en)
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
    [
      [5, 0, 0],
      [25000, 25000, 25000, 25000],
      [11],
      [],
      [], [], [], [], [], [], [], [], [], [], [], [],
      ['和了', [12000, -4000, -4000, -4000], [0, 0, 0, '満貫4000点∀', '立直(1飜)']],
    ],
    [
      [6, 0, 0],
      [25000, 25000, 25000, 25000],
      [11],
      [],
      [], [], [], [], [], [], [], [], [], [], [], [],
      ['流し満貫', [8000, -4000, -2000, -2000]],
    ],
  ],
};
const roundsKo = HoloPaipu.buildNagaRounds(synthMultiOutcome, 'ko');
const roundsJa = HoloPaipu.buildNagaRounds(synthMultiOutcome, 'ja');
const roundsZhTw = HoloPaipu.buildNagaRounds(synthMultiOutcome, 'zh-TW');
const roundsEn = HoloPaipu.buildNagaRounds(synthMultiOutcome, 'en');

assert.equal(roundsKo[0].label, '동1국');
assert.equal(roundsKo[0].scoreSummary, 'P0 론 40부 2판 3900점');
assert.equal(roundsKo[1].label, '남1국');
assert.equal(roundsKo[1].scoreSummary, '유국');
assert.equal(roundsKo[2].scoreSummary, 'P0 쯔모 만관 4000점 올');

assert.equal(roundsJa[0].label, '東1局');
assert.equal(roundsJa[0].scoreSummary, 'P0 ロン 40符2飜3900点');
assert.equal(roundsJa[1].label, '南1局');
assert.equal(roundsJa[1].scoreSummary, '流局');
assert.equal(roundsJa[2].scoreSummary, 'P0 ツモ 満貫4000点∀');

assert.equal(roundsZhTw[0].label, '東1局');
assert.equal(roundsZhTw[0].scoreSummary, 'P0 榮和 40符2番 3900點');
assert.equal(roundsZhTw[1].label, '南1局');
assert.equal(roundsZhTw[1].scoreSummary, '流局');
assert.equal(roundsZhTw[2].label, '南2局');
assert.equal(roundsZhTw[2].scoreSummary, 'P0 自摸 滿貫 4000點 ALL');
assert.equal(roundsZhTw[3].scoreSummary, '流局滿貫');

assert.equal(roundsEn[0].label, 'East 1');
assert.equal(roundsEn[0].scoreSummary, 'P0 Ron 40 fu 2 han 3900');
assert.equal(roundsEn[1].label, 'South 1');
assert.equal(roundsEn[1].scoreSummary, 'Exhaustive Draw');
assert.equal(roundsEn[2].scoreSummary, 'P0 Tsumo Mangan 4000 all');

// 1.65. Double-wind (ダブ東/ダブ南/ダブ西/ダブ北) expansion to Tenhou/NAGA format
{
  const makeRecordWithYaku = (zhuangfeng, winnerMf, hupai) => {
    const players = [0, 1, 2, 3].map(s => [0, [s, `UID${s}`, [`UID${s}`, `P${s}`], false, false]]);
    const rule = Array(54).fill(null);
    rule[1] = 4;
    rule[14] = 2;
    rule[35] = [1, 1, 1];
    rule[51] = true;
    return [
      ['1.0'],
      ['11111111-2222-3333-4444-555555555555', '2026-11-29T12:00:00Z', '2026-11-29T12:00:05Z'],
      [players],
      [13, rule],
      [['25000', '25000', '25000', '25000'], ['0', '0', '0', '0'], [1, 2, 3, 4]],
      {
        recordbeginindex: 0,
        messagelogs: [
          [
            2,
            {
              zhuangfeng,
              jushu: 0,
              changbang: 0,
              lizhibang: [0, 0, 0, 0, 0],
              defen: ['25000', '25000', '25000', '25000'],
              baopai: 'm1',
              shoupai: [
                'm123p456s789z1122',
                'm112233p445566s7',
                'm456p789s123z3344',
                'm789p123s456z5566',
              ],
            },
          ],
          [
            9,
            {
              hules: [
                {
                  l: winnerMf,
                  fangzhongjia: (winnerMf + 1) % 4,
                  fu: 30,
                  fanshu: 4,
                  manguantype: 0,
                  damanguan: null,
                  defen: '7700',
                  baopai: ['m1'],
                  fubaopai: [],
                  hupai,
                  fenpei: ['0', '0', '0', '0'],
                },
              ],
            },
          ],
        ],
      },
    ];
  };

  for (const [zf, mf, rawName, wind] of [
    [0, 0, 'ダブ東', '東'],
    [1, 1, 'ダブ南', '南'],
    [2, 2, 'ダブ西', '西'],
    [3, 3, 'ダブ北', '北'],
    [1, 1, 'ダブル南', '南'],
  ]) {
    const rec = makeRecordWithYaku(zf, mf, [
      { name: rawName, fanshu: '2', baojia: null },
      { name: 'ダブル立直', fanshu: '2', baojia: null },
    ]);
    const { tenhou } = HoloPaipu.convertReplayToTenhou(rec);
    assert.deepEqual(tenhou.log[0][16][2].slice(4), [
      `場風 ${wind}(1飜)`,
      `自風 ${wind}(1飜)`,
      '両立直(2飜)',
    ]);
  }

  // Also verify buildNagaUrl rewrites legacy/raw double-wind yaku strings without mutating input
  const rawRound = JSON.parse(JSON.stringify(synthTenhou.log[0]));
  rawRound[0] = [4, 0, 0];
  rawRound[16] = ['和了', [-2000, 2000, 0, 0], [1, 0, 1, '30符2飜2000点', 'ダブ南(2飜)', 'ドラ(1飜)']];
  const nagaUrl = HoloPaipu.buildNagaUrl(synthTenhou, rawRound, false);
  const decodedSingle = JSON.parse(decodeURIComponent(nagaUrl.slice(HoloPaipu.TENHOU_EDITOR.length)));
  assert.deepEqual(decodedSingle.log[0][16][2].slice(4), ['場風 南(1飜)', '自風 南(1飜)', 'ドラ(1飜)']);
  assert.deepEqual(rawRound[16][2].slice(4), ['ダブ南(2飜)', 'ドラ(1飜)']);
}

// 1.68. 3-player mahjong (Sanma / PF3) conversion, Kita f44, Pon/Kakan dir resolution, MJAI nukidora
{
  const sanmaPlayers = [0, 1, 2].map(s => [0, [s, `UID${s}`, [`UID${s}`, `Sanma${s}`], false, false]]);
  const sanmaRule = Array(54).fill(null);
  sanmaRule[1] = 3;
  sanmaRule[6] = 200;
  sanmaRule[14] = 1; // Tonpu
  sanmaRule[35] = [0, 1, 1];
  sanmaRule[51] = true;

  const sanmaRec = [
    ['1.0'],
    ['8502bdd6-ae1f-4009-8204-828c200f6064', '2026-12-04T01:15:44Z', '2026-12-04T01:15:47Z'],
    [sanmaPlayers],
    [102, sanmaRule],
    [['30900', '43200', '30900'], ['-4.1', '8.2', '-4.1'], [2, 1, 3]],
    {
      recordbeginindex: 0,
      messagelogs: [
        [0, { qijia: 1, playercount: 3 }],
        [
          2,
          {
            zhuangfeng: 0,
            jushu: 1,
            changbang: 1,
            lizhibang: [0, 0, 0, 0, 0],
            defen: ['35000', '35000', '35000'],
            baopai: 's7',
            shoupai: [
              'm19p123456s123z77',
              'm19p234567s234z45',
              'm19p345678s345z67',
            ],
          },
        ],
        [3, { l: 0, p: 'z1' }],
        [6, { l: 0, p: 'z7', lizhiflag: 0 }],
        [3, { l: 1, p: 'z4' }],
        [19, { l: 1, m: 'z4_' }],
        [5, { l: 1, p: 's9' }],
        [6, { l: 1, p: 's9_', lizhiflag: 0 }],
        [3, { l: 2, p: 'p9' }],
        [6, { l: 2, p: 'z7', lizhiflag: 0 }],
        [7, { l: 0, m: 'z777=' }],
        [6, { l: 0, p: 'z1_', lizhiflag: 0 }],
        [3, { l: 1, p: 'p1' }],
        [6, { l: 1, p: 'p1_', lizhiflag: 0 }],
        [3, { l: 2, p: 'p2' }],
        [6, { l: 2, p: 'p2_', lizhiflag: 0 }],
        [3, { l: 0, p: 'z7' }],
        [8, [123456, [], 0, 'z777=7']],
        [4, { l: 0, p: 's1' }],
        [
          9,
          {
            hules: [
              {
                l: 0,
                fangzhongjia: null,
                fu: 40,
                fanshu: 5,
                manguantype: 1,
                damanguan: null,
                defen: '8000',
                baopai: ['s7'],
                fubaopai: [],
                hupai: [
                  { name: '嶺上開花', fanshu: '1', baojia: null },
                  { name: '三元牌 中', fanshu: '1', baojia: null },
                  { name: '抜きドラ', fanshu: '1', baojia: null },
                ],
                fenpei: ['8200', '-4100', '-4100'],
              },
            ],
          },
        ],
      ],
    },
  ];

  const converted = HoloPaipu.convertReplayToTenhou(sanmaRec, '8502bdd6-ae1f-4009-8204-828c200f6064');
  assert.equal(converted.playerCount, 3);
  assert.equal(converted.players.length, 3);
  assert.equal(converted.tenhou.ratingc, 'PF3');
  assert.equal(converted.tenhou.title[0], 'ホロじゃん 三人東喰赤');
  assert.deepEqual(converted.tenhou.name, ['Sanma1', 'Sanma2', 'Sanma0', '']);
  assert.deepEqual(converted.tenhou.rule, { disp: '三東喰赤', aka51: 0, aka52: 1, aka53: 1 });
  assert.equal('aka' in converted.tenhou.rule, false);

  const r0 = converted.tenhou.log[0];
  assert.deepEqual(r0[1], [35000, 35000, 35000, 0]);
  assert.deepEqual(r0[13], []);
  assert.deepEqual(r0[11].slice(0, 2), [44, 39]);
  assert.deepEqual(r0[12].slice(0, 2), ['f44', 60]);
  assert.ok(r0[8].includes('p474747'));
  assert.ok(r0[9].includes('k47474747'));
  assert.deepEqual(r0[16][1], [-4100, 8200, -4100, 0]);
  assert.deepEqual(r0[16][2].slice(0, 4), [1, 1, 1, '満貫4000点∀']);

  const sanmaDoc = HoloPaipu.buildMortalTenhouDoc(converted.tenhou, null, true);
  assert.equal(sanmaDoc.ratingc, 'PF3');
  assert.deepEqual(sanmaDoc.name, ['Aさん', 'Bさん', 'Cさん', '']);
  assert.equal('aka' in sanmaDoc.rule, false);

  const sanmaMjai = HoloPaipu.convertTenhouToMjai(converted.tenhou);
  assert.deepEqual(sanmaMjai[1].tehais[3], Array(13).fill('?'));
  assert.ok(sanmaMjai.some(e => e.type === 'nukidora' && e.actor === 2 && e.pai === 'N'));
  assert.ok(sanmaMjai.some(e => e.type === 'pon' && e.actor === 1 && e.target === 0 && e.pai === 'C'));
  assert.ok(sanmaMjai.some(e => e.type === 'kakan' && e.actor === 1 && e.pai === 'C'));
  assert.equal(sanmaMjai[sanmaMjai.length - 3].type, 'hora');

  // Unsupported player count (e.g. 2P) must still throw UNSUPPORTED_PLAYER_COUNT
  const badRule = [...sanmaRule];
  badRule[1] = 2;
  const badRec = [...sanmaRec];
  badRec[3] = [102, badRule];
  assert.throws(() => HoloPaipu.convertReplayToTenhou(badRec), err => err.code === 'UNSUPPORTED_PLAYER_COUNT');
}

// 1.7. MessagePack decoder security hardening tests (prototype pollution & bounds)
{
  // Build msgpack array(6) where index 5 is map(2): { "__proto__": { "polluted": 1 }, "safe": 42 }
  const encStr = s => {
    const b = Buffer.from(s, 'utf8');
    return Buffer.concat([Buffer.from([0xa0 | b.length]), b]);
  };
  const protoPayload = Buffer.concat([
    Buffer.from([0x96, 0x01, 0x02, 0x03, 0x04, 0x05]), // fixarray(6), elements 0..4
    Buffer.from([0x82]), // fixmap(2)
    encStr('__proto__'),
    Buffer.from([0x81]), // fixmap(1)
    encStr('polluted'),
    Buffer.from([0x01]),
    encStr('safe'),
    Buffer.from([42]),
  ]);
  const decoded = HoloPaipu.decodeReplayBytes(new Uint8Array(protoPayload));
  assert.equal(({}).polluted, undefined, 'Object.prototype must not be polluted');
  assert.equal(Object.getPrototypeOf(decoded[5]), null, 'Decoded map should have null prototype');
  assert.equal(decoded[5].safe, 42);
  assert.equal('__proto__' in decoded[5], false);

  // Truncated string length must throw DECODE_FAILED
  const truncatedStr = new Uint8Array([0xda, 0x00, 0x20, 0x41, 0x42]);
  assert.throws(() => HoloPaipu.decodeReplayBytes(truncatedStr), err => err.code === 'DECODE_FAILED');

  // Oversized array (> MAX_COLLECTION_ITEMS = 2,000,000) must throw DECODE_FAILED
  const hugeArray = new Uint8Array([0xdd, 0x01, 0x00, 0x00, 0x00]); // array32 len = 16,777,216
  assert.throws(() => HoloPaipu.decodeReplayBytes(hugeArray), err => err.code === 'DECODE_FAILED');
}

// 1.7. Mortal-only 4P East-to-South conversion (with double-ron 場風 & collision safety)
{
  const east4p = {
    ver: 2.3,
    ref: 'east-4p-test',
    ratingc: 'PF4',
    title: ['ホロじゃん 四人東喰赤', '2026-12-06 00:00 UTC'],
    name: ['P0', 'P1', 'P2', 'P3'],
    rule: { disp: '四東喰赤', aka: 1, aka51: 1, aka52: 1, aka53: 1 },
    log: [
      [
        [0, 0, 0],
        [25000, 25000, 25000, 25000],
        [11], [], [], [], [], [], [], [], [], [], [], [], [], [],
        ['和了', [2000, -2000, 0, 0], [0, 1, 0, '30符2飜2000点', '立直(1飜)', '断幺九(1飜)']],
      ],
      [
        [1, 0, 0],
        [27000, 23000, 25000, 25000],
        [12], [], [], [], [], [], [], [], [], [], [], [], [], [],
        [
          '和了',
          [2000, -2000, 0, 0],
          [0, 1, 0, '30符2飜2000点', '場風 東(1飜)', 'ドラ(1飜)'],
          [0, -2000, 2000, 0],
          [2, 1, 2, '30符2飜2000点', '場風 東(1飜)', '赤ドラ(1飜)'],
        ],
      ],
      [
        [2, 0, 0],
        [29000, 19000, 27000, 25000],
        [13], [], [], [], [], [], [], [], [], [], [], [], [], [],
        ['流局', [1500, 1500, -1500, -1500]],
      ],
      [
        [4, 0, 0],
        [30500, 20500, 25500, 23500],
        [14], [], [], [], [], [], [], [], [], [], [], [], [], [],
        ['和了', [0, 2000, -2000, 0], [1, 2, 1, '30符2飜2000点', '場風 南(1飜)', '自風 南(1飜)']],
      ],
    ],
  };

  assert.equal(HoloPaipu.isFourPlayerEastGame(east4p), true);

  // Default buildMortalTenhouDoc (used by Gokujan/Miai) keeps East-only untouched
  const rawDoc = HoloPaipu.buildMortalTenhouDoc(east4p, null, false);
  assert.equal(rawDoc.rule.disp, '四東喰赤');
  assert.deepEqual(rawDoc.log.map(h => h[0][0]), [0, 1, 2, 4]);

  // Mortal-only eastToSouth conversion
  const { doc: convDoc, stats } = HoloPaipu.convertEastToSouthForMortal(rawDoc);
  assert.equal(stats.applied, true);
  assert.equal(convDoc.rule.disp, '四南喰赤');
  assert.equal(convDoc.title[0], 'ホロじゃん 四人南喰赤');
  assert.deepEqual(convDoc.log.map(h => h[0][0]), [0, 1, 6, 4]);
  assert.equal(stats.shiftedCount, 1);
  assert.equal(stats.roundWindRollbackCount, 2);
  assert.equal(stats.collisionRollbackCount, 1);
  // Original input must never be mutated
  assert.deepEqual(east4p.log.map(h => h[0][0]), [0, 1, 2, 4]);

  // formatMortalTenhouJson & convertTenhouToMjai with { eastToSouth: true }
  const mortalJson = JSON.parse(HoloPaipu.formatMortalTenhouJson(east4p, null, false, false, { eastToSouth: true }));
  assert.equal(mortalJson.rule.disp, '四南喰赤');
  assert.deepEqual(mortalJson.log.map(h => h[0][0]), [0, 1, 6, 4]);
  const mjaiEvts = HoloPaipu.convertTenhouToMjai(east4p, null, { eastToSouth: true });
  assert.deepEqual(
    mjaiEvts.filter(e => e.type === 'start_kyoku').map(e => e.bakaze),
    ['E', 'E', 'S', 'S']
  );

  // Hanchan & 3P East must return false
  assert.equal(HoloPaipu.isFourPlayerEastGame(synthTenhou), false);
  const sanmaEast = { ...east4p, ratingc: 'PF3', rule: { disp: '三東喰赤', aka51: 0, aka52: 1, aka53: 1 } };
  assert.equal(HoloPaipu.isFourPlayerEastGame(sanmaEast), false);
}

// 1.8. Epsilon AI Reviewer MJAI conversion (3P kita + 3-seat arrays, Kiriage Mangan, 4-Kan abort, closing bust round)
{
  const players = [0, 1, 2, 3].map(s => [0, [s, `UID${s}`, [`UID${s}`, `Player${s}`], false, false]]);
  const rule = Array(54).fill(null);
  rule[1] = 4;
  rule[14] = 1;
  rule[35] = [1, 1, 1];
  rule[51] = true;
  const rec = [
    ['1.0'],
    ['eps-4p-test', '2026-12-08T00:00:00Z', '2026-12-08T00:00:05Z'],
    [players],
    [13, rule],
    [['17000', '33000', '25000', '25000'], ['0', '0', '0', '0'], [4, 1, 2, 3]],
    {
      recordbeginindex: 0,
      messagelogs: [
        [
          2,
          {
            zhuangfeng: 0,
            jushu: 0,
            changbang: 0,
            lizhibang: [0, 0, 0, 0, 0],
            defen: ['25000', '25000', '25000', '25000'],
            baopai: 'm1',
            shoupai: [
              'm123p456s789z1122',
              'm234p567s234m55p88',
              'm456p789s123z3344',
              'm789p123s456z5566',
            ],
          },
        ],
        [3, { l: 0, p: 'm5' }],
        [6, { l: 0, p: 'm5_', lizhiflag: 0 }],
        [
          9,
          {
            hules: [
              {
                l: 1,
                fangzhongjia: 0,
                fu: 30,
                fanshu: 4,
                manguantype: 1,
                damanguan: null,
                defen: '8000',
                baopai: ['m1'],
                fubaopai: [],
                hupai: [
                  { name: '平和', fanshu: '1', baojia: null },
                  { name: 'ドラ', fanshu: '3', baojia: null },
                ],
                fenpei: ['-8000', '8000', '0', '0'],
              },
            ],
          },
        ],
        [
          2,
          {
            zhuangfeng: 0,
            jushu: 1,
            changbang: 0,
            lizhibang: [0, 0, 0, 0, 0],
            defen: ['33000', '25000', '25000', '17000'],
            baopai: 'p1',
            shoupai: [
              'm111p456s789z1122',
              'm234p567s234m55p88',
              'm456p789s123z3344',
              'm789p123s456z5566',
            ],
          },
        ],
        [3, { l: 0, p: 'm1' }],
        [8, [123456, [], 0, 'm1111']],
        [17, { pingjutype: 5, shoupai: ['', '', '', ''], fenpei: ['0', '0', '0', '0'] }],
      ],
    },
  ];
  const { tenhou, roundMeta } = HoloPaipu.convertReplayToTenhou(rec, 'eps-4p-test');
  const { events: epsEvts, stats } = HoloPaipu.convertTenhouToEpsilonMjai(tenhou, null, { roundMeta });
  assert.deepEqual(epsEvts[0], { type: 'start_game', names: ['Player0', 'Player1', 'Player2', 'Player3'] });
  assert.equal(stats.kiriageCount, 1);
  assert.equal(stats.fourKansHealedCount, 1);
  assert.equal(stats.closingRoundAppended, true);
  const horas = epsEvts.filter(e => e.type === 'hora');
  assert.deepEqual(horas[0].deltas, [-7700, 7700, 0, 0]);
  const sks = epsEvts.filter(e => e.type === 'start_kyoku');
  assert.deepEqual(sks[1].scores, [17300, 32700, 25000, 25000]);
  assert.equal(sks.length, 3);
  assert.deepEqual(epsEvts.find(e => e.type === 'ryukyoku'), {
    type: 'ryukyoku',
    reason: 'sukaikan',
    deltas: [0, 0, 0, 0],
  });

  // 3P Sanma Epsilon MJAI
  const players3 = [0, 1, 2].map(s => [0, [s, `UID${s}`, [`UID${s}`, `Sanma${s}`], false, false]]);
  const rule3 = Array(54).fill(null);
  rule3[1] = 3;
  rule3[6] = 200;
  rule3[14] = 2;
  rule3[35] = [0, 1, 1];
  rule3[51] = true;
  const rec3 = [
    ['1.0'],
    ['eps-3p-test', '2026-12-08T00:00:00Z', '2026-12-08T00:00:05Z'],
    [players3],
    [102, rule3],
    [['35000', '35000', '35000'], ['0', '0', '0'], [1, 2, 3]],
    {
      recordbeginindex: 0,
      messagelogs: [
        [
          2,
          {
            zhuangfeng: 0,
            jushu: 0,
            changbang: 0,
            lizhibang: [0, 0, 0, 0, 0],
            defen: ['35000', '35000', '35000'],
            baopai: 's7',
            shoupai: ['m19p123456s123z44', 'm19p234567s234z55', 'm19p345678s345z66'],
          },
        ],
        [3, { l: 0, p: 'z4' }],
        [19, { l: 0, m: 'z4_' }],
        [5, { l: 0, p: 's9' }],
        [6, { l: 0, p: 's9_', lizhiflag: 0 }],
        [17, { pingjutype: 1, shoupai: ['', '', ''], fenpei: ['0', '0', '0'] }],
      ],
    },
  ];
  const conv3 = HoloPaipu.convertReplayToTenhou(rec3, 'eps-3p-test');
  const { events: eps3, stats: stats3 } = HoloPaipu.convertTenhouToEpsilonMjai(conv3.tenhou, null, {
    roundMeta: conv3.roundMeta,
  });
  assert.deepEqual(eps3[0], { type: 'start_game', names: ['Sanma0', 'Sanma1', 'Sanma2'] });
  assert.equal(eps3[1].scores.length, 3);
  assert.equal(eps3[1].tehais.length, 3);
  assert.ok(eps3.some(e => e.type === 'kita' && e.actor === 0 && e.pai === 'N'));
  assert.ok(!eps3.some(e => e.type === 'nukidora'));
  assert.equal(stats3.closingRoundAppended, true);
  assert.equal(
    HoloPaipu.formatEpsilonMjaiJsonl(conv3.tenhou, null, { roundMeta: conv3.roundMeta }).split('\n').length,
    eps3.length
  );
}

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
  assert.ok(players.length === 3 || players.length === 4);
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
