/* Pure client-side HoloMahjong (.rec) LZ4 + MessagePack decoder & Tenhou/6 + NAGA converter.
 * Zero external dependencies. Runs identically in browsers and Node.js.
 */
(() => {
  'use strict';

  const UUID_RE = /([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})(?:@([0-3]))?/;
  const TENHOU_EDITOR = 'https://tenhou.net/5/#json=';
  const TENHOU6_EDITOR = 'https://tenhou.net/6/#json=';
  const MORTAL_REVIEW_URL = 'https://mjai.ekyu.moe/';
  const GOKUJAN_REVIEW_URL = 'https://gokujan.com/';
  const MIAI_REVIEW_URL = 'https://riichi.miai.moe/';
  const MAX_DECOMPRESSED = 32 * 1024 * 1024;
  const MAX_COLLECTION_ITEMS = 2_000_000;
  const MAX_DEPTH = 64;
  const SUIT_BASE = { m: 10, p: 20, s: 30, z: 40 };
  const RED_FIVE = { m: 51, p: 52, s: 53 };
  const WINDS_KO = ['동', '남', '서', '북'];
  const WINDS_JA = ['東', '南', '西', '北'];
  const WINDS_EN = ['East', 'South', 'West', 'North'];
  const WINDS_MJAI = ['E', 'S', 'W', 'N'];
  const OUTCOME_I18N = {
    '流局': { ko: '유국', ja: '流局', 'zh-TW': '流局', en: 'Exhaustive Draw' },
    '全員聴牌': { ko: '전원 텐파이', ja: '全員聴牌', 'zh-TW': '全員聽牌', en: 'All Tenpai' },
    '全員不聴': { ko: '전원 노텐', ja: '全員不聴', 'zh-TW': '全員不聽', en: 'All Noten' },
    '流し満貫': { ko: '유국만관', ja: '流し満貫', 'zh-TW': '流局滿貫', en: 'Nagashi Mangan' },
    '四風連打': { ko: '사풍연타', ja: '四風連打', 'zh-TW': '四風連打', en: 'Four Winds Abort' },
    '九種九牌': { ko: '구종구패', ja: '九種九牌', 'zh-TW': '九種九牌', en: 'Nine Terminals Abort' },
    '四家立直': { ko: '사가리치', ja: '四家立直', 'zh-TW': '四家立直', en: 'Four Riichi Abort' },
    '四槓散了': { ko: '사깡산료', ja: '四槓散了', 'zh-TW': '四槓散了', en: 'Four Kans Abort' },
    '三家和了': { ko: '삼가화료', ja: '三家和了', 'zh-TW': '三家和了', en: 'Triple Ron Abort' },
    '不明': { ko: '알 수 없음', ja: '不明', 'zh-TW': '未知', en: 'Unknown' },
  };
  const TIER_I18N = {
    '満貫': { ko: '만관', 'zh-TW': '滿貫', en: 'Mangan' },
    '跳満': { ko: '하네만', 'zh-TW': '跳滿', en: 'Haneman' },
    '倍満': { ko: '배만', 'zh-TW': '倍滿', en: 'Baiman' },
    '三倍満': { ko: '삼배만', 'zh-TW': '三倍滿', en: 'Sanbaiman' },
    '役満': { ko: '역만', 'zh-TW': '役滿', en: 'Yakuman' },
  };

  function makeError(code, message, params = null) {
    const err = new Error(message);
    err.code = code;
    if (params) err.params = params;
    return err;
  }

  function formatScoreDescForLang(scoreDesc, lang) {
    const text = String(scoreDesc || '');
    if (lang === 'ja' || !text) return text;

    const formatPoints = raw => {
      if (lang === 'ko') {
        if (raw.endsWith('点∀')) return `${raw.slice(0, -2)}점 올`;
        if (raw.endsWith('点')) return `${raw.slice(0, -1)}점`;
        return raw;
      }
      if (lang === 'zh-TW') {
        if (raw.endsWith('点∀')) return `${raw.slice(0, -2)}點 ALL`;
        if (raw.endsWith('点')) return `${raw.slice(0, -1)}點`;
        return raw;
      }
      if (raw.endsWith('点∀')) return `${raw.slice(0, -2)} all`;
      if (raw.endsWith('点')) return raw.slice(0, -1);
      return raw;
    };

    const fuHanMatch = text.match(/^(\d+)符(\d+)飜(.+)$/);
    if (fuHanMatch) {
      const [, fu, han, pts] = fuHanMatch;
      if (lang === 'ko') return `${fu}부 ${han}판 ${formatPoints(pts)}`;
      if (lang === 'zh-TW') return `${fu}符${han}番 ${formatPoints(pts)}`;
      return `${fu} fu ${han} han ${formatPoints(pts)}`;
    }

    for (const [tierJa, labels] of Object.entries(TIER_I18N)) {
      if (text.startsWith(tierJa)) {
        const rest = text.slice(tierJa.length);
        const tierText = labels[lang] || tierJa;
        return rest ? `${tierText} ${formatPoints(rest)}` : tierText;
      }
    }
    return formatPoints(text);
  }
  const HONOR_MJAI = { 41: 'E', 42: 'S', 43: 'W', 44: 'N', 45: 'P', 46: 'F', 47: 'C' };
  const RED_MJAI = { 51: '5mr', 52: '5pr', 53: '5sr' };
  const ANON_NAMES = ['Aさん', 'Bさん', 'Cさん', 'Dさん'];
  const ANON_NAMES_3P = ['Aさん', 'Bさん', 'Cさん', ''];
  const MANGUAN_LABEL = { 1: '満貫', 2: '跳満', 3: '倍満', 4: '三倍満', 5: '役満' };
  const PINGJU_LABEL = {
    2: '四風連打',
    3: '九種九牌',
    4: '四家立直',
    5: '四槓散了',
    6: '三家和了',
  };
  const YAKU_MAP = {
    '三元牌 白': '役牌 白',
    '三元牌 發': '役牌 發',
    '三元牌 発': '役牌 發',
    '三元牌 中': '役牌 中',
    '翻牌 白': '役牌 白',
    '翻牌 發': '役牌 發',
    '翻牌 発': '役牌 發',
    '翻牌 中': '役牌 中',
    'ダブル立直': '両立直',
    '役牌:白': '役牌 白',
    '役牌:發': '役牌 發',
    '役牌:発': '役牌 發',
    '役牌:中': '役牌 中',
    '役牌 発': '役牌 發',
    '場風東': '場風 東',
    '場風南': '場風 南',
    '場風西': '場風 西',
    '場風北': '場風 北',
    '自風東': '自風 東',
    '自風南': '自風 南',
    '自風西': '自風 西',
    '自風北': '自風 北',
    '数え役満': '役満',
    '国士無双十三面': '国士無双十三面待ち',
  };
  const DOUBLE_WIND_RE = /^(?:ダブ|ダブル|連風牌?)\s*([東南西北])$/;
  const NAGA_DOUBLE_WIND_RE = /^(?:ダブ|ダブル|連風牌?)\s*([東南西北])(?:\(\d+飜\))?$/;
  const utf8Decoder = new TextDecoder('utf-8');

  function parsePaipuInput(text) {
    if (typeof text !== 'string') {
      throw makeError('EMPTY_INPUT', '패보 ID를 입력해 주세요.');
    }
    const cleaned = text.trim();
    if (!cleaned || cleaned.length > 4096) {
      throw makeError('INVALID_INPUT', '유효한 홀로마작 패보 ID를 입력해 주세요.');
    }
    const match = cleaned.match(UUID_RE);
    if (!match) {
      throw makeError(
        'UUID_NOT_FOUND',
        '홀로마작 패보 ID(예: 3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e@1)를 찾지 못했습니다.'
      );
    }
    const endIdx = (match.index || 0) + match[0].length;
    if (match[2] === undefined && cleaned[endIdx] === '@') {
      throw makeError('INVALID_SEAT', '시점 좌석 번호(@seat)는 0~3 사이여야 합니다.');
    }
    const paipuId = match[1].toLowerCase();
    const lookSeat = match[2] !== undefined ? Number(match[2]) : null;
    return {
      paipuId,
      lookSeat,
      canonicalId: lookSeat !== null ? `${paipuId}@${lookSeat}` : paipuId,
    };
  }

  function lz4DecompressBlock(src, uncompressedSize) {
    if (!Number.isInteger(uncompressedSize) || uncompressedSize < 0 || uncompressedSize > MAX_DECOMPRESSED) {
      throw makeError('DECODE_FAILED', `LZ4 압축 해제 크기가 허용 범위를 초과했습니다: ${uncompressedSize}`);
    }
    const out = new Uint8Array(uncompressedSize);
    let i = 0;
    let o = 0;
    const n = src.length;

    while (i < n) {
      const token = src[i++];
      let litLen = token >>> 4;
      if (litLen === 15) {
        while (true) {
          if (i >= n) throw makeError('DECODE_FAILED', 'LZ4 리터럴 길이가 손상되었습니다.');
          const extra = src[i++];
          litLen += extra;
          if (extra !== 255) break;
        }
      }
      if (i + litLen > n || o + litLen > uncompressedSize) {
        throw makeError('DECODE_FAILED', 'LZ4 리터럴 데이터가 경계를 벗어났습니다.');
      }
      out.set(src.subarray(i, i + litLen), o);
      i += litLen;
      o += litLen;

      if (i >= n) break;
      if (i + 2 > n) throw makeError('DECODE_FAILED', 'LZ4 오프셋이 손상되었습니다.');
      const offset = src[i] | (src[i + 1] << 8);
      i += 2;
      if (offset <= 0 || offset > o) {
        throw makeError('DECODE_FAILED', `유효하지 않은 LZ4 오프셋입니다: ${offset}`);
      }

      let matchLen = (token & 0x0f) + 4;
      if ((token & 0x0f) === 15) {
        while (true) {
          if (i >= n) throw makeError('DECODE_FAILED', 'LZ4 매치 길이가 손상되었습니다.');
          const extra = src[i++];
          matchLen += extra;
          if (extra !== 255) break;
        }
      }
      if (o + matchLen > uncompressedSize) {
        throw makeError('DECODE_FAILED', 'LZ4 매치 데이터가 출력 크기를 초과했습니다.');
      }
      let start = o - offset;
      for (let k = 0; k < matchLen; k++) {
        out[o++] = out[start++];
      }
    }
    if (o !== uncompressedSize) {
      throw makeError('DECODE_FAILED', `LZ4 압축 해제 크기 불일치: 기대 ${uncompressedSize}B, 실제 ${o}B`);
    }
    return out;
  }

  class MsgPackReader {
    constructor(bytes) {
      this.bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      this.view = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
      this.pos = 0;
    }

    read(depth = 0) {
      if (depth > MAX_DEPTH) throw makeError('DECODE_FAILED', 'MessagePack 중첩 깊이가 너무 깊습니다.');
      if (this.pos >= this.bytes.length) throw makeError('DECODE_FAILED', 'MessagePack 데이터가 잘렸습니다.');
      const b = this.bytes[this.pos++];

      if (b <= 0x7f) return b;
      if (b >= 0xe0) return b - 256;
      if (b >= 0x80 && b <= 0x8f) return this._map(b & 0x0f, depth);
      if (b >= 0x90 && b <= 0x9f) return this._arr(b & 0x0f, depth);
      if (b >= 0xa0 && b <= 0xbf) return this._str(b & 0x1f);

      switch (b) {
        case 0xc0: return null;
        case 0xc2: return false;
        case 0xc3: return true;
        case 0xc4: return this._bin(this._u8());
        case 0xc5: return this._bin(this._u16());
        case 0xc6: return this._bin(this._u32());
        case 0xc7: return this._ext(this._u8(), depth);
        case 0xc8: return this._ext(this._u16(), depth);
        case 0xc9: return this._ext(this._u32(), depth);
        case 0xca: { this._ensure(4); const v = this.view.getFloat32(this.pos, false); this.pos += 4; return v; }
        case 0xcb: { this._ensure(8); const v = this.view.getFloat64(this.pos, false); this.pos += 8; return v; }
        case 0xcc: return this._u8();
        case 0xcd: return this._u16();
        case 0xce: return this._u32();
        case 0xcf: return this._u64();
        case 0xd0: return this._i8();
        case 0xd1: return this._i16();
        case 0xd2: return this._i32();
        case 0xd3: return this._i64();
        case 0xd4: return this._ext(1, depth);
        case 0xd5: return this._ext(2, depth);
        case 0xd6: return this._ext(4, depth);
        case 0xd7: return this._ext(8, depth);
        case 0xd8: return this._ext(16, depth);
        case 0xd9: return this._str(this._u8());
        case 0xda: return this._str(this._u16());
        case 0xdb: return this._str(this._u32());
        case 0xdc: return this._arr(this._u16(), depth);
        case 0xdd: return this._arr(this._u32(), depth);
        case 0xde: return this._map(this._u16(), depth);
        case 0xdf: return this._map(this._u32(), depth);
        default:
          throw makeError('DECODE_FAILED', `알 수 없는 MessagePack 태그: 0x${b.toString(16)}`);
      }
    }

    _ensure(len) {
      if (!Number.isInteger(len) || len < 0 || this.pos + len > this.bytes.length) {
        throw makeError('DECODE_FAILED', 'MessagePack 데이터가 잘렸습니다.');
      }
    }
    _u8() { this._ensure(1); const v = this.view.getUint8(this.pos); this.pos += 1; return v; }
    _u16() { this._ensure(2); const v = this.view.getUint16(this.pos, false); this.pos += 2; return v; }
    _u32() { this._ensure(4); const v = this.view.getUint32(this.pos, false); this.pos += 4; return v; }
    _i8() { this._ensure(1); const v = this.view.getInt8(this.pos); this.pos += 1; return v; }
    _i16() { this._ensure(2); const v = this.view.getInt16(this.pos, false); this.pos += 2; return v; }
    _i32() { this._ensure(4); const v = this.view.getInt32(this.pos, false); this.pos += 4; return v; }
    _u64() {
      this._ensure(8);
      const hi = this.view.getUint32(this.pos, false);
      const lo = this.view.getUint32(this.pos + 4, false);
      this.pos += 8;
      return hi * 4294967296 + lo;
    }
    _i64() {
      this._ensure(8);
      const hi = this.view.getInt32(this.pos, false);
      const lo = this.view.getUint32(this.pos + 4, false);
      this.pos += 8;
      return hi * 4294967296 + lo;
    }
    _str(len) {
      this._ensure(len);
      const sub = this.bytes.subarray(this.pos, this.pos + len);
      this.pos += len;
      return utf8Decoder.decode(sub);
    }
    _bin(len) {
      this._ensure(len);
      const sub = this.bytes.subarray(this.pos, this.pos + len);
      this.pos += len;
      return sub;
    }
    _arr(len, depth) {
      if (len > MAX_COLLECTION_ITEMS) {
        throw makeError('DECODE_FAILED', `MessagePack 배열 크기가 허용 한도를 초과했습니다: ${len}`);
      }
      const arr = new Array(len);
      for (let i = 0; i < len; i++) arr[i] = this.read(depth + 1);
      return arr;
    }
    _map(len, depth) {
      if (len > MAX_COLLECTION_ITEMS) {
        throw makeError('DECODE_FAILED', `MessagePack 맵 크기가 허용 한도를 초과했습니다: ${len}`);
      }
      const obj = Object.create(null);
      for (let i = 0; i < len; i++) {
        const k = this.read(depth + 1);
        const v = this.read(depth + 1);
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        obj[k] = v;
      }
      return obj;
    }
    _ext(len, depth) {
      const code = this._i8();
      this._ensure(len);
      const payload = this.bytes.subarray(this.pos, this.pos + len);
      this.pos += len;
      if (code === 99) {
        const inner = new MsgPackReader(payload);
        const origLen = inner.read(depth + 1);
        const raw = lz4DecompressBlock(payload.subarray(inner.pos), origLen);
        return new MsgPackReader(raw).read(depth + 1);
      }
      if (code === 98) {
        const inner = new MsgPackReader(payload);
        const lengths = inner.read(depth + 1);
        if (!Array.isArray(lengths) || lengths.length > MAX_COLLECTION_ITEMS) {
          throw makeError('DECODE_FAILED', 'LZ4BlockArray 길이 헤더가 손상되었습니다.');
        }
        let total = 0;
        for (const blen of lengths) {
          if (!Number.isInteger(blen) || blen < 0 || total + blen > MAX_DECOMPRESSED) {
            throw makeError('DECODE_FAILED', 'LZ4BlockArray 크기가 너무 큽니다.');
          }
          total += blen;
        }
        const out = new Uint8Array(total);
        let offset = 0;
        for (const blen of lengths) {
          const block = inner.read(depth + 1);
          if (!(block instanceof Uint8Array)) {
            throw makeError('DECODE_FAILED', 'LZ4BlockArray 블록 형식이 손상되었습니다.');
          }
          const part = lz4DecompressBlock(block, blen);
          out.set(part, offset);
          offset += blen;
        }
        return new MsgPackReader(out).read(depth + 1);
      }
      return { __ext: code, bytes: payload };
    }
  }

  function decodeReplayBytes(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (!bytes.length) throw makeError('EMPTY_REPLAY', '패보 데이터가 비어 있습니다.');
    const obj = new MsgPackReader(bytes).read();
    if (!Array.isArray(obj) || obj.length < 6) {
      throw makeError('INVALID_RECORD', '유효한 HoloMahjong ReplayRecordObject 형식이 아닙니다.');
    }
    return obj;
  }

  function tileStrToTenhou(tile) {
    const clean = String(tile).trim().replace(/[_*]+$/g, '');
    if (clean.length !== 2 || !(clean[0] in SUIT_BASE) || !/^\d$/.test(clean[1])) {
      throw makeError('DECODE_FAILED', `알 수 없는 패 표기입니다: ${tile}`);
    }
    const suit = clean[0];
    const num = Number(clean[1]);
    if (num === 0) {
      if (!(suit in RED_FIVE)) throw makeError('DECODE_FAILED', `자패에는 적도라가 없습니다: ${tile}`);
      return RED_FIVE[suit];
    }
    return SUIT_BASE[suit] + num;
  }

  function parseShoupai(shoupai) {
    const main = String(shoupai || '').split(',')[0];
    const tiles = [];
    let suit = null;
    for (const ch of main) {
      if (ch in SUIT_BASE) suit = ch;
      else if (ch >= '0' && ch <= '9') {
        if (!suit) throw makeError('DECODE_FAILED', `배패 문자열 오류: ${shoupai}`);
        tiles.push(tileStrToTenhou(suit + ch));
      }
    }
    return tiles;
  }

  function parseMeldDigits(meld) {
    const m = String(meld).trim();
    if (m.length < 4 || !(m[0] in SUIT_BASE)) throw makeError('DECODE_FAILED', `알 수 없는 면자 표기입니다: ${meld}`);
    const suit = m[0];
    const body = m.slice(1);
    let dirChar = null;
    let dirPos = -1;
    for (let i = 0; i < body.length; i++) {
      if (body[i] === '-' || body[i] === '=' || body[i] === '+') {
        dirChar = body[i];
        dirPos = i;
        break;
      }
    }
    const toTiles = s => [...s].filter(c => c >= '0' && c <= '9').map(c => tileStrToTenhou(suit + c));
    if (dirChar === null) return { left: toTiles(body), dirChar: null, calledIdx: null, right: [] };
    const left = toTiles(body.slice(0, dirPos));
    const right = toTiles(body.slice(dirPos + 1));
    if (!left.length) throw makeError('DECODE_FAILED', `호출 패가 없는 면자입니다: ${meld}`);
    return { left, dirChar, calledIdx: left.length - 1, right };
  }

  function baseTile(t) {
    return t === 51 ? 15 : t === 52 ? 25 : t === 53 ? 35 : t;
  }

  function detectPlayerCount(tenhou) {
    if (!tenhou || typeof tenhou !== 'object') return 4;
    if (String(tenhou.ratingc || '').toUpperCase() === 'PF3') return 3;
    const disp = String((tenhou.rule && tenhou.rule.disp) || '');
    if (disp.includes('三') || disp.includes('3-Player')) return 3;
    if (Array.isArray(tenhou.name) && tenhou.name.length === 4 && tenhou.name[3] === '') {
      const logs = Array.isArray(tenhou.log) ? tenhou.log : [];
      if (!logs.length || logs.every(r => Array.isArray(r) && r.length > 15 && !r[13].length && !r[14].length && !r[15].length)) {
        return 3;
      }
    }
    return 4;
  }

  function encodeFulouToTenhou(meld, dirOverride = null) {
    const { left, dirChar, calledIdx, right } = parseMeldDigits(meld);
    if (dirChar === null || calledIdx === null) throw makeError('DECODE_FAILED', `부로 방향 기호 누락: ${meld}`);
    const effectiveDir = dirOverride === '-' || dirOverride === '=' || dirOverride === '+' ? dirOverride : dirChar;
    const called = left[calledIdx];
    const others = left.slice(0, calledIdx).concat(right);
    const all = [called, ...others];

    if (all.length === 3 && new Set(all.map(baseTile)).size === 3) {
      return { encoded: `c${called}${others[0]}${others[1]}`, isDaiminkan: false, effectiveDir };
    }
    if (all.length === 3) {
      if (effectiveDir === '-') return { encoded: `p${called}${others[0]}${others[1]}`, isDaiminkan: false, effectiveDir };
      if (effectiveDir === '=') return { encoded: `${others[0]}p${called}${others[1]}`, isDaiminkan: false, effectiveDir };
      return { encoded: `${others[0]}${others[1]}p${called}`, isDaiminkan: false, effectiveDir };
    }
    if (all.length === 4) {
      if (effectiveDir === '-') return { encoded: `m${called}${others[0]}${others[1]}${others[2]}`, isDaiminkan: true, effectiveDir };
      if (effectiveDir === '=') return { encoded: `${others[0]}m${called}${others[1]}${others[2]}`, isDaiminkan: true, effectiveDir };
      return { encoded: `${others[0]}${others[1]}${others[2]}m${called}`, isDaiminkan: true, effectiveDir };
    }
    throw makeError('DECODE_FAILED', `지원하지 않는 부로 패 개수입니다: ${meld}`);
  }

  function encodeGangToTenhou(meld, dirOverride = null) {
    const { left, dirChar, calledIdx, right } = parseMeldDigits(meld);
    if (dirChar === null) {
      if (left.length !== 4) throw makeError('DECODE_FAILED', `안깡 패 개수 오류: ${meld}`);
      return `${left[0]}${left[1]}${left[2]}a${left[3]}`;
    }
    if (left.length !== 3 || right.length !== 1 || calledIdx === null) {
      throw makeError('DECODE_FAILED', `가깡 형식 오류: ${meld}`);
    }
    const effectiveDir = dirOverride === '-' || dirOverride === '=' || dirOverride === '+' ? dirOverride : dirChar;
    const called = left[calledIdx];
    const [o1, o2] = left;
    const added = right[0];
    if (effectiveDir === '-') return `k${added}${called}${o1}${o2}`;
    if (effectiveDir === '=') return `${o1}k${added}${called}${o2}`;
    return `${o1}${o2}k${added}${called}`;
  }

  function formatYaku(item, prevalent, seatWind) {
    const rawName = String(item.name || '').trim();
    const doubleWind = rawName.match(DOUBLE_WIND_RE);
    if (doubleWind) {
      const wind = doubleWind[1];
      return [`場風 ${wind}(1飜)`, `自風 ${wind}(1飜)`];
    }
    if (rawName === '連風牌') {
      return [`場風 ${prevalent}(1飜)`, `自風 ${seatWind}(1飜)`];
    }

    let name = YAKU_MAP[rawName] || rawName;
    name = name.replace('役牌:場風牌', `場風 ${prevalent}`).replace('役牌:自風牌', `自風 ${seatWind}`);
    if (name === '場風牌') name = `場風 ${prevalent}`;
    else if (name === '自風牌') name = `自風 ${seatWind}`;

    const fs = item.fanshu == null ? '' : String(item.fanshu).trim();
    if (fs.startsWith('*')) return [`${name}(役満)`];
    if (/^\d+$/.test(fs)) return [`${name}(${Number(fs)}飜)`];
    return [name];
  }

  function formatScoreDesc(hule, isTsumo, isDealer, honba, fenpeiMf, honbaPerLoser = 100) {
    const defen = Number(hule.defen || 0);
    const fu = Number(hule.fu || 0);
    const han = Number(hule.fanshu || 0);
    const mt = Number(hule.manguantype || 0);
    let scorePart;
    if (isTsumo) {
      if (isDealer) {
        const each = Math.max(0, -fenpeiMf[1] - honba * honbaPerLoser);
        scorePart = `${each}点∀`;
      } else {
        const parentPay = Math.max(0, -fenpeiMf[0] - honba * honbaPerLoser);
        const winnerMf = Number(hule.l || 0);
        let otherChild = 1;
        for (let i = 1; i < fenpeiMf.length; i++) {
          if (i !== winnerMf) {
            otherChild = i;
            break;
          }
        }
        const childPay = Math.max(0, -fenpeiMf[otherChild] - honba * honbaPerLoser);
        scorePart = `${childPay}-${parentPay}点`;
      }
    } else {
      scorePart = `${defen}点`;
    }
    if (hule.damanguan || mt >= 5) return `役満${scorePart}`;
    if (MANGUAN_LABEL[mt]) return `${MANGUAN_LABEL[mt]}${scorePart}`;
    return `${fu}符${han}飜${scorePart}`;
  }

  function formatTimestamp(isoText) {
    if (!isoText) return '';
    const d = new Date(String(isoText).replace(/\.\d+Z$/, 'Z'));
    if (Number.isNaN(d.getTime())) return String(isoText);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
  }

  function convertReplayToTenhou(record, paipuId = null) {
    if (!Array.isArray(record) || record.length < 6) {
      throw makeError('INVALID_RECORD', 'ReplayRecordObject 형식이 올바르지 않습니다.');
    }

    const gameInfo = record[3];
    const ruleArr = Array.isArray(gameInfo) && Array.isArray(gameInfo[1]) ? gameInfo[1] : null;
    const playerEntries = Array.isArray(record[2]) && Array.isArray(record[2][0]) ? record[2][0] : [];
    const inferredCount = !ruleArr && playerEntries.length === 3 ? 3 : 4;
    const playerCount = ruleArr ? Number(ruleArr[1] || inferredCount) : inferredCount;
    if (playerCount !== 3 && playerCount !== 4) {
      throw makeError(
        'UNSUPPORTED_PLAYER_COUNT',
        `Tenhou/6 변환은 3인 또는 4인 마작만 지원합니다 (현재 ${playerCount}인 마작).`,
        { count: playerCount }
      );
    }

    const bakazu = ruleArr ? Number(ruleArr[14] || 2) : 2;
    const defaultAka = playerCount === 3 ? [0, 1, 1] : [1, 1, 1];
    const akaArr = ruleArr && Array.isArray(ruleArr[35]) && ruleArr[35].length >= 3 ? ruleArr[35] : defaultAka;
    const kuitan = ruleArr && ruleArr.length > 51 ? Boolean(ruleArr[51]) : true;
    const rawHonbaTotal = ruleArr && ruleArr.length > 6 && typeof ruleArr[6] === 'number' && ruleArr[6] >= 0
      ? ruleArr[6]
      : null;
    const honbaPerLoser = rawHonbaTotal !== null && playerCount > 1
      ? Math.trunc(rawHonbaTotal) / (playerCount - 1)
      : 100;
    const [aka51, aka52, aka53] = akaArr.map(Number);
    const hasAka = aka51 + aka52 + aka53 > 0 ? 1 : 0;
    const countCh = playerCount === 4 ? '四' : '三';
    const rule = {
      disp: `${countCh}${bakazu === 1 ? '東' : '南'}${kuitan ? '喰' : ''}${hasAka ? '赤' : ''}`,
    };
    if (aka51 === aka52 && aka52 === aka53) {
      rule.aka = aka51;
    }
    rule.aka51 = aka51;
    rule.aka52 = aka52;
    rule.aka53 = aka53;

    const bySeat = new Map();
    for (const entry of playerEntries) {
      if (!Array.isArray(entry) || !Array.isArray(entry[1])) continue;
      const st = entry[1];
      const seat = Number(st[0]);
      const detail = Array.isArray(st[2]) ? st[2] : [];
      bySeat.set(seat, {
        seat,
        uid: String(st[1] || ''),
        name: detail[1] != null ? String(detail[1]) : `Player${seat + 1}`,
        isAI: Boolean(st[4]),
      });
    }
    const seatIndices = Array.from({ length: playerCount }, (_, i) => i);
    if (bySeat.size !== playerCount || !seatIndices.every(s => bySeat.has(s))) {
      throw makeError(
        'INVALID_PLAYER_INFO',
        `${playerCount}인 마작 플레이어 정보가 부족합니다 (${bySeat.size}명).`,
        { count: bySeat.size, expected: playerCount }
      );
    }
    const basePlayers = seatIndices.map(s => bySeat.get(s));

    const roomInfo = Array.isArray(record[1]) ? record[1] : [];
    const refId = String(paipuId || roomInfo[0] || 'holomahjong');
    const startedAt = formatTimestamp(roomInfo[2] || roomInfo[1] || '');

    const mlObj = record[5];
    const messages = Array.isArray(mlObj) ? (mlObj[1] || []) : (mlObj && mlObj.messagelogs) || [];

    let qijia = 0;
    for (const entry of messages) {
      if (Array.isArray(entry) && entry[0] === 0 && entry[1] && typeof entry[1] === 'object') {
        qijia = ((Number(entry[1].qijia || 0) % playerCount) + playerCount) % playerCount;
        break;
      }
    }
    const players = seatIndices.map(i => basePlayers[(qijia + i) % playerCount]);
    const tenhouNames = players.map(p => p.name);
    if (playerCount === 3) tenhouNames.push('');

    const roundsRaw = [];
    let current = null;
    for (const entry of messages) {
      if (!Array.isArray(entry) || entry.length !== 2) continue;
      const [tag, body] = entry;
      if (tag === 2) {
        current = [[tag, body]];
        roundsRaw.push(current);
      } else if (tag === 18) {
        current = null;
      } else if (current) {
        current.push([tag, body]);
      }
    }
    if (!roundsRaw.length) throw makeError('NO_ROUNDS', '패보에서 국(Qipai) 데이터를 찾지 못했습니다.');

    let startingTotal = null;
    const roundMeta = [];
    const logs = roundsRaw.map(events => {
      const qipai = events[0][1];
      const zf = Number(qipai.zhuangfeng || 0);
      const js = Number(qipai.jushu || 0);
      const cb = Number(qipai.changbang || 0);
      const lb = qipai.lizhibang;
      let carryRiichi = Array.isArray(lb) && lb.length > 2
        ? Number(lb[2] || 0)
        : (Array.isArray(lb) && lb.length ? Number(lb[lb.length - 1] || 0) : Number(lb || 0));
      const roundNo = zf * 4 + js;
      const toSeat = mf => (mf + js) % playerCount;
      const unrotate = arr => {
        const out = [0, 0, 0, 0];
        for (let mf = 0; mf < playerCount; mf++) out[toSeat(mf)] = Number(arr[mf]);
        return out;
      };

      const startScores = unrotate(qipai.defen);
      let scoreSum = 0;
      for (let s = 0; s < playerCount; s++) scoreSum += startScores[s];
      if (startingTotal === null) {
        startingTotal = scoreSum + carryRiichi * 1000;
      } else if (scoreSum + carryRiichi * 1000 !== startingTotal) {
        const rem = startingTotal - scoreSum;
        if (rem >= 0 && rem % 1000 === 0) carryRiichi = rem / 1000;
      }
      const hands = [[], [], [], []];
      for (let mf = 0; mf < playerCount; mf++) hands[toSeat(mf)] = parseShoupai(qipai.shoupai[mf]);

      let dora = qipai.baopai ? [tileStrToTenhou(qipai.baopai)] : [];
      let uradora = [];
      const draws = [[], [], [], []];
      const discards = [[], [], [], []];
      let outcome = ['不明'];
      const prevalent = WINDS_JA[zf % 4];
      let lastDiscardSeat = null;
      const ponDirs = new Map();
      let hulesMeta = [];
      let pingjuMeta = null;

      for (let idx = 1; idx < events.length; idx++) {
        const [tag, body] = events[idx];
        if (tag === 3 || tag === 4 || tag === 5) {
          draws[toSeat(Number(body.l))].push(tileStrToTenhou(body.p));
        } else if (tag === 6) {
          const seat = toSeat(Number(body.l));
          const ps = String(body.p);
          const isTsumogiri = ps.includes('_');
          const isRiichi = ps.includes('*') || Number(body.lizhiflag || 0) > 0;
          const val = isTsumogiri ? 60 : tileStrToTenhou(ps);
          discards[seat].push(isRiichi ? `r${val}` : val);
          lastDiscardSeat = seat;
        } else if (tag === 19) {
          const seat = toSeat(Number(body.l));
          const kitaRaw = body.m || body.p || 'z4';
          const kitaTile = tileStrToTenhou(kitaRaw);
          discards[seat].push(`f${kitaTile}`);
          lastDiscardSeat = seat;
        } else if (tag === 7) {
          const seat = toSeat(Number(body.l));
          let dirOverride = null;
          if (lastDiscardSeat !== null && lastDiscardSeat !== seat) {
            const rel = (lastDiscardSeat - seat + 4) % 4;
            dirOverride = rel === 3 ? '-' : rel === 2 ? '=' : rel === 1 ? '+' : null;
          }
          const { encoded, isDaiminkan, effectiveDir } = encodeFulouToTenhou(body.m, dirOverride);
          draws[seat].push(encoded);
          if (isDaiminkan) {
            discards[seat].push(0);
          } else if (encoded.includes('p')) {
            const parsed = parseMeldDigits(body.m);
            if (parsed.calledIdx !== null) {
              ponDirs.set(`${seat}:${baseTile(parsed.left[parsed.calledIdx])}`, effectiveDir);
            }
          }
        } else if (tag === 8) {
          const mf = Array.isArray(body) ? Number(body[2]) : Number(body.l);
          const m = Array.isArray(body) ? String(body[3]) : String(body.m);
          const seat = toSeat(mf);
          const parsed = parseMeldDigits(m);
          const dirOverride = parsed.dirChar !== null && parsed.left.length
            ? ponDirs.get(`${seat}:${baseTile(parsed.left[0])}`) || null
            : null;
          discards[seat].push(encodeGangToTenhou(m, dirOverride));
        } else if (tag === 10 && body && body.baopai) {
          dora.push(tileStrToTenhou(body.baopai));
        } else if (tag === 9) {
          const hules = body.hules || [];
          const res = ['和了'];
          hulesMeta = [];
          for (const h of hules) {
            if (!h || typeof h !== 'object') continue;
            if (Array.isArray(h.baopai) && h.baopai.length > dora.length) {
              dora = h.baopai.map(tileStrToTenhou);
            }
            if (Array.isArray(h.fubaopai) && h.fubaopai.length && !uradora.length) {
              uradora = h.fubaopai.map(tileStrToTenhou);
            }
            const winnerMf = Number(h.l);
            const winnerSeat = toSeat(winnerMf);
            const isTsumo = h.fangzhongjia === null || h.fangzhongjia === undefined;
            const payerSeat = isTsumo ? winnerSeat : toSeat(Number(h.fangzhongjia));
            let liableSeat = winnerSeat;
            let yakumanYakuCount = 0;
            for (const y of h.hupai || []) {
              if (!y || typeof y !== 'object') continue;
              if (y.baojia !== null && y.baojia !== undefined && liableSeat === winnerSeat) {
                liableSeat = toSeat(Number(y.baojia));
              }
              if (String(y.fanshu ?? '').trim().startsWith('*')) {
                yakumanYakuCount += 1;
              }
            }
            const fenpeiMf = (h.fenpei || Array(playerCount).fill(0)).map(Number);
            const deltas = unrotate(fenpeiMf);
            const scoreDesc = formatScoreDesc(h, isTsumo, winnerMf === 0, cb, fenpeiMf, honbaPerLoser);
            const seatWind = WINDS_JA[winnerMf % 4];
            const yakuList = (h.hupai || [])
              .filter(y => y && typeof y === 'object')
              .flatMap(y => formatYaku(y, prevalent, seatWind));
            res.push(deltas, [winnerSeat, payerSeat, liableSeat, scoreDesc, ...yakuList]);
            hulesMeta.push({
              winnerSeat,
              payerSeat,
              liableSeat,
              isTsumo,
              isDealer: winnerMf === 0,
              fu: Number(h.fu || 0),
              han: Number(h.fanshu || 0),
              manguantype: Number(h.manguantype || 0),
              damanguan: Number(h.damanguan || 0),
              yakumanYakuCount,
              defen: Number(h.defen || 0),
            });
          }
          outcome = res;
        } else if (tag === 17) {
          const ptype = Number(body.pingjutype || 1);
          const deltas = unrotate(body.fenpei || Array(playerCount).fill(0));
          const endHands = (body.shoupai || Array(playerCount).fill('')).slice(0, playerCount);
          const tenpais = Array(playerCount).fill(false);
          for (let mf = 0; mf < Math.min(playerCount, endHands.length); mf++) {
            tenpais[toSeat(mf)] = Boolean(endHands[mf]);
          }
          const isNagashi = !PINGJU_LABEL[ptype] && deltas.some(v => Math.abs(v) >= 4000);
          pingjuMeta = { pingjutype: ptype, tenpais, isNagashi };
          if (PINGJU_LABEL[ptype]) {
            outcome = [PINGJU_LABEL[ptype]];
          } else if (isNagashi) {
            outcome = ['流し満貫', deltas];
          } else if (endHands.every(Boolean)) {
            outcome = ['全員聴牌'];
          } else if (endHands.every(s => !s)) {
            outcome = ['全員不聴'];
          } else {
            outcome = ['流局', deltas];
          }
        }
      }

      roundMeta.push({ hules: hulesMeta, pingju: pingjuMeta });

      return [
        [roundNo, cb, carryRiichi],
        startScores,
        dora,
        uradora,
        hands[0], draws[0], discards[0],
        hands[1], draws[1], discards[1],
        hands[2], draws[2], discards[2],
        hands[3], draws[3], discards[3],
        outcome,
      ];
    });

    const finalResult = Array.isArray(record[4]) ? record[4] : null;
    const finalScores = finalResult && Array.isArray(finalResult[0]) && finalResult[0].length >= playerCount
      ? seatIndices.map(i => Number(finalResult[0][(qijia + i) % playerCount]))
      : null;
    const finalRanks = finalResult && Array.isArray(finalResult[2]) && finalResult[2].length >= playerCount
      ? seatIndices.map(i => Number(finalResult[2][(qijia + i) % playerCount]))
      : null;

    const countLabel = playerCount === 4 ? '四人' : '三人';
    const tenhou = {
      ver: 2.3,
      ref: refId,
      ratingc: playerCount === 3 ? 'PF3' : 'PF4',
      title: [`ホロじゃん ${countLabel}${rule.disp.slice(1)}`, startedAt],
      name: tenhouNames,
      rule,
      log: logs,
    };

    return { tenhou, roundMeta, players, finalScores, finalRanks, qijia, playerCount };
  }

  function normalizeName(s) {
    return String(s).replace(/[!#<>"%&$*]/g, ch => String.fromCharCode(ch.charCodeAt(0) + 0xFEE0));
  }

  function rewriteRoundForNaga(roundEntry, playerCount = 4) {
    const r = JSON.parse(JSON.stringify(roundEntry));
    const outcome = r[16];
    if (!Array.isArray(outcome) || outcome[0] !== '和了') return r;

    const prevalent = WINDS_JA[Math.floor(Number(r[0][0]) / 4) % 4];
    const dealer = Number(r[0][0]) % 4;

    for (let i = 1; i + 1 < outcome.length; i += 2) {
      const changes = outcome[i];
      const details = outcome[i + 1];
      if (!Array.isArray(changes) || !Array.isArray(details)) continue;
      const winner = Number.isInteger(details[0]) && details[0] >= 0 && details[0] < playerCount ? details[0] : 0;
      const seat = WINDS_JA[(winner - dealer + playerCount) % playerCount];
      const nextDetails = details.slice(0, 4);
      for (let j = 4; j < details.length; j++) {
        const entry = details[j];
        if (typeof entry !== 'string') {
          nextDetails.push(entry);
          continue;
        }
        const trimmed = entry.trim();
        const dw = trimmed.match(NAGA_DOUBLE_WIND_RE);
        if (dw) {
          nextDetails.push(`場風 ${dw[1]}(1飜)`, `自風 ${dw[1]}(1飜)`);
          continue;
        }
        if (trimmed === '連風牌(2飜)' || trimmed === '連風牌') {
          nextDetails.push(`場風 ${prevalent}(1飜)`, `自風 ${seat}(1飜)`);
          continue;
        }
        nextDetails.push(
          entry
            .replace('役牌:場風牌(1飜)', `場風 ${prevalent}(1飜)`)
            .replace('役牌:自風牌(1飜)', `自風 ${seat}(1飜)`)
            .replace('ダブル立直(2飜)', '両立直(2飜)')
            .replace('数え役満', '役満')
        );
      }
      outcome[i + 1] = nextDetails;
    }
    return r;
  }

  function buildNagaUrl(tenhou, roundEntry, anonymous = false) {
    const playerCount = detectPlayerCount(tenhou);
    const anonDefaults = playerCount === 3 ? ANON_NAMES_3P : ANON_NAMES;
    let names;
    if (anonymous || !Array.isArray(tenhou.name) || tenhou.name.length !== 4) {
      names = [...anonDefaults];
    } else {
      names = tenhou.name.map(normalizeName);
      if (playerCount === 3) names[3] = '';
    }
    const defaultRule = playerCount === 3
      ? { disp: '三南喰赤', aka51: 0, aka52: 1, aka53: 1 }
      : { disp: '四南喰赤', aka: 1, aka51: 1, aka52: 1, aka53: 1 };
    const single = {
      title: tenhou.title || [playerCount === 3 ? '三人南喰赤' : '四人南喰赤', ''],
      name: names,
      rule: tenhou.rule || defaultRule,
      log: [rewriteRoundForNaga(roundEntry, playerCount)],
    };
    if (playerCount === 3) single.ratingc = 'PF3';
    return TENHOU_EDITOR + encodeURIComponent(JSON.stringify(single));
  }

  function buildNagaRounds(tenhou, lang = 'ko') {
    const names = tenhou.name || ANON_NAMES;
    return (tenhou.log || []).map((r, index) => {
      const roundNo = Number(r[0][0]);
      const honba = Number(r[0][1] || 0);
      const riichiSticks = Number(r[0][2] || 0);
      const windIdx = Math.floor(roundNo / 4) % 4;
      const kyoku = (roundNo % 4) + 1;
      const labelKo = `${WINDS_KO[windIdx]}${kyoku}국`;
      const labelJa = `${WINDS_JA[windIdx]}${kyoku}局`;
      const labelZhTw = `${WINDS_JA[windIdx]}${kyoku}局`;
      const labelEn = `${WINDS_EN[windIdx]} ${kyoku}`;
      const label = lang === 'ko'
        ? labelKo
        : lang === 'en'
          ? labelEn
          : lang === 'zh-TW'
            ? labelZhTw
            : labelJa;
      const outcome = r[16] || ['不明'];
      const kind = String(outcome[0] || '不明');
      const deltas = [0, 0, 0, 0];
      let summary = (OUTCOME_I18N[kind] && OUTCOME_I18N[kind][lang]) || kind;

      if (kind === '和了') {
        const parts = [];
        for (let i = 1; i + 1 < outcome.length; i += 2) {
          const ch = outcome[i];
          const dt = outcome[i + 1];
          if (Array.isArray(ch) && ch.length === 4) {
            for (let p = 0; p < 4; p++) deltas[p] += Number(ch[p]);
          }
          if (Array.isArray(dt) && dt.length >= 4) {
            const w = Number(dt[0]);
            const payer = Number(dt[1]);
            const wName = names[w] || `P${w + 1}`;
            const way = w === payer
              ? (lang === 'ja' ? 'ツモ' : lang === 'zh-TW' ? '自摸' : lang === 'en' ? 'Tsumo' : '쯔모')
              : (lang === 'ja' ? 'ロン' : lang === 'zh-TW' ? '榮和' : lang === 'en' ? 'Ron' : '론');
            const scoreLabel = formatScoreDescForLang(dt[3], lang);
            parts.push(`${wName} ${way} ${scoreLabel}`);
          }
        }
        summary = parts.join(' / ');
      } else if (Array.isArray(outcome[1]) && outcome[1].length === 4) {
        for (let p = 0; p < 4; p++) deltas[p] = Number(outcome[1][p]);
      }

      return {
        index,
        roundNo,
        honba,
        riichiSticks,
        label,
        labelKo,
        labelJa,
        labelZhTw,
        labelEn,
        outcome: kind,
        scoreSummary: summary,
        deltas,
        url: buildNagaUrl(tenhou, r, false),
        anonymousUrl: buildNagaUrl(tenhou, r, true),
      };
    });
  }

  function tenhouTileToMjai(tile) {
    const t = Number(tile);
    if (t in RED_MJAI) return RED_MJAI[t];
    if (t in HONOR_MJAI) return HONOR_MJAI[t];
    if (t >= 11 && t <= 19) return `${t - 10}m`;
    if (t >= 21 && t <= 29) return `${t - 20}p`;
    if (t >= 31 && t <= 39) return `${t - 30}s`;
    throw new Error(`Unsupported Tenhou tile code for MJAI: ${tile}`);
  }

  function extractTwoDigitTiles(text) {
    const matches = String(text).match(/\d{2}/g);
    return matches ? matches.map(Number) : [];
  }

  function parseTenhouDrawCall(raw, actor) {
    if (typeof raw !== 'string') return null;

    if (raw.includes('c')) {
      const idx = raw.indexOf('c');
      const called = Number(raw.slice(idx + 1, idx + 3));
      const rest = extractTwoDigitTiles(raw.slice(0, idx) + raw.slice(idx + 3));
      return {
        type: 'chi',
        actor,
        target: (actor + 3) % 4,
        pai: tenhouTileToMjai(called),
        consumed: rest.map(tenhouTileToMjai),
      };
    }

    if (raw.includes('p')) {
      const idx = raw.indexOf('p');
      const called = Number(raw.slice(idx + 1, idx + 3));
      const rest = extractTwoDigitTiles(raw.slice(0, idx) + raw.slice(idx + 3));
      const target = idx === 0 ? (actor + 3) % 4 : idx === 2 ? (actor + 2) % 4 : (actor + 1) % 4;
      return {
        type: 'pon',
        actor,
        target,
        pai: tenhouTileToMjai(called),
        consumed: rest.map(tenhouTileToMjai),
      };
    }

    if (raw.includes('m')) {
      const idx = raw.indexOf('m');
      const called = Number(raw.slice(idx + 1, idx + 3));
      const rest = extractTwoDigitTiles(raw.slice(0, idx) + raw.slice(idx + 3));
      const target = idx === 0 ? (actor + 3) % 4 : idx === 2 ? (actor + 2) % 4 : (actor + 1) % 4;
      return {
        type: 'daiminkan',
        actor,
        target,
        pai: tenhouTileToMjai(called),
        consumed: rest.map(tenhouTileToMjai),
      };
    }

    return null;
  }

  function parseTenhouSelfKan(raw, actor) {
    if (typeof raw !== 'string') return null;

    if (raw.includes('a')) {
      const tiles = extractTwoDigitTiles(raw.replace('a', ''));
      return {
        type: 'ankan',
        actor,
        consumed: tiles.map(tenhouTileToMjai),
      };
    }

    if (raw.includes('k')) {
      const idx = raw.indexOf('k');
      const added = Number(raw.slice(idx + 1, idx + 3));
      const rest = extractTwoDigitTiles(raw.slice(0, idx) + raw.slice(idx + 3));
      return {
        type: 'kakan',
        actor,
        pai: tenhouTileToMjai(added),
        consumed: rest.map(tenhouTileToMjai),
      };
    }

    return null;
  }

  const SOUTH_RULE_RE = /南喰赤|半荘|南戦|\bSouth\b/i;
  const EAST_RULE_RE = /東喰赤|東風|東戦|\bEast\b/i;

  function toSouthRuleText(str) {
    if (typeof str !== 'string') return str;
    return str
      .replace(/東喰赤/g, '南喰赤')
      .replace(/東風/g, '半荘')
      .replace(/東戦/g, '南戦')
      .replace(/東$/g, '南')
      .replace(/\bEast\b/g, 'South');
  }

  function isFourPlayerEastGame(tenhou) {
    if (!tenhou || typeof tenhou !== 'object') return false;
    if (detectPlayerCount(tenhou) !== 4) return false;
    const disp = tenhou.rule && typeof tenhou.rule === 'object' ? String(tenhou.rule.disp || '') : '';
    const title0 = Array.isArray(tenhou.title)
      ? String(Array.isArray(tenhou.title[0]) ? tenhou.title[0][0] || '' : tenhou.title[0] || '')
      : '';
    const combined = `${disp} ${title0}`;
    if (SOUTH_RULE_RE.test(combined)) return false;
    return disp.includes('東') || EAST_RULE_RE.test(combined);
  }

  function hasRoundWindYaku(hand) {
    if (!Array.isArray(hand)) return false;
    const outcome = hand[16];
    if (!Array.isArray(outcome) || outcome[0] !== '和了') return false;
    for (let i = 1; i + 1 < outcome.length; i += 2) {
      const details = outcome[i + 1];
      if (!Array.isArray(details)) continue;
      for (let j = 4; j < details.length; j++) {
        const yaku = details[j];
        if (typeof yaku === 'string' && (yaku.includes('場風') || /prevalent\s*wind|round\s*wind/i.test(yaku))) {
          return true;
        }
      }
    }
    return false;
  }

  function convertEastToSouthForMortal(doc) {
    const cloned = JSON.parse(JSON.stringify(doc));
    const logs = Array.isArray(cloned.log) ? cloned.log : [];
    const totalRounds = logs.length;
    if (!isFourPlayerEastGame(cloned) || totalRounds === 0) {
      return {
        doc: cloned,
        stats: {
          applied: false,
          totalRounds,
          shiftedCount: 0,
          roundWindRollbackCount: 0,
          collisionRollbackCount: 0,
        },
      };
    }

    if (cloned.rule && typeof cloned.rule === 'object' && typeof cloned.rule.disp === 'string') {
      cloned.rule.disp = toSouthRuleText(cloned.rule.disp);
    }
    if (Array.isArray(cloned.title) && cloned.title.length > 0) {
      if (Array.isArray(cloned.title[0]) && typeof cloned.title[0][0] === 'string') {
        cloned.title[0][0] = toSouthRuleText(cloned.title[0][0]);
      } else if (typeof cloned.title[0] === 'string') {
        cloned.title[0] = toSouthRuleText(cloned.title[0]);
      }
    }

    // Pass 1: Shift East-game hands by +4 (East->South, South-entry->West),
    // keeping hands won with round-wind yaku (場風) in their original round to avoid yaku mismatch.
    const items = logs.map(hand => {
      if (!Array.isArray(hand) || !Array.isArray(hand[0]) || typeof hand[0][0] !== 'number') {
        return { hand, origRound: 0, honba: 0, shifted: false, reason: 'invalid' };
      }
      const origRound = Number(hand[0][0]);
      const honba = Number(hand[0][1] || 0);
      if (!hasRoundWindYaku(hand)) {
        hand[0][0] = origRound + 4;
        return { hand, origRound, honba, shifted: true, reason: '' };
      }
      return { hand, origRound, honba, shifted: false, reason: 'round_wind' };
    });

    // Pass 2: Resolve any (round, honba) collision between shifted and unshifted hands.
    let changed = true;
    let guard = 0;
    while (changed && guard < 16) {
      changed = false;
      guard += 1;
      const fixedKeys = new Set(
        items.filter(it => !it.shifted && it.reason !== 'invalid').map(it => `${it.hand[0][0]}:${it.honba}`)
      );
      for (const it of items) {
        if (it.shifted && fixedKeys.has(`${it.hand[0][0]}:${it.honba}`)) {
          it.hand[0][0] = it.origRound;
          it.shifted = false;
          it.reason = 'collision';
          changed = true;
        }
      }
    }

    const shiftedCount = items.filter(it => it.shifted).length;
    const roundWindRollbackCount = items.filter(it => it.reason === 'round_wind').length;
    const collisionRollbackCount = items.filter(it => it.reason === 'collision').length;

    return {
      doc: cloned,
      stats: {
        applied: true,
        totalRounds,
        shiftedCount,
        roundWindRollbackCount,
        collisionRollbackCount,
      },
    };
  }

  function buildMortalTenhouDoc(tenhou, selectedIndices = null, anonymous = false, options = null) {
    const playerCount = detectPlayerCount(tenhou);
    const anonDefaults = playerCount === 3 ? ANON_NAMES_3P : ANON_NAMES;
    let names;
    if (anonymous || !Array.isArray(tenhou.name) || tenhou.name.length !== 4) {
      names = [...anonDefaults];
    } else {
      names = tenhou.name.map(normalizeName);
      if (playerCount === 3) names[3] = '';
    }
    const srcRule = tenhou.rule && typeof tenhou.rule === 'object' ? tenhou.rule : {};
    const disp = String(srcRule.disp || (playerCount === 3 ? '三南喰赤' : '四南喰赤'));
    const akaDefault = srcRule.aka !== undefined ? Number(srcRule.aka) : 1;
    const aka51 = srcRule.aka51 !== undefined ? Number(srcRule.aka51) : (playerCount === 3 ? 0 : akaDefault);
    const aka52 = srcRule.aka52 !== undefined ? Number(srcRule.aka52) : akaDefault;
    const aka53 = srcRule.aka53 !== undefined ? Number(srcRule.aka53) : akaDefault;

    const rule = { disp };
    if (aka51 === aka52 && aka52 === aka53) {
      rule.aka = aka51;
    }
    rule.aka51 = aka51;
    rule.aka52 = aka52;
    rule.aka53 = aka53;

    const title = Array.isArray(tenhou.title) && tenhou.title.length >= 2
      ? [String(tenhou.title[0]), String(tenhou.title[1])]
      : [playerCount === 3 ? 'ホロじゃん 三人南喰赤' : 'ホロじゃん 四人南喰赤', ''];

    const logs = (tenhou.log || [])
      .filter((_, idx) => !selectedIndices || selectedIndices.has(idx))
      .map(entry => JSON.parse(JSON.stringify(entry)));

    const doc = {
      title,
      name: names,
      rule,
      log: logs,
    };
    if (playerCount === 3) doc.ratingc = 'PF3';
    if (options && options.eastToSouth) {
      return convertEastToSouthForMortal(doc).doc;
    }
    return doc;
  }

  function formatMortalTenhouJson(tenhou, selectedIndices = null, anonymous = false, pretty = false, options = null) {
    const doc = buildMortalTenhouDoc(tenhou, selectedIndices, anonymous, options);
    return JSON.stringify(doc, null, pretty ? 2 : 0);
  }

  function buildMortalTenhouUrl(tenhou, targetSeat = 0, selectedIndices = null, anonymous = false, ts = 0) {
    const playerCount = detectPlayerCount(tenhou);
    const seat = ((Number(targetSeat) || 0) % playerCount + playerCount) % playerCount;
    const compact = formatMortalTenhouJson(tenhou, selectedIndices, anonymous, false);
    return `https://tenhou.net/6/?tw=${seat}#json=${encodeURIComponent(compact)}&tw=${seat}&ts=${Number(ts) || 0}`;
  }

  function convertTenhouToMjai(tenhou, selectedIndices = null, options = null) {
    let source = tenhou;
    let activeSelected = selectedIndices;
    if (options && options.eastToSouth && isFourPlayerEastGame(tenhou)) {
      source = buildMortalTenhouDoc(tenhou, selectedIndices, false, { eastToSouth: true });
      activeSelected = null;
    }
    const playerCount = detectPlayerCount(source);
    const events = [{ type: 'start_game' }];
    const logs = source.log || [];

    for (let idx = 0; idx < logs.length; idx++) {
      if (activeSelected && !activeSelected.has(idx)) continue;
      const r = logs[idx];
      const roundNo = Number(r[0][0]);
      const honba = Number(r[0][1] || 0);
      const kyotaku = Number(r[0][2] || 0);
      const scores = (r[1] || (playerCount === 3 ? [35000, 35000, 35000, 0] : [25000, 25000, 25000, 25000])).map(Number);
      const doraList = (r[2] || []).map(Number);
      const uradoraList = (r[3] || []).map(Number);

      const hands = Array.from({ length: playerCount }, (_, p) => (r[4 + p * 3] || []).map(tenhouTileToMjai));
      if (playerCount === 3) hands.push(Array(13).fill('?'));
      const draws = [0, 1, 2, 3].map(p => r[5 + p * 3] || []);
      const discards = [0, 1, 2, 3].map(p => r[6 + p * 3] || []);
      const outcome = Array.isArray(r[16]) ? r[16] : ['不明'];

      const bakaze = WINDS_MJAI[Math.floor(roundNo / 4) % 4];
      const kyoku = (roundNo % 4) + 1;
      const oya = roundNo % 4;
      const firstDora = doraList.length ? tenhouTileToMjai(doraList[0]) : '1m';

      events.push({
        type: 'start_kyoku',
        bakaze,
        dora_marker: firstDora,
        kyoku,
        honba,
        kyotaku,
        oya,
        scores,
        tehais: hands,
      });

      const drawIdx = [0, 0, 0, 0];
      const discIdx = [0, 0, 0, 0];
      let doraIdx = 1;
      let pendingDora = 0;
      let pendingReach = null;
      let actor = oya;
      let lastDraw = null;

      for (let step = 0; step < 512; step++) {
        if (drawIdx[actor] >= draws[actor].length) break;

        const drawItem = draws[actor][drawIdx[actor]++];
        if (typeof drawItem === 'number') {
          lastDraw = tenhouTileToMjai(drawItem);
          events.push({ type: 'tsumo', actor, pai: lastDraw });
        } else {
          const callEvt = parseTenhouDrawCall(String(drawItem), actor);
          if (!callEvt) break;
          events.push(callEvt);
          if (callEvt.type === 'daiminkan') {
            if (discIdx[actor] < discards[actor].length && discards[actor][discIdx[actor]] === 0) {
              discIdx[actor] += 1;
            }
            pendingDora += 1;
            continue;
          }
        }

        if (discIdx[actor] >= discards[actor].length) break;

        const discItem = discards[actor][discIdx[actor]++];
        if (typeof discItem === 'string' && discItem.startsWith('f')) {
          events.push({ type: 'nukidora', actor, pai: tenhouTileToMjai(Number(discItem.slice(1))) });
          while (pendingDora > 0 && doraIdx < doraList.length) {
            events.push({ type: 'dora', dora_marker: tenhouTileToMjai(doraList[doraIdx++]) });
            pendingDora -= 1;
          }
          continue;
        }
        if (typeof discItem === 'string' && (discItem.includes('a') || discItem.includes('k'))) {
          const kanEvt = parseTenhouSelfKan(discItem, actor);
          if (!kanEvt) break;
          events.push(kanEvt);
          if (kanEvt.type === 'ankan') {
            while (pendingDora > 0 && doraIdx < doraList.length) {
              events.push({ type: 'dora', dora_marker: tenhouTileToMjai(doraList[doraIdx++]) });
              pendingDora -= 1;
            }
            if (doraIdx < doraList.length) {
              events.push({ type: 'dora', dora_marker: tenhouTileToMjai(doraList[doraIdx++]) });
            }
          } else {
            while (pendingDora > 0 && doraIdx < doraList.length) {
              events.push({ type: 'dora', dora_marker: tenhouTileToMjai(doraList[doraIdx++]) });
              pendingDora -= 1;
            }
            pendingDora = 1;
          }
          continue;
        }

        const isRiichi = typeof discItem === 'string' && discItem.startsWith('r');
        const rawNum = isRiichi ? Number(discItem.slice(1)) : Number(discItem);
        const tsumogiri = rawNum === 60;
        const pai = tsumogiri && lastDraw !== null ? lastDraw : tenhouTileToMjai(rawNum);

        if (isRiichi) {
          events.push({ type: 'reach', actor });
          pendingReach = actor;
        }

        events.push({ type: 'dahai', actor, pai, tsumogiri });

        while (pendingDora > 0 && doraIdx < doraList.length) {
          events.push({ type: 'dora', dora_marker: tenhouTileToMjai(doraList[doraIdx++]) });
          pendingDora -= 1;
        }

        let caller = null;
        let chiCaller = null;
        for (let offset = 1; offset < playerCount; offset++) {
          const other = (actor + offset) % playerCount;
          if (drawIdx[other] >= draws[other].length) continue;
          const nxt = draws[other][drawIdx[other]];
          if (typeof nxt !== 'string') continue;
          const parsedCall = parseTenhouDrawCall(nxt, other);
          if (parsedCall && parsedCall.target === actor && parsedCall.pai === pai) {
            if (parsedCall.type === 'pon' || parsedCall.type === 'daiminkan') {
              caller = other;
              break;
            }
            if (parsedCall.type === 'chi' && chiCaller === null) {
              chiCaller = other;
            }
          }
        }
        if (caller === null) caller = chiCaller;

        if (caller !== null) {
          if (pendingReach !== null) {
            events.push({ type: 'reach_accepted', actor: pendingReach });
            pendingReach = null;
          }
          actor = caller;
          continue;
        }

        const nextActor = (actor + 1) % playerCount;
        if (drawIdx[nextActor] < draws[nextActor].length) {
          if (pendingReach !== null) {
            events.push({ type: 'reach_accepted', actor: pendingReach });
            pendingReach = null;
          }
          actor = nextActor;
        } else {
          if (pendingReach !== null) {
            let ronnedOnRiichi = false;
            if (outcome[0] === '和了') {
              for (let i = 1; i + 1 < outcome.length; i += 2) {
                const detail = outcome[i + 1];
                if (
                  Array.isArray(detail) &&
                  detail.length >= 2 &&
                  Number(detail[1]) === pendingReach &&
                  Number(detail[0]) !== pendingReach
                ) {
                  ronnedOnRiichi = true;
                  break;
                }
              }
            }
            if (!ronnedOnRiichi) {
              events.push({ type: 'reach_accepted', actor: pendingReach });
            }
            pendingReach = null;
          }
          break;
        }
      }

      if (outcome[0] === '和了') {
        const uraMjai = uradoraList.slice(0, doraIdx).map(tenhouTileToMjai);
        for (let i = 1; i + 1 < outcome.length; i += 2) {
          const deltas = Array.isArray(outcome[i]) ? outcome[i].map(Number) : [0, 0, 0, 0];
          const detail = Array.isArray(outcome[i + 1]) ? outcome[i + 1] : [];
          if (detail.length >= 2) {
            const horaEvt = {
              type: 'hora',
              actor: Number(detail[0]),
              target: Number(detail[1]),
              deltas,
            };
            if (uraMjai.length) horaEvt.ura_markers = uraMjai;
            events.push(horaEvt);
          }
        }
      } else {
        const deltas = Array.isArray(outcome[1]) && outcome[1].length === 4
          ? outcome[1].map(Number)
          : [0, 0, 0, 0];
        events.push({ type: 'ryukyoku', deltas });
      }

      events.push({ type: 'end_kyoku' });
    }

    events.push({ type: 'end_game' });
    return events;
  }

  function formatMjaiJsonl(tenhou, selectedIndices = null, options = null) {
    return convertTenhouToMjai(tenhou, selectedIndices, options).map(evt => JSON.stringify(evt)).join('\n');
  }

  const ABORTIVE_REASON_MJAI = {
    '九種九牌': 'kyushukyuhai',
    '四風連打': 'sufonrenta',
    '四家立直': 'suchareach',
    '四槓散了': 'sukaikan',
    '三家和了': 'sanchaho',
  };
  const DOUBLE_YAKUMAN_NAMES = [
    '国士無双十三面待ち',
    '国士無双十三面',
    '大四喜',
    '四暗刻単騎',
    '純正九蓮宝燈',
  ];
  const MJAI_BASE_RED = { '5mr': '5m', '5pr': '5p', '5sr': '5s' };
  const MJAI_HONORS = ['E', 'S', 'W', 'N', 'P', 'F', 'C'];

  function baseMjaiTile(tile) {
    return MJAI_BASE_RED[tile] || tile;
  }

  function pickUnseenMjaiTile(usedCounts, playerCount) {
    const pool = playerCount === 3
      ? [
          '1m', '9m',
          '1p', '2p', '3p', '4p', '5p', '6p', '7p', '8p', '9p',
          '1s', '2s', '3s', '4s', '5s', '6s', '7s', '8s', '9s',
          ...MJAI_HONORS,
        ]
      : [
          '1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m',
          '1p', '2p', '3p', '4p', '5p', '6p', '7p', '8p', '9p',
          '1s', '2s', '3s', '4s', '5s', '6s', '7s', '8s', '9s',
          ...MJAI_HONORS,
        ];
    const nonFives = pool.filter(t => t !== '5m' && t !== '5p' && t !== '5s' && (usedCounts[t] || 0) < 4);
    if (nonFives.length) {
      nonFives.sort((a, b) => (usedCounts[a] || 0) - (usedCounts[b] || 0));
      const picked = nonFives[0];
      usedCounts[picked] = (usedCounts[picked] || 0) + 1;
      return picked;
    }
    const fives = ['5m', '5p', '5s'].filter(t => pool.includes(t) && (usedCounts[t] || 0) < 3);
    if (fives.length) {
      fives.sort((a, b) => (usedCounts[a] || 0) - (usedCounts[b] || 0));
      const picked = fives[0];
      usedCounts[picked] = (usedCounts[picked] || 0) + 1;
      return picked;
    }
    return null;
  }

  function isKiriageManganWin(detail, huleMeta, isTsumo) {
    if (huleMeta) {
      const fu = Number(huleMeta.fu || 0);
      const han = Number(huleMeta.han || 0);
      const mt = Number(huleMeta.manguantype || 0);
      return mt === 1 && ((han === 4 && fu === 30) || (han === 3 && fu === 60));
    }
    if (!Array.isArray(detail) || detail.length < 4 || typeof detail[3] !== 'string' || !detail[3].startsWith('満貫')) {
      return false;
    }
    const yakuEntries = detail.slice(4).filter(y => typeof y === 'string');
    let totalHan = 0;
    for (const y of yakuEntries) {
      const m = y.match(/\((\d+)飜\)/);
      if (m) totalHan += Number(m[1]);
    }
    if (totalHan === 4) {
      const hasPinfu = yakuEntries.some(y => y.startsWith('平和('));
      if (hasPinfu && !isTsumo) return true;
    }
    return false;
  }

  function kiriageDeltaAdjustment(winner, payer, oya, playerCount) {
    const adj = Array(playerCount).fill(0);
    const isTsumo = winner === payer;
    const isDealer = winner === oya;
    if (!isTsumo) {
      const diff = isDealer ? 400 : 300;
      adj[winner] -= diff;
      adj[payer] += diff;
    } else if (isDealer) {
      for (let s = 0; s < playerCount; s++) {
        if (s !== winner) {
          adj[s] += 100;
          adj[winner] -= 100;
        }
      }
    } else {
      adj[oya] += 100;
      adj[winner] -= 100;
    }
    return adj;
  }

  function doubleYakumanDiff(detail, huleMeta) {
    if (huleMeta) {
      const holoMult = Number(huleMeta.damanguan || 0);
      const tenhouMult = Number(huleMeta.yakumanYakuCount || 0);
      return holoMult > tenhouMult && tenhouMult >= 1 ? holoMult - tenhouMult : 0;
    }
    if (!Array.isArray(detail) || detail.length < 4 || typeof detail[3] !== 'string' || !detail[3].startsWith('役満')) {
      return 0;
    }
    const yakuEntries = detail.slice(4).filter(y => typeof y === 'string');
    let extra = 0;
    for (const y of yakuEntries) {
      if (DOUBLE_YAKUMAN_NAMES.some(name => y.startsWith(name))) extra += 1;
    }
    if (!extra) return 0;
    const scoreDesc = detail[3];
    const isDoublePaid = ['64000', '96000', '32000', '16000-32000', '32000点∀'].some(tok => scoreDesc.includes(tok));
    return isDoublePaid ? extra : 0;
  }

  function yakumanDeltaAdjustment(diffMult, winner, payer, liable, oya, playerCount) {
    const adj = Array(playerCount).fill(0);
    const isTsumo = winner === payer;
    const isDealer = winner === oya;
    const hasPao = liable !== winner && liable >= 0 && liable < playerCount;
    if (!isTsumo) {
      const pts = (isDealer ? 48000 : 32000) * diffMult;
      adj[winner] -= pts;
      if (hasPao && liable !== payer) {
        const half = Math.trunc(pts / 2);
        adj[payer] += half;
        adj[liable] += pts - half;
      } else {
        adj[payer] += pts;
      }
    } else if (isDealer) {
      const each = 16000 * diffMult;
      const total = each * (playerCount - 1);
      adj[winner] -= total;
      if (hasPao) {
        adj[liable] += total;
      } else {
        for (let s = 0; s < playerCount; s++) {
          if (s !== winner) adj[s] += each;
        }
      }
    } else {
      const dealerPay = 16000 * diffMult;
      const childPay = 8000 * diffMult;
      const total = dealerPay + childPay * (playerCount - 2);
      adj[winner] -= total;
      if (hasPao) {
        adj[liable] += total;
      } else {
        for (let s = 0; s < playerCount; s++) {
          if (s !== winner) adj[s] += s === oya ? dealerPay : childPay;
        }
      }
    }
    return adj;
  }

  function tenhouProgressionNext(epsRound, honba, kyotaku, scores, roundNetDeltas, riichiCount, dealerOutcome, winLike, playerCount) {
    const returnPoints = playerCount === 3 ? 40000 : 30000;
    const lastRound = 2 * playerCount - 1;
    const finalRound = 3 * playerCount - 1;
    const oya = epsRound % playerCount;

    const judged = scores.map((sc, s) => sc + roundNetDeltas[s]);
    const nextKyotaku = winLike ? 0 : kyotaku + riichiCount;

    let gameOver = false;
    if (judged.some(sc => sc < 0)) {
      gameOver = true;
    } else if (epsRound < lastRound) {
      gameOver = false;
    } else {
      let topSeat = 0;
      for (let s = 1; s < playerCount; s++) {
        if (judged[s] > judged[topSeat]) topSeat = s;
      }
      const reached = judged[topSeat] >= returnPoints;
      if (dealerOutcome === 'PASSES') {
        gameOver = reached || epsRound === finalRound;
      } else if (dealerOutcome === 'CONTINUES') {
        gameOver = reached && topSeat === oya;
      } else {
        gameOver = false;
      }
    }

    let nextRound = epsRound;
    let nextHonba = honba;
    if (!gameOver) {
      if (dealerOutcome === 'PASSES') {
        nextRound = epsRound + 1;
        nextHonba = winLike ? 0 : honba + 1;
      } else {
        nextRound = epsRound;
        nextHonba = honba + 1;
      }
    }
    return {
      epsRound: nextRound,
      honba: nextHonba,
      kyotaku: nextKyotaku,
      scores: judged,
      gameOver,
    };
  }

  function buildSyntheticBridgeRound(epsRound, honba, kyotaku, scores, targetScores, playerCount) {
    const bakaze = WINDS_MJAI[Math.min(3, Math.floor(Math.max(0, epsRound) / playerCount))];
    const kyoku = (Math.max(0, epsRound) % playerCount) + 1;
    const oya = Math.max(0, epsRound) % playerCount;
    const pay = 1000 + Math.max(0, honba) * (100 * (playerCount - 1));

    const seats = Array.from({ length: playerCount }, (_, i) => i);
    let eligibleLosers = seats.filter(s => scores[s] >= pay);
    if (!eligibleLosers.length) {
      eligibleLosers = [seats.reduce((best, s) => (scores[s] > scores[best] ? s : best), 0)];
    }
    let loser = eligibleLosers.reduce((best, s) => {
      const ds = targetScores[s] - scores[s];
      const db = targetScores[best] - scores[best];
      if (ds !== db) return ds < db ? s : best;
      return scores[s] > scores[best] ? s : best;
    }, eligibleLosers[0]);

    let eligibleWinners = seats.filter(s => s !== oya && s !== loser);
    if (!eligibleWinners.length) {
      loser = oya;
      eligibleWinners = seats.filter(s => s !== oya);
    }
    const winner = eligibleWinners.reduce((best, s) => {
      const ds = targetScores[s] - scores[s];
      const db = targetScores[best] - scores[best];
      if (ds !== db) return ds > db ? s : best;
      return scores[s] > scores[best] ? s : best;
    }, eligibleWinners[0]);

    const winnerHand = ['1p', '2p', '3p', '7p', '8p', '9p', '2s', '3s', '4s', '6s', '7s', '9s', '9s'];
    const loserHand = ['8s', '1p', '1p', '2p', '2p', '3p', '3p', '4p', '4p', '6p', '6p', '7p', '7p'];
    const fillerHands = [
      ['1s', '1s', '5s', '5s', 'E', 'E', 'S', 'S', 'W', 'W', 'N', 'N', 'P'],
      ['8p', '8p', '9p', '9p', '9m', '9m', 'F', 'F', 'C', 'C', '1m', '1m', 'P'],
    ];
    const tehais = Array(playerCount).fill(null);
    tehais[winner] = [...winnerHand];
    tehais[loser] = [...loserHand];
    let fi = 0;
    for (let s = 0; s < playerCount; s++) {
      if (tehais[s] === null) tehais[s] = [...fillerHands[fi++]];
    }

    const evts = [
      {
        type: 'start_kyoku',
        bakaze,
        dora_marker: '1m',
        kyoku,
        honba: Math.max(0, honba),
        kyotaku: Math.max(0, kyotaku),
        oya,
        scores: scores.map(Number),
        tehais,
      },
    ];
    const drawPool = ['5p', '5p', '5p', '5pr'];
    let cur = oya;
    for (let i = 0; i < playerCount; i++) {
      const dt = drawPool[i];
      evts.push({ type: 'tsumo', actor: cur, pai: dt });
      if (cur === loser) {
        evts.push({ type: 'dahai', actor: loser, pai: '8s', tsumogiri: false });
        break;
      }
      evts.push({ type: 'dahai', actor: cur, pai: dt, tsumogiri: true });
      cur = (cur + 1) % playerCount;
    }
    const deltas = Array(playerCount).fill(0);
    deltas[winner] = pay + Math.max(0, kyotaku) * 1000;
    deltas[loser] = -pay;
    evts.push({ type: 'hora', actor: winner, target: loser, deltas });
    evts.push({ type: 'end_kyoku' });
    const postScores = scores.map((sc, s) => sc + deltas[s]);
    return { evts, postScores };
  }

  function buildSyntheticClosingBustRound(epsRound, honba, kyotaku, scores, playerCount) {
    const bakaze = WINDS_MJAI[Math.min(3, Math.floor(Math.max(0, epsRound) / playerCount))];
    const kyoku = (Math.max(0, epsRound) % playerCount) + 1;
    const oya = Math.max(0, epsRound) % playerCount;
    const honbaPts = Math.max(0, honba) * (100 * (playerCount - 1));

    let minSeat = 0;
    for (let s = 1; s < playerCount; s++) {
      if (scores[s] < scores[minSeat]) minSeat = s;
    }

    let winner;
    let loser;
    let basePts;
    let winTile;
    let winnerHand;
    let loserHand;
    let fillerHands;

    if (minSeat !== oya && scores[minSeat] < 48000 + honbaPts) {
      winner = oya;
      loser = minSeat;
      basePts = 48000;
      winTile = '8s';
      winnerHand = ['P', 'P', 'P', 'F', 'F', 'F', 'C', 'C', 'C', '2s', '3s', '4s', '8s'];
      loserHand = ['8s', '1p', '1p', '2p', '2p', '3p', '3p', '4p', '4p', '6p', '6p', '7p', '7p'];
      fillerHands = [
        ['1s', '1s', '5s', '5s', '6s', '6s', '7s', '7s', '9s', '9s', 'E', 'E', 'S'],
        ['8p', '8p', '9p', '9p', '9m', '9m', 'W', 'W', 'N', 'N', '1m', '1m', 'S'],
      ];
    } else {
      loser = minSeat;
      winner = Array.from({ length: playerCount }, (_, i) => i).find(s => s !== loser);
      basePts = winner === oya ? 144000 : 96000;
      winTile = 'S';
      winnerHand = ['P', 'P', 'P', 'F', 'F', 'F', 'C', 'C', 'C', 'E', 'E', 'E', 'S'];
      loserHand = ['S', '1p', '1p', '2p', '2p', '3p', '3p', '4p', '4p', '6p', '6p', '7p', '7p'];
      fillerHands = [
        ['1s', '1s', '2s', '2s', '3s', '3s', '4s', '4s', '6s', '6s', '7s', '7s', 'W'],
        ['8p', '8p', '9p', '9p', '9m', '9m', '8s', '8s', '9s', '9s', '1m', '1m', 'W'],
      ];
    }

    const tehais = Array(playerCount).fill(null);
    tehais[winner] = [...winnerHand];
    tehais[loser] = [...loserHand];
    let fi = 0;
    for (let s = 0; s < playerCount; s++) {
      if (tehais[s] === null) tehais[s] = [...fillerHands[fi++]];
    }

    const evts = [
      {
        type: 'start_kyoku',
        bakaze,
        dora_marker: '1m',
        kyoku,
        honba: Math.max(0, honba),
        kyotaku: Math.max(0, kyotaku),
        oya,
        scores: scores.map(Number),
        tehais,
      },
    ];
    const drawPool = ['5p', '5p', '5p', '5pr'];
    let cur = oya;
    for (let i = 0; i < playerCount; i++) {
      const dt = drawPool[i];
      evts.push({ type: 'tsumo', actor: cur, pai: dt });
      if (cur === loser) {
        evts.push({ type: 'dahai', actor: loser, pai: winTile, tsumogiri: false });
        break;
      }
      evts.push({ type: 'dahai', actor: cur, pai: dt, tsumogiri: true });
      cur = (cur + 1) % playerCount;
    }
    const deltas = Array(playerCount).fill(0);
    deltas[winner] = basePts + honbaPts + Math.max(0, kyotaku) * 1000;
    deltas[loser] = -(basePts + honbaPts);
    evts.push({ type: 'hora', actor: winner, target: loser, deltas });
    evts.push({ type: 'end_kyoku' });
    return evts;
  }

  function convertTenhouToEpsilonMjai(tenhou, selectedIndices = null, options = null) {
    const anonymous = Boolean(options && options.anonymous);
    const roundMeta = Array.isArray(options && options.roundMeta) ? options.roundMeta : null;
    const playerCount = detectPlayerCount(tenhou);
    const startingTotal = playerCount === 3 ? 105000 : 100000;

    const anonDefaults = ANON_NAMES.slice(0, playerCount);
    const rawNames = tenhou && Array.isArray(tenhou.name) ? tenhou.name : null;
    const names = anonymous || !rawNames || rawNames.length < playerCount
      ? [...anonDefaults]
      : rawNames.slice(0, playerCount).map(normalizeName);

    const events = [{ type: 'start_game', names }];
    const logs = (tenhou && Array.isArray(tenhou.log)) ? tenhou.log : [];

    const stats = {
      playerCount,
      kiriageCount: 0,
      doubleYakumanCount: 0,
      fourKansHealedCount: 0,
      nagashiAdjustedCount: 0,
      tripleRonConvertedCount: 0,
      bridgeRoundCount: 0,
      closingRoundAppended: false,
    };

    let cumulativeShift = Array(playerCount).fill(0);
    let honbaDiff = 0;
    let kyotakuDiff = 0;
    let prevExpected = null;

    for (let idx = 0; idx < logs.length; idx++) {
      if (selectedIndices && !selectedIndices.has(idx)) continue;
      const r = logs[idx];
      const rmeta = roundMeta && idx < roundMeta.length ? roundMeta[idx] : null;
      const hulesMeta = rmeta && Array.isArray(rmeta.hules) ? rmeta.hules : [];
      const pingjuMeta = rmeta && rmeta.pingju ? rmeta.pingju : null;

      const roundNo = Number(r[0][0]);
      const bakazeIdx = Math.floor(roundNo / 4) % 4;
      const kyoku = (roundNo % 4) + 1;
      const oya = roundNo % 4;
      const epsRound = bakazeIdx * playerCount + (kyoku - 1);

      let honba = Math.max(0, Number(r[0][1] || 0) + honbaDiff);
      const defaultScores = playerCount === 3 ? [35000, 35000, 35000] : [25000, 25000, 25000, 25000];
      const rawScores = (r[1] || defaultScores).slice(0, playerCount).map(Number);
      let scores = rawScores.map((sc, s) => sc + cumulativeShift[s]);
      let kyotaku = Math.max(0, Number(r[0][2] || 0) + kyotakuDiff);
      const scoreSum = scores.reduce((a, b) => a + b, 0);
      const rem = startingTotal - scoreSum;
      if (rem >= 0 && rem % 1000 === 0) kyotaku = rem / 1000;

      if (prevExpected && !prevExpected.gameOver) {
        if (epsRound === prevExpected.epsRound + 1 && Number(r[0][1] || 0) === 0 && prevExpected.epsRound < epsRound) {
          const { evts: bridgeEvts, postScores } = buildSyntheticBridgeRound(
            prevExpected.epsRound,
            prevExpected.honba,
            prevExpected.kyotaku,
            prevExpected.scores,
            scores,
            playerCount
          );
          events.push(...bridgeEvts);
          stats.bridgeRoundCount += 1;
          cumulativeShift = postScores.map((sc, s) => sc - rawScores[s]);
          scores = [...postScores];
          honbaDiff = 0;
          kyotakuDiff = 0;
          honba = 0;
          kyotaku = 0;
        } else if (epsRound === prevExpected.epsRound) {
          const scoreMismatch = scores.some((sc, s) => sc !== prevExpected.scores[s]);
          if (honba !== prevExpected.honba || scoreMismatch || kyotaku !== prevExpected.kyotaku) {
            honbaDiff += prevExpected.honba - honba;
            kyotakuDiff += prevExpected.kyotaku - kyotaku;
            cumulativeShift = prevExpected.scores.map((sc, s) => sc - rawScores[s]);
            honba = prevExpected.honba;
            kyotaku = prevExpected.kyotaku;
            scores = [...prevExpected.scores];
          }
        }
      }

      const doraList = (r[2] || []).map(Number);
      const uradoraList = (r[3] || []).map(Number);
      const hands = Array.from({ length: playerCount }, (_, p) => (r[4 + p * 3] || []).map(tenhouTileToMjai));
      const draws = [0, 1, 2, 3].map(p => r[5 + p * 3] || []);
      const discards = [0, 1, 2, 3].map(p => r[6 + p * 3] || []);
      const outcome = Array.isArray(r[16]) ? r[16] : ['不明'];

      const bakaze = WINDS_MJAI[bakazeIdx];
      const firstDora = doraList.length ? tenhouTileToMjai(doraList[0]) : '1m';

      const usedCounts = Object.create(null);
      const btD0 = baseMjaiTile(firstDora);
      usedCounts[btD0] = (usedCounts[btD0] || 0) + 1;
      for (const h of hands) {
        for (const ts of h) {
          const bt = baseMjaiTile(ts);
          usedCounts[bt] = (usedCounts[bt] || 0) + 1;
        }
      }

      events.push({
        type: 'start_kyoku',
        bakaze,
        dora_marker: firstDora,
        kyoku,
        honba,
        kyotaku,
        oya,
        scores,
        tehais: hands,
      });

      const drawIdx = [0, 0, 0, 0];
      const discIdx = [0, 0, 0, 0];
      let doraIdx = 1;
      let revealedDoraCount = 1;
      let pendingDora = 0;
      let pendingReach = null;
      const riichiActors = new Set();
      let actor = oya;
      let lastDraw = null;
      let lastActionType = null;
      let lastActionActor = null;

      const emitDoraFromList = () => {
        if (doraIdx < doraList.length) {
          const dm = tenhouTileToMjai(doraList[doraIdx++]);
          revealedDoraCount += 1;
          const btm = baseMjaiTile(dm);
          usedCounts[btm] = (usedCounts[btm] || 0) + 1;
          events.push({ type: 'dora', dora_marker: dm });
          return true;
        }
        return false;
      };

      for (let step = 0; step < 512; step++) {
        if (drawIdx[actor] >= draws[actor].length) break;

        const drawItem = draws[actor][drawIdx[actor]++];
        if (typeof drawItem === 'number') {
          lastDraw = tenhouTileToMjai(drawItem);
          const btd = baseMjaiTile(lastDraw);
          usedCounts[btd] = (usedCounts[btd] || 0) + 1;
          events.push({ type: 'tsumo', actor, pai: lastDraw });
          lastActionType = 'tsumo';
          lastActionActor = actor;
        } else {
          const callEvt = parseTenhouDrawCall(String(drawItem), actor);
          if (!callEvt) break;
          events.push(callEvt);
          lastActionType = callEvt.type;
          lastActionActor = actor;
          if (callEvt.type === 'daiminkan') {
            if (discIdx[actor] < discards[actor].length && discards[actor][discIdx[actor]] === 0) {
              discIdx[actor] += 1;
            }
            pendingDora += 1;
            continue;
          }
        }

        if (discIdx[actor] >= discards[actor].length) break;

        const discItem = discards[actor][discIdx[actor]++];
        if (typeof discItem === 'string' && discItem.startsWith('f')) {
          events.push({ type: 'kita', actor, pai: tenhouTileToMjai(Number(discItem.slice(1))) });
          lastActionType = 'kita';
          lastActionActor = actor;
          while (pendingDora > 0 && doraIdx < doraList.length) {
            emitDoraFromList();
            pendingDora -= 1;
          }
          continue;
        }
        if (typeof discItem === 'string' && (discItem.includes('a') || discItem.includes('k'))) {
          const kanEvt = parseTenhouSelfKan(discItem, actor);
          if (!kanEvt) break;
          events.push(kanEvt);
          lastActionType = kanEvt.type;
          lastActionActor = actor;
          if (kanEvt.type === 'ankan') {
            while (pendingDora > 0 && doraIdx < doraList.length) {
              emitDoraFromList();
              pendingDora -= 1;
            }
            emitDoraFromList();
          } else {
            while (pendingDora > 0 && doraIdx < doraList.length) {
              emitDoraFromList();
              pendingDora -= 1;
            }
            pendingDora = 1;
          }
          continue;
        }

        const isRiichi = typeof discItem === 'string' && discItem.startsWith('r');
        const rawNum = isRiichi ? Number(discItem.slice(1)) : Number(discItem);
        const tsumogiri = rawNum === 60;
        const pai = tsumogiri && lastDraw !== null ? lastDraw : tenhouTileToMjai(rawNum);

        if (isRiichi) {
          events.push({ type: 'reach', actor });
          pendingReach = actor;
        }

        events.push({ type: 'dahai', actor, pai, tsumogiri });
        lastActionType = 'dahai';
        lastActionActor = actor;

        while (pendingDora > 0 && doraIdx < doraList.length) {
          emitDoraFromList();
          pendingDora -= 1;
        }

        let caller = null;
        let chiCaller = null;
        for (let offset = 1; offset < playerCount; offset++) {
          const other = (actor + offset) % playerCount;
          if (drawIdx[other] >= draws[other].length) continue;
          const nxt = draws[other][drawIdx[other]];
          if (typeof nxt !== 'string') continue;
          const parsedCall = parseTenhouDrawCall(nxt, other);
          if (parsedCall && parsedCall.target === actor && parsedCall.pai === pai) {
            if (parsedCall.type === 'pon' || parsedCall.type === 'daiminkan') {
              caller = other;
              break;
            }
            if (parsedCall.type === 'chi' && chiCaller === null) {
              chiCaller = other;
            }
          }
        }
        if (caller === null) caller = chiCaller;

        if (caller !== null) {
          if (pendingReach !== null) {
            events.push({ type: 'reach_accepted', actor: pendingReach });
            riichiActors.add(pendingReach);
            pendingReach = null;
          }
          actor = caller;
          continue;
        }

        const nextActor = (actor + 1) % playerCount;
        if (drawIdx[nextActor] < draws[nextActor].length) {
          if (pendingReach !== null) {
            events.push({ type: 'reach_accepted', actor: pendingReach });
            riichiActors.add(pendingReach);
            pendingReach = null;
          }
          actor = nextActor;
        } else {
          if (pendingReach !== null) {
            let ronnedOnRiichi = false;
            if (outcome[0] === '和了') {
              for (let i = 1; i + 1 < outcome.length; i += 2) {
                const detail = outcome[i + 1];
                if (
                  Array.isArray(detail) &&
                  detail.length >= 2 &&
                  Number(detail[1]) === pendingReach &&
                  Number(detail[0]) !== pendingReach
                ) {
                  ronnedOnRiichi = true;
                  break;
                }
              }
            }
            if (!ronnedOnRiichi) {
              events.push({ type: 'reach_accepted', actor: pendingReach });
              riichiActors.add(pendingReach);
            }
            pendingReach = null;
          }
          break;
        }
      }

      // Heal 4-Kan abort timing for Tenhou/Epsilon
      if (
        outcome[0] === '四槓散了' &&
        (lastActionType === 'ankan' || lastActionType === 'kakan' || lastActionType === 'daiminkan') &&
        lastActionActor !== null
      ) {
        if (lastActionType === 'ankan' && events[events.length - 1].type !== 'dora' && revealedDoraCount < 5) {
          const synDora = pickUnseenMjaiTile(usedCounts, playerCount);
          if (synDora) {
            events.push({ type: 'dora', dora_marker: synDora });
            revealedDoraCount += 1;
          }
        }
        const synRinshan = pickUnseenMjaiTile(usedCounts, playerCount);
        if (synRinshan) {
          events.push({ type: 'tsumo', actor: lastActionActor, pai: synRinshan });
          events.push({ type: 'dahai', actor: lastActionActor, pai: synRinshan, tsumogiri: true });
          while (pendingDora > 0 && revealedDoraCount < 5) {
            if (!emitDoraFromList()) {
              const synD = pickUnseenMjaiTile(usedCounts, playerCount);
              if (synD) {
                events.push({ type: 'dora', dora_marker: synD });
                revealedDoraCount += 1;
              }
            }
            pendingDora -= 1;
          }
          stats.fourKansHealedCount += 1;
        }
      }

      let winLike = false;
      let dealerOutcome = 'PASSES';
      let roundNetDeltas = Array(playerCount).fill(0);

      if (outcome[0] === '和了') {
        const winPairs = [];
        for (let i = 1; i + 1 < outcome.length; i += 2) {
          const dArr = Array.isArray(outcome[i]) && outcome[i].length >= playerCount
            ? outcome[i].slice(0, playerCount).map(Number)
            : Array(playerCount).fill(0);
          const det = Array.isArray(outcome[i + 1]) ? outcome[i + 1] : [];
          if (det.length >= 2) winPairs.push({ dArr, det });
        }

        if (playerCount === 4 && winPairs.length >= 3) {
          for (let s = 0; s < playerCount; s++) {
            const holoSum = winPairs.reduce((acc, wp) => acc + wp.dArr[s], 0);
            cumulativeShift[s] -= holoSum;
          }
          kyotakuDiff += kyotaku + riichiActors.size;
          if (!winPairs.some(wp => Number(wp.det[0]) === oya)) {
            honbaDiff = honba + 1;
          }
          events.push({ type: 'ryukyoku', reason: 'sanchaho', deltas: Array(playerCount).fill(0) });
          stats.tripleRonConvertedCount += 1;
          dealerOutcome = 'ABORTIVE';
          winLike = false;
          roundNetDeltas = Array.from({ length: playerCount }, (_, s) => (riichiActors.has(s) ? -1000 : 0));
        } else {
          const uraMjai = uradoraList.slice(0, revealedDoraCount).map(tenhouTileToMjai);
          const winners = [];
          const totalHoraDeltas = Array(playerCount).fill(0);

          for (let wIdx = 0; wIdx < winPairs.length; wIdx++) {
            const { dArr, det } = winPairs[wIdx];
            const winner = Number(det[0]);
            const payer = Number(det[1]);
            const liable = det.length >= 3 ? Number(det[2]) : winner;
            const isTsumo = winner === payer;
            winners.push(winner);
            const hmeta = wIdx < hulesMeta.length ? hulesMeta[wIdx] : null;

            if (isKiriageManganWin(det, hmeta, isTsumo)) {
              const adj = kiriageDeltaAdjustment(winner, payer, oya, playerCount);
              for (let s = 0; s < playerCount; s++) {
                dArr[s] += adj[s];
                cumulativeShift[s] += adj[s];
              }
              stats.kiriageCount += 1;
            }

            const ykDiff = doubleYakumanDiff(det, hmeta);
            if (ykDiff > 0) {
              const adj = yakumanDeltaAdjustment(ykDiff, winner, payer, liable, oya, playerCount);
              for (let s = 0; s < playerCount; s++) {
                dArr[s] += adj[s];
                cumulativeShift[s] += adj[s];
              }
              stats.doubleYakumanCount += 1;
            }

            if (wIdx === 0) {
              if (kyotakuDiff !== 0) {
                dArr[winner] += kyotakuDiff * 1000;
                cumulativeShift[winner] += kyotakuDiff * 1000;
                kyotakuDiff = 0;
              }
              if (honbaDiff !== 0) {
                if (!isTsumo) {
                  const hAdj = honbaDiff * 100 * (playerCount - 1);
                  dArr[winner] += hAdj;
                  dArr[payer] -= hAdj;
                  cumulativeShift[winner] += hAdj;
                  cumulativeShift[payer] -= hAdj;
                } else {
                  for (let s = 0; s < playerCount; s++) {
                    if (s !== winner) {
                      dArr[s] -= honbaDiff * 100;
                      dArr[winner] += honbaDiff * 100;
                      cumulativeShift[s] -= honbaDiff * 100;
                      cumulativeShift[winner] += honbaDiff * 100;
                    }
                  }
                }
                if (winner !== oya) honbaDiff = 0;
              }
            }

            const horaEvt = {
              type: 'hora',
              actor: winner,
              target: payer,
              deltas: dArr,
            };
            if (uraMjai.length) horaEvt.ura_markers = uraMjai;
            events.push(horaEvt);
            for (let s = 0; s < playerCount; s++) totalHoraDeltas[s] += dArr[s];
          }

          winLike = true;
          dealerOutcome = winners.some(w => w === oya) ? 'CONTINUES' : 'PASSES';
          roundNetDeltas = totalHoraDeltas.map((d, s) => d - (riichiActors.has(s) ? 1000 : 0));
        }
      } else {
        const kindStr = String(outcome[0] || '不明');
        if (kindStr in ABORTIVE_REASON_MJAI) {
          events.push({
            type: 'ryukyoku',
            reason: ABORTIVE_REASON_MJAI[kindStr],
            deltas: Array(playerCount).fill(0),
          });
          dealerOutcome = 'ABORTIVE';
          winLike = false;
          roundNetDeltas = Array.from({ length: playerCount }, (_, s) => (riichiActors.has(s) ? -1000 : 0));
        } else if (kindStr === '流し満貫') {
          const holoDeltas = Array.isArray(outcome[1]) && outcome[1].length >= playerCount
            ? outcome[1].slice(0, playerCount).map(Number)
            : Array(playerCount).fill(0);
          const nagashiWinners = [];
          for (let s = 0; s < playerCount; s++) {
            if (holoDeltas[s] >= 4000) nagashiWinners.push(s);
          }
          const tenhouDeltas = Array(playerCount).fill(0);
          for (const w of nagashiWinners) {
            if (w === oya) {
              for (let s = 0; s < playerCount; s++) {
                if (s !== w) {
                  tenhouDeltas[s] -= 4000;
                  tenhouDeltas[w] += 4000;
                }
              }
            } else {
              for (let s = 0; s < playerCount; s++) {
                if (s !== w) {
                  const payAmt = s === oya ? 4000 : 2000;
                  tenhouDeltas[s] -= payAmt;
                  tenhouDeltas[w] += payAmt;
                }
              }
            }
          }
          for (let s = 0; s < playerCount; s++) {
            cumulativeShift[s] += tenhouDeltas[s] - holoDeltas[s];
          }
          kyotakuDiff += kyotaku + riichiActors.size;
          if (!nagashiWinners.includes(oya)) honbaDiff = honba + 1;
          events.push({ type: 'ryukyoku', deltas: tenhouDeltas });
          stats.nagashiAdjustedCount += 1;
          const tenpaisArr = pingjuMeta && Array.isArray(pingjuMeta.tenpais) ? pingjuMeta.tenpais : null;
          const dealerTenpai = tenpaisArr && oya < tenpaisArr.length
            ? Boolean(tenpaisArr[oya])
            : nagashiWinners.includes(oya);
          dealerOutcome = dealerTenpai ? 'CONTINUES' : 'PASSES';
          winLike = false;
          roundNetDeltas = tenhouDeltas.map((d, s) => d - (riichiActors.has(s) ? 1000 : 0));
        } else {
          const deltas = Array.isArray(outcome[1]) && outcome[1].length >= playerCount
            ? outcome[1].slice(0, playerCount).map(Number)
            : Array(playerCount).fill(0);
          events.push({ type: 'ryukyoku', deltas });
          const tenpaisArr = pingjuMeta && Array.isArray(pingjuMeta.tenpais) ? pingjuMeta.tenpais : null;
          let dealerTenpai;
          if (kindStr === '全員聴牌') dealerTenpai = true;
          else if (kindStr === '全員不聴') dealerTenpai = false;
          else if (tenpaisArr && oya < tenpaisArr.length) dealerTenpai = Boolean(tenpaisArr[oya]);
          else dealerTenpai = deltas[oya] > 0;
          dealerOutcome = dealerTenpai ? 'CONTINUES' : 'PASSES';
          winLike = false;
          roundNetDeltas = deltas.map((d, s) => d - (riichiActors.has(s) ? 1000 : 0));
        }
      }

      events.push({ type: 'end_kyoku' });
      prevExpected = tenhouProgressionNext(
        epsRound,
        honba,
        kyotaku,
        scores,
        roundNetDeltas,
        riichiActors.size,
        dealerOutcome,
        winLike,
        playerCount
      );
    }

    if (prevExpected && !prevExpected.gameOver) {
      const closingEvts = buildSyntheticClosingBustRound(
        prevExpected.epsRound,
        prevExpected.honba,
        prevExpected.kyotaku,
        prevExpected.scores,
        playerCount
      );
      events.push(...closingEvts);
      stats.closingRoundAppended = true;
    }

    events.push({ type: 'end_game' });
    return { events, stats };
  }

  function formatEpsilonMjaiJsonl(tenhou, selectedIndices = null, options = null) {
    return convertTenhouToEpsilonMjai(tenhou, selectedIndices, options)
      .events.map(evt => JSON.stringify(evt))
      .join('\n');
  }

  const api = Object.freeze({
    parsePaipuInput,
    lz4DecompressBlock,
    decodeReplayBytes,
    detectPlayerCount,
    isFourPlayerEastGame,
    convertEastToSouthForMortal,
    convertReplayToTenhou,
    buildNagaUrl,
    buildNagaRounds,
    tenhouTileToMjai,
    buildMortalTenhouDoc,
    formatMortalTenhouJson,
    buildMortalTenhouUrl,
    convertTenhouToMjai,
    formatMjaiJsonl,
    convertTenhouToEpsilonMjai,
    formatEpsilonMjaiJsonl,
    TENHOU_EDITOR,
    TENHOU6_EDITOR,
    MORTAL_REVIEW_URL,
    GOKUJAN_REVIEW_URL,
    MIAI_REVIEW_URL,
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    globalThis.HoloPaipu = api;
  }
})();
