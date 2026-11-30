/**
 * Cloudflare Pages Function: 24/7 free, zero-cold-start CORS proxy for HoloMahjong `.rec` files.
 * Route: GET /api/rec?id=<uuid>
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REPLAY_BASE = 'https://jp-prd-replay.holo-jong.com/replay';
const MAX_BYTES = 16 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 15000;

function isHttpsRequest(request) {
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function buildApiSecurityHeaders(request, extra = {}) {
  const headers = new Headers({
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
  });
  if (isHttpsRequest(request)) {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  for (const [key, value] of Object.entries(extra)) {
    headers.set(key, value);
  }
  return headers;
}

function apiJsonResponse(request, payload, status, extraHeaders = {}) {
  return Response.json(payload, {
    status,
    headers: buildApiSecurityHeaders(request, {
      'Cache-Control': 'no-store',
      ...extraHeaders,
    }),
  });
}

async function readBodyWithLimit(response, maxBytes) {
  if (!response.body || typeof response.body.getReader !== 'function') {
    const buf = new Uint8Array(await response.arrayBuffer());
    return buf.byteLength > maxBytes ? null : buf;
  }

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      total += chunk.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {}
        return null;
      }
      chunks.push(chunk);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {}
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export async function onRequest(context) {
  if (context.request.method !== 'GET') {
    return apiJsonResponse(
      context.request,
      { error: 'Method Not Allowed' },
      405,
      { Allow: 'GET' }
    );
  }
  return onRequestGet(context);
}

export async function onRequestGet(context) {
  const { request } = context;
  const url = new URL(request.url);
  const rawId = (url.searchParams.get('id') || '').trim().split('@')[0].toLowerCase();

  if (!UUID_RE.test(rawId)) {
    return apiJsonResponse(
      request,
      { code: 'INVALID_UUID', error: '유효한 홀로마작 패보 UUID가 아닙니다.' },
      400
    );
  }

  const upstreamUrl = `${REPLAY_BASE}/${rawId}.rec`;
  const fetchOptions = {
    cf: { cacheEverything: true, cacheTtl: 86400 },
    headers: { 'User-Agent': 'holo-paipu/0.1' },
  };
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    fetchOptions.signal = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
  }

  let upstream;
  try {
    upstream = await fetch(upstreamUrl, fetchOptions);
  } catch {
    return apiJsonResponse(
      request,
      { code: 'UPSTREAM_UNREACHABLE', error: '패보 서버에 연결하지 못했습니다.' },
      502
    );
  }

  if (upstream.status === 404) {
    return apiJsonResponse(
      request,
      { code: 'REPLAY_NOT_FOUND', error: '해당 패보 ID를 찾을 수 없습니다.' },
      404
    );
  }
  if (!upstream.ok) {
    return apiJsonResponse(
      request,
      {
        code: 'UPSTREAM_ERROR',
        upstreamStatus: upstream.status,
        error: `패보 서버 오류 (HTTP ${upstream.status})`,
      },
      502
    );
  }

  const contentLength = Number(upstream.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BYTES) {
    try {
      await upstream.body?.cancel();
    } catch {}
    return apiJsonResponse(
      request,
      { code: 'PAYLOAD_TOO_LARGE', error: '패보 파일 크기가 허용 한도를 초과했습니다.' },
      413
    );
  }

  let bodyBytes;
  try {
    bodyBytes = await readBodyWithLimit(upstream, MAX_BYTES);
  } catch {
    return apiJsonResponse(
      request,
      { code: 'UPSTREAM_UNREACHABLE', error: '패보 서버에 연결하지 못했습니다.' },
      502
    );
  }

  if (bodyBytes === null) {
    return apiJsonResponse(
      request,
      { code: 'PAYLOAD_TOO_LARGE', error: '패보 파일 크기가 허용 한도를 초과했습니다.' },
      413
    );
  }

  return new Response(bodyBytes, {
    status: 200,
    headers: buildApiSecurityHeaders(request, {
      'Content-Type': 'application/octet-stream',
      'Cache-Control': 'public, max-age=86400, immutable',
    }),
  });
}
