// "AI remake": a generative image model (Google Gemini, paid per image) redraws
// the photo so the people stay exactly as they are and the clues that give away
// the place are swapped for believable, generic ones in the same mood.
// Each photo is remade once and kept in .cache, so the same photo isn't paid twice.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';

const MODEL = 'gemini-nano-banana-2.1';
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const DIR = '.cache/remakes';

type Clue = { label: string; detail: string };
type Body = { image: string; mediaType: string; width: number; height: number; clues: Clue[]; variant?: number };

const RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9', '1:4', '4:1'] as const;

function nearestRatio(w: number, h: number) {
  const r = Math.log(w / h);
  let best: string = '1:1';
  let d = Infinity;
  for (const s of RATIOS) {
    const [a, b] = s.split(':').map(Number);
    const e = Math.abs(Math.log(a / b) - r);
    if (e < d) [d, best] = [e, s];
  }
  return best;
}

function prompt(clues: Clue[]) {
  const list = clues.length
    ? clues.map((c, i) => `${i + 1}. ${c.label}: ${c.detail}`).join('\n')
    : '(none listed: still make the background generic)';
  return `Edit this photo so the person who took it can post it publicly without strangers being able to work out where it was taken.

Keep every person exactly as they are: the same face, identity, skin tone, hair, body, pose, expression, clothing and accessories, sharp and in focus, in the same position in the frame. Do not blur, smooth, beautify or restyle them.

Replace these location clues with believable, generic alternatives that match the photo's mood, so the place can't be recognised:
${list}

Also make the rest of the background generic: no readable signs, street names, house or route numbers, number plates, logos, landmarks or distinctive buildings. Keep the same kind of setting, time of day, light direction, colour grading and camera feel, so it looks like the same moment in a different, unremarkable place.

The result must look like an untouched, aesthetic phone photo: no blur patches, smudges, seams or AI artefacts. Keep the same framing and aspect ratio.`;
}

function readJson<T>(req: IncomingMessage, limit = 16 * 1024 * 1024): Promise<T> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) reject(new Error('too-large'));
      else chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('bad-json'));
      }
    });
    req.on('error', reject);
  });
}

function send(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

/** Find the first generated image anywhere in the response. */
function findImage(v: unknown): { data: string; mime: string } | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (o.type === 'image' && typeof o.data === 'string') return { data: o.data, mime: String(o.mime_type ?? 'image/png') };
  const inline = (o.inlineData ?? o.inline_data) as Record<string, unknown> | undefined;
  if (inline && typeof inline.data === 'string')
    return { data: inline.data, mime: String(inline.mimeType ?? inline.mime_type ?? 'image/png') };
  for (const k of ['output_image', 'steps', 'content', 'outputs', 'candidates', 'parts']) {
    const x = o[k];
    if (Array.isArray(x)) {
      for (const y of x) {
        const hit = findImage(y);
        if (hit) return hit;
      }
    } else if (x && typeof x === 'object') {
      const hit = k === 'output_image' && typeof (x as Record<string, unknown>).data === 'string'
        ? { data: (x as Record<string, string>).data, mime: (x as Record<string, string>).mime_type ?? 'image/png' }
        : findImage(x);
      if (hit) return hit;
    }
  }
  return null;
}

/** GET → { available }. POST { image, clues, … } → { image, mediaType } */
export async function remake(req: IncomingMessage, res: ServerResponse) {
  const key = process.env.GEMINI_API_KEY;
  if (req.method === 'GET') return send(res, 200, { available: Boolean(key) });
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  if (!key) return send(res, 503, { error: 'not-configured' });

  try {
    const body = await readJson<Body>(req);
    if (!body.image || !/^image\/(jpeg|png|webp)$/.test(body.mediaType)) return send(res, 400, { error: 'bad-input' });
    const clues = (body.clues ?? []).slice(0, 12).map((c) => ({ label: String(c.label).slice(0, 120), detail: String(c.detail).slice(0, 400) }));
    const text = prompt(clues);

    const id = createHash('sha256').update(body.image).update(text).update(String(body.variant ?? 0)).digest('hex').slice(0, 32);
    const file = `${DIR}/${id}.json`;
    if (existsSync(file)) return send(res, 200, JSON.parse(readFileSync(file, 'utf8')));

    const r = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        model: MODEL,
        input: [
          { type: 'text', text },
          { type: 'image', mime_type: body.mediaType, data: body.image },
        ],
        response_format: { type: 'image', mime_type: 'image/jpeg', aspect_ratio: nearestRatio(body.width, body.height), image_size: '2K' },
      }),
    });
    const json = (await r.json().catch(() => null)) as unknown;
    if (!r.ok) {
      const msg = (json as { error?: { message?: string } } | null)?.error?.message ?? r.statusText;
      console.error('[remake] Gemini error', r.status, msg);
      if (r.status === 401 || r.status === 403) return send(res, 503, { error: 'unavailable' });
      if (r.status === 429 && /free tier|limit: 0/i.test(msg)) return send(res, 402, { error: 'billing' });
      if (r.status === 429) return send(res, 429, { error: 'busy' });
      return send(res, 502, { error: 'upstream' });
    }
    const img = findImage(json);
    if (!img) {
      console.error('[remake] no image in response'); // the response itself isn't logged: it may describe the photo
      return send(res, 422, { error: 'no-image' });
    }
    const out = { image: img.data, mediaType: img.mime };
    mkdirSync(DIR, { recursive: true });
    writeFileSync(file, JSON.stringify(out));
    send(res, 200, out);
  } catch (e) {
    console.error('[remake] failed', e instanceof Error ? e.message : e);
    send(res, 500, { error: 'server' });
  }
}
