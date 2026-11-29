/**
 * Vercel Serverless Function alternative: GET /api/rec?id=<uuid>
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REPLAY_BASE = 'https://jp-prd-replay.holo-jong.com/replay';
const MAX_BYTES = 16 * 1024 * 1024;

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }
  const rawId = String(req.query.id || '').trim().split('@')[0].toLowerCase();
  if (!UUID_RE.test(rawId)) {
    res.status(400).json({ code: 'INVALID_UUID', error: '유효한 홀로마작 패보 UUID가 아닙니다.' });
    return;
  }

  try {
    const upstream = await fetch(`${REPLAY_BASE}/${rawId}.rec`, {
      headers: { 'User-Agent': 'holo-paipu/0.1' },
    });
    if (upstream.status === 404) {
      res.status(404).json({ code: 'REPLAY_NOT_FOUND', error: '해당 패보 ID를 찾을 수 없습니다.' });
      return;
    }
    if (!upstream.ok) {
      res.status(502).json({
        code: 'UPSTREAM_ERROR',
        upstreamStatus: upstream.status,
        error: `패보 서버 오류 (HTTP ${upstream.status})`,
      });
      return;
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length > MAX_BYTES) {
      res.status(413).json({ code: 'PAYLOAD_TOO_LARGE', error: '패보 파일 크기가 허용 한도를 초과했습니다.' });
      return;
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, s-maxage=86400, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(buf);
  } catch {
    res.status(502).json({ code: 'UPSTREAM_UNREACHABLE', error: '패보 서버에 연결하지 못했습니다.' });
  }
}
