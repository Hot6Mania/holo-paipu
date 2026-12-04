import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

import worker from '../worker.js';
import { onRequest as pagesRecOnRequest } from '../functions/api/rec.js';

const headersFile = fs.readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
const indexHtml = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const robotsTxt = fs.readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8');
const securityTxt = fs.readFileSync(new URL('../public/.well-known/security.txt', import.meta.url), 'utf8');
const appJs = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

function assertCommonSecurityHeaders(headers, { expectHsts = true, isApi = false } = {}) {
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.equal(headers.get('x-frame-options'), 'DENY');
  assert.equal(headers.get('referrer-policy'), 'no-referrer');
  assert.equal(headers.get('cross-origin-opener-policy'), 'same-origin');
  assert.equal(headers.get('cross-origin-resource-policy'), 'same-origin');
  assert.match(headers.get('permissions-policy') || '', /camera=\(\)/);

  const csp = headers.get('content-security-policy') || '';
  assert.ok(csp.includes("frame-ancestors 'none'"), `Missing frame-ancestors in CSP: ${csp}`);
  if (isApi) {
    assert.equal(csp, "default-src 'none'; frame-ancestors 'none'");
  } else {
    assert.ok(csp.includes("script-src 'self'"), `Missing script-src in CSP: ${csp}`);
    assert.ok(csp.includes("style-src 'self'"), `Missing style-src in CSP: ${csp}`);
    assert.ok(!csp.includes('unsafe-inline'), `CSP must not allow unsafe-inline: ${csp}`);
    if (expectHsts) {
      assert.ok(csp.includes('upgrade-insecure-requests'), `Missing upgrade-insecure-requests: ${csp}`);
    }
  }

  if (expectHsts) {
    assert.match(headers.get('strict-transport-security') || '', /max-age=31536000/);
  } else {
    assert.equal(headers.get('strict-transport-security'), null);
  }
}

