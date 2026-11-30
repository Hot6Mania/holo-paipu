/**
 * Vercel Serverless Function alternative: GET /api/rec?id=<uuid>
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REPLAY_BASE = 'https://jp-prd-replay.holo-jong.com/replay';
const MAX_BYTES = 16 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 15000;

function setSecurityHeaders(res) {
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()'
  );
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}

function sendJsonError(res, status, payload, extraHeaders = {}) {
  setSecurityHeaders(res);
  res.setHeader('Cache-Control', 'no-store');
  for (const [key, value] of Object.entries(extraHeaders)) {
    res.setHeader(key, value);
  }
  res.status(status).json(payload);
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    sendJsonError(res, 405, { error: 'Method Not Allowed' }, { Allow: 'GET' });
    return;
  }
  const rawId = String(req.query.id || '').trim().split('@')[0].toLowerCase();
  if (!UUID_RE.test(rawId)) {
    sendJsonError(res, 400, { code: 'INVALID_UUID', error: '유효한 홀로마작 패보 UUID가 아닙니다.' });
    return;
  }

  const fetchOptions = {
    headers: { 'User-Agent': 'holo-paipu/0.1' },
  };
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    fetchOptions.signal = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
  }

  try {
    const upstream = await fetch(`${REPLAY_BASE}/${rawId}.rec`, fetchOptions);
    if (upstream.status === 404) {
      sendJsonError(res, 404, { code: 'REPLAY_NOT_FOUND', error: '해당 패보 ID를 찾을 수 없습니다.' });
      return;
    }
    if (!upstream.ok) {
      sendJsonError(res, 502, {
        code: 'UPSTREAM_ERROR',
        upstreamStatus: upstream.status,
        error: `패보 서버 오류 (HTTP ${upstream.status})`,
      });
      return;
    }
    const contentLength = Number(upstream.headers.get('content-length') || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_BYTES) {
      sendJsonError(res, 413, { code: 'PAYLOAD_TOO_LARGE', error: '패보 파일 크기가 허용 한도를 초과했습니다.' });
      return;
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length > MAX_BYTES) {
      sendJsonError(res, 413, { code: 'PAYLOAD_TOO_LARGE', error: '패보 파일 크기가 허용 한도를 초과했습니다.' });
      return;
    }
    setSecurityHeaders(res);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, s-maxage=86400, max-age=86400');
    res.status(200).send(buf);
  } catch {
    sendJsonError(res, 502, { code: 'UPSTREAM_UNREACHABLE', error: '패보 서버에 연결하지 못했습니다.' });
  }
}
