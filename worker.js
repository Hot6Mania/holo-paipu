/**
 * Cloudflare Worker entry point (Workers + Static Assets).
 * - Serves static UI from ./public via Cloudflare Static Assets
 * - Handles GET /api/rec?id=<uuid> proxy for HoloMahjong .rec files
 */
import { onRequestGet } from './functions/api/rec.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return Response.json({ ok: true });
    }

    if (url.pathname === '/api/rec') {
      if (request.method !== 'GET') {
        return Response.json(
          { error: 'Method Not Allowed' },
          { status: 405, headers: { Allow: 'GET' } }
        );
      }
      return onRequestGet({ request, env, ctx });
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