// 1. Static config & trust metadata checks
for (const requiredHeader of [
  'Strict-Transport-Security:',
  'Content-Security-Policy:',
  'X-Content-Type-Options: nosniff',
  'X-Frame-Options: DENY',
  'Referrer-Policy: no-referrer',
  'Permissions-Policy:',
  'Cross-Origin-Opener-Policy: same-origin',
  'Cross-Origin-Resource-Policy: same-origin',
]) {
  assert.ok(headersFile.includes(requiredHeader), `public/_headers missing ${requiredHeader}`);
}
for (const cachedAssetPath of ['/', '/index.html', '/app.js', '/decoder.js', '/styles.css']) {
  assert.ok(
    headersFile.includes(`${cachedAssetPath}\n  Cache-Control: private, no-cache, must-revalidate`),
    `public/_headers missing no-cache rule for ${cachedAssetPath}`
  );
}
assert.match(indexHtml, /<link rel="stylesheet" href="\/styles\.css\?v=[^"]+"\s*\/>/);
assert.match(indexHtml, /<script src="\/decoder\.js\?v=[^"]+"><\/script>/);
assert.match(indexHtml, /<script src="\/app\.js\?v=[^"]+"><\/script>/);
assert.match(indexHtml, /<meta name="referrer" content="no-referrer"\s*\/>/);
assert.match(indexHtml, /<link rel="canonical" href="https:\/\/holo-paipu\.cnabe\.stream\/"\s*\/>/);
assert.match(indexHtml, /href="https:\/\/github\.com\/Hot6Mania\/holo-paipu"/);
assert.match(robotsTxt, /Disallow:\s*\/api\//);
assert.match(securityTxt, /Canonical:\s*https:\/\/holo-paipu\.cnabe\.stream\/\.well-known\/security\.txt/);

// 2. Worker HTTP -> HTTPS redirect for non-local host
{
  const req = new Request('http://holo-paipu.cnabe.stream/?id=test');
  const resp = await worker.fetch(req, {}, {});
  assert.equal(resp.status, 301);
  assert.equal(resp.headers.get('location'), 'https://holo-paipu.cnabe.stream/?id=test');
  assert.equal(resp.headers.get('x-content-type-options'), 'nosniff');
}

// 3. Worker allows local HTTP without HSTS
{
  const req = new Request('http://localhost:8787/api/health');
  const resp = await worker.fetch(req, {}, {});
  assert.equal(resp.status, 200);
  assert.deepEqual(await resp.json(), { ok: true });
  assertCommonSecurityHeaders(resp.headers, { expectHsts: false, isApi: true });
  assert.equal(resp.headers.get('cache-control'), 'no-store');
}

// 4. Worker attaches full static security headers to ASSETS responses
{
  const mockEnv = {
    ASSETS: {
      async fetch() {
        return new Response('<html>ok</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      },
    },
  };
  const req = new Request('https://holo-paipu.cnabe.stream/');
  const resp = await worker.fetch(req, mockEnv, {});
  assert.equal(resp.status, 200);
  assert.equal(resp.headers.get('cache-control'), 'private, no-cache, must-revalidate');
  assertCommonSecurityHeaders(resp.headers, { expectHsts: true, isApi: false });

  const jsReq = new Request('https://holo-paipu.cnabe.stream/decoder.js?v=test');
  const jsResp = await worker.fetch(jsReq, mockEnv, {});
  assert.equal(jsResp.status, 200);
  assert.equal(jsResp.headers.get('cache-control'), 'private, no-cache, must-revalidate');
  assertCommonSecurityHeaders(jsResp.headers, { expectHsts: true, isApi: false });
}

// 5. Worker rejects POST /api/rec with 405 + security headers
{
  const req = new Request('https://holo-paipu.cnabe.stream/api/rec', { method: 'POST' });
  const resp = await worker.fetch(req, {}, {});
  assert.equal(resp.status, 405);
  assert.equal(resp.headers.get('allow'), 'GET');
  assert.equal(resp.headers.get('cache-control'), 'no-store');
  assertCommonSecurityHeaders(resp.headers, { expectHsts: true, isApi: true });
}

// 6. Cloudflare Pages Function: non-GET returns 405, invalid UUID returns 400 with security headers
{
  const headReq = new Request('https://holo-paipu.pages.dev/api/rec?id=invalid', { method: 'HEAD' });
  const headResp = await pagesRecOnRequest({ request: headReq });
  assert.equal(headResp.status, 405);
  assert.equal(headResp.headers.get('allow'), 'GET');
  assertCommonSecurityHeaders(headResp.headers, { expectHsts: true, isApi: true });

  const badReq = new Request('https://holo-paipu.pages.dev/api/rec?id=not-a-uuid');
  const badResp = await pagesRecOnRequest({ request: badReq });
  assert.equal(badResp.status, 400);
  assert.equal(badResp.headers.get('cache-control'), 'no-store');
  assertCommonSecurityHeaders(badResp.headers, { expectHsts: true, isApi: true });
}

// 7. Cloudflare Pages Function: enforces 16 MiB cap even without Content-Length header
{
  const origFetch = globalThis.fetch;
  const uid = '3f3e6b17-d8d9-4f14-b6d9-75e44a9eb55e';
  try {
    // Oversized streamed body without Content-Length
    let cancelled = false;
    globalThis.fetch = async () => {
      let sent = 0;
      const chunk = new Uint8Array(1024 * 1024); // 1 MiB
      const stream = new ReadableStream({
        pull(controller) {
          if (sent >= 20) {
            controller.close();
            return;
          }
          sent += 1;
          controller.enqueue(chunk);
        },
        cancel() {
          cancelled = true;
        },
      });
      return new Response(stream, { status: 200 });
    };

    const bigReq = new Request(`https://holo-paipu.cnabe.stream/api/rec?id=${uid}`);
    const bigResp = await pagesRecOnRequest({ request: bigReq });
    assert.equal(bigResp.status, 413);
    assert.equal(cancelled, true, 'Oversized upstream stream should be cancelled');
    assert.equal(bigResp.headers.get('cache-control'), 'no-store');
    assertCommonSecurityHeaders(bigResp.headers, { expectHsts: true, isApi: true });

    // Valid small response
    const samplePayload = new Uint8Array([1, 2, 3, 4]);
    globalThis.fetch = async () => new Response(samplePayload, { status: 200 });
    const okReq = new Request(`https://holo-paipu.cnabe.stream/api/rec?id=${uid}`);
    const okResp = await pagesRecOnRequest({ request: okReq });
    assert.equal(okResp.status, 200);
    assert.equal(okResp.headers.get('content-type'), 'application/octet-stream');
    assert.equal(okResp.headers.get('cache-control'), 'public, max-age=86400, immutable');
    assertCommonSecurityHeaders(okResp.headers, { expectHsts: true, isApi: true });
    assert.deepEqual(new Uint8Array(await okResp.arrayBuffer()), samplePayload);
  } finally {
    globalThis.fetch = origFetch;
  }
}

// 8. Frontend openExternalUrl allowlist & single-popup check
{
  const originsMatch = appJs.match(/const ALLOWED_EXTERNAL_ORIGINS = new Set\([\s\S]*?\);/);
  const fnMatch = appJs.match(/function isAllowedExternalUrl\(rawUrl\) \{[\s\S]*?function openExternalUrl\(url\) \{[\s\S]*?\n  \}/);
  assert.ok(originsMatch, 'ALLOWED_EXTERNAL_ORIGINS must exist in public/app.js');
  assert.ok(fnMatch, 'isAllowedExternalUrl and openExternalUrl must exist in public/app.js');

  const opened = [];
  let windowOpenCalls = 0;
  const ctx = {
    URL,
    Set,
    window: {
      open() {
        windowOpenCalls += 1;
        return null;
      },
    },
    document: {
      createElement(tag) {
        assert.equal(tag, 'a');
        const anchor = {
          href: '',
          target: '',
          rel: '',
          click() {
            opened.push({ href: this.href, target: this.target, rel: this.rel });
          },
        };
        return anchor;
      },
    },
  };
  const { isAllowedExternalUrl, openExternalUrl } = vm.runInNewContext(
    `(() => { ${originsMatch[0]}\n${fnMatch[0]}; return { isAllowedExternalUrl, openExternalUrl }; })()`,
    ctx
  );

  assert.equal(isAllowedExternalUrl('https://naga.dmv.nico/naga_report/order_form/?show_tab=1'), true);
  assert.equal(isAllowedExternalUrl('https://tenhou.net/6/?tw=0#json=%7B%7D'), true);
  assert.equal(isAllowedExternalUrl('http://tenhou.net/6/'), false);
  assert.equal(isAllowedExternalUrl('javascript:alert(1)'), false);
  assert.equal(isAllowedExternalUrl('https://evil.example/phish'), false);

  assert.equal(openExternalUrl('https://mjai.ekyu.moe/'), true);
  assert.equal(openExternalUrl('https://evil.example/phish'), false);
  assert.equal(openExternalUrl('javascript:alert(1)'), false);
  assert.equal(windowOpenCalls, 0, 'openExternalUrl should not double-open via window.open + anchor');
  assert.equal(opened.length, 1);
  assert.deepEqual(opened[0], {
    href: 'https://mjai.ekyu.moe/',
    target: '_blank',
    rel: 'noopener noreferrer',
  });
}

console.log('ALL security tests PASSED!');
