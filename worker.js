/**
 * Cloudflare Worker entry point (Workers + Static Assets).
 * - Enforces HTTPS for non-local requests
 * - Applies strict HTTP security headers to all static and API responses
 * - Serves static UI from ./public via Cloudflare Static Assets
 * - Handles GET /api/rec?id=<uuid> proxy for HoloMahjong .rec files
 */
import { onRequestGet } from './functions/api/rec.js';

const STATIC_CSP_BASE =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'";
const API_CSP = "default-src 'none'; frame-ancestors 'none'";
const PERMISSIONS_POLICY =
  'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()';

const NO_CACHE_STATIC_PATHS = new Set(['/', '/index.html', '/app.js', '/decoder.js', '/styles.css']);

function isLocalHostname(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
}

export function withSecurityHeaders(response, { isHttps = true, isApi = false, cacheControl = null } = {}) {
  const headers = new Headers(response.headers);
  const csp = isApi
    ? API_CSP
    : isHttps
      ? `${STATIC_CSP_BASE}; upgrade-insecure-requests`
      : STATIC_CSP_BASE;

  headers.set('Content-Security-Policy', csp);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('Permissions-Policy', PERMISSIONS_POLICY);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');

  if (cacheControl) {
    headers.set('Cache-Control', cacheControl);
  }

  if (isHttps) {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const isHttps = url.protocol === 'https:';

    if (url.protocol === 'http:' && !isLocalHostname(url.hostname)) {
      url.protocol = 'https:';
      return withSecurityHeaders(Response.redirect(url.toString(), 301), {
        isHttps: false,
        isApi: false,
      });
    }

    if (url.pathname === '/api/health') {
      return withSecurityHeaders(
        Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } }),
        { isHttps, isApi: true }
      );
    }

    if (url.pathname === '/api/rec') {
      if (request.method !== 'GET') {
        return withSecurityHeaders(
          Response.json(
            { error: 'Method Not Allowed' },
            { status: 405, headers: { Allow: 'GET', 'Cache-Control': 'no-store' } }
          ),
          { isHttps, isApi: true }
        );
      }
      const resp = await onRequestGet({ request, env, ctx });
      return withSecurityHeaders(resp, { isHttps, isApi: true });
    }

    if (env.ASSETS) {
      const assetResp = await env.ASSETS.fetch(request);
      const cacheControl =
        assetResp.status === 200 && NO_CACHE_STATIC_PATHS.has(url.pathname)
          ? 'private, no-cache, must-revalidate'
          : null;
      return withSecurityHeaders(assetResp, { isHttps, isApi: false, cacheControl });
    }

    return withSecurityHeaders(
      new Response('Not Found', { status: 404, headers: { 'Cache-Control': 'no-store' } }),
      { isHttps, isApi: true }
    );
  },
};
