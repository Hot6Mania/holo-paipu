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

assert.throws(() => HoloPaipu.parsePaipuInput('invalid-id'));
assert.throws(() => HoloPaipu.parsePaipuInput('3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@5'));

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
