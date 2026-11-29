/**
 * Cloudflare Pages Function: 24/7 free, zero-cold-start CORS proxy for HoloMahjong `.rec` files.
 * Route: GET /api/rec?id=<uuid>
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REPLAY_BASE = 'https://jp-prd-replay.holo-jong.com/replay';
const MAX_BYTES = 16 * 1024 * 1024;

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const rawId = (url.searchParams.get('id') || '').trim().split('@')[0].toLowerCase();

  if (!UUID_RE.test(rawId)) {
    return Response.json(
      { code: 'INVALID_UUID', error: '유효한 홀로마작 패보 UUID가 아닙니다.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const upstreamUrl = `${REPLAY_BASE}/${rawId}.rec`;
  let upstream;
  try {
    upstream = await fetch(upstreamUrl, {
      cf: { cacheEverything: true, cacheTtl: 86400 },
      headers: { 'User-Agent': 'holo-paipu/0.1' },
    });
  } catch {
    return Response.json(
      { code: 'UPSTREAM_UNREACHABLE', error: '패보 서버에 연결하지 못했습니다.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (upstream.status === 404) {
    return Response.json(
      { code: 'REPLAY_NOT_FOUND', error: '해당 패보 ID를 찾을 수 없습니다.' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  if (!upstream.ok) {
    return Response.json(
      {
        code: 'UPSTREAM_ERROR',
        upstreamStatus: upstream.status,
        error: `패보 서버 오류 (HTTP ${upstream.status})`,
      },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const contentLength = Number(upstream.headers.get('content-length') || 0);
  if (contentLength > MAX_BYTES) {
    return Response.json(
      { code: 'PAYLOAD_TOO_LARGE', error: '패보 파일 크기가 허용 한도를 초과했습니다.' },
      { status: 413 }
    );
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': 'application/octet-stream',
      'Cache-Control': 'public, max-age=86400, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
