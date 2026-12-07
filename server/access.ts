// Access control for a hosted copy of Breadcrumbs. Every check is billed to the
// owner's Anthropic (and Gemini) account, so a public deployment must not be
// usable by anyone who finds the address.
//
// When ACCESS_CODE is set (it is not set for local development):
// - visiting /unlock?code=<ACCESS_CODE> stores a cookie and opens the checker
//   (the browser extension sends the code in an x-breadcrumbs-code header instead);
// - /api/* answers 401 { error: 'locked' } without that cookie;
// - each visitor gets at most RATE_LIMIT requests an hour.
// The built-in Pilates example needs no API calls, so it works without the code.
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Connect } from 'vite';

const COOKIE = 'bc_access';
const RATE_LIMIT = 60;
const HOUR = 60 * 60 * 1000;

const token = (code: string) => createHash('sha256').update(`breadcrumbs:${code}`).digest('hex');

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function cookie(header: string | undefined, name: string) {
  for (const part of (header ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return '';
}

const hits = new Map<string, number[]>();
function overLimit(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < HOUR);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > RATE_LIMIT;
}

export function mountAccess(middlewares: Connect.Server) {
  const code = process.env.ACCESS_CODE?.trim();
  if (!code) return; // local development: no gate
  const expected = token(code);

  middlewares.use('/unlock', (req, res) => {
    const given = new URL(req.url ?? '', 'http://x').searchParams.get('code') ?? '';
    if (!same(token(given), expected)) {
      res.statusCode = 403;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.end('That access code isn’t right. Check the link you were given.');
    }
    res.statusCode = 302;
    res.setHeader('Set-Cookie', `${COOKIE}=${expected}; Path=/; Max-Age=${30 * 24 * 3600}; HttpOnly; Secure; SameSite=Lax`);
    res.setHeader('Location', '/check');
    res.end();
  });

  middlewares.use('/api', (req, res, next) => {
    const send = (status: number, error: string) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error }));
    };
    // The web app sends the cookie from /unlock; the browser extension sends the code itself.
    const header = String(req.headers['x-breadcrumbs-code'] ?? '');
    const ok = same(cookie(req.headers.cookie, COOKIE), expected) || (header !== '' && same(token(header), expected));
    if (!ok) return send(401, 'locked');
    const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
    if (req.method === 'POST' && overLimit(ip)) return send(429, 'busy');
    next();
  });
}
