// Repaints erased clues with LaMa, a free, open-source inpainting model
// (Apache-2.0, ONNX export by Carve). The model lives on this server, so people
// using Breadcrumbs never download it. Photos are processed in memory and not kept.
import { createWriteStream, existsSync, mkdirSync, renameSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import * as ort from 'onnxruntime-node';

const MODEL_URL = 'https://huggingface.co/Carve/LaMa-ONNX/resolve/main/lama_fp32.onnx';
const DIR = '.cache/models';
const FILE = `${DIR}/lama_fp32.onnx`;
export const SIZE = 512;
const N = SIZE * SIZE;

let session: ort.InferenceSession | null = null;
let starting: Promise<ort.InferenceSession> | null = null;
let failed = false;

async function download() {
  mkdirSync(DIR, { recursive: true });
  console.log('[repaint] downloading the LaMa model (208 MB, once)…');
  const res = await fetch(MODEL_URL);
  if (!res.ok || !res.body) throw new Error(`model download ${res.status}`);
  await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), createWriteStream(`${FILE}.part`));
  renameSync(`${FILE}.part`, FILE);
}

/** Load the model, downloading it first if this server doesn't have it yet. */
export function warmUp() {
  // Small free hosts (512 MB) can't hold the model: ERASE_MODEL=off skips it, and
  // the app falls back to its quick in-browser edits.
  if (process.env.ERASE_MODEL === 'off') {
    failed = true;
    return Promise.reject(new Error('erase model switched off'));
  }
  starting ??= (async () => {
    if (!existsSync(FILE)) await download();
    const s = await ort.InferenceSession.create(FILE, { graphOptimizationLevel: 'all' });
    session = s;
    failed = false;
    console.log('[repaint] model ready');
    return s;
  })().catch((e) => {
    console.error('[repaint] model failed to load:', e instanceof Error ? e.message : e);
    starting = null;
    failed = true;
    throw e;
  });
  return starting;
}

function readBody(req: IncomingMessage, limit: number) {
  return new Promise<Buffer>((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('too-large'));
        req.destroy();
      } else parts.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
}

/**
 * GET  /api/repaint          → { ready, failed }
 * POST /api/repaint?x0&y0&x1&y1  body: 512×512 RGB bytes; the rectangle (in
 * those pixels) is repainted. Returns 512×512 RGB bytes.
 */
export async function repaint(req: IncomingMessage, res: ServerResponse) {
  if (req.method === 'GET') {
    if (!session && !failed) void warmUp().catch(() => {});
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ready: Boolean(session), failed }));
  }
  if (req.method !== 'POST') {
    res.writeHead(405);
    return res.end();
  }
  try {
    const url = new URL(req.url ?? '', 'http://x');
    const [x0, y0, x1, y1] = ['x0', 'y0', 'x1', 'y1'].map((k) =>
      Math.max(0, Math.min(SIZE, Math.round(Number(url.searchParams.get(k))))),
    );
    const body = await readBody(req, N * 3 + 16);
    if (body.length !== N * 3 || !(x1 > x0 && y1 > y0)) {
      res.writeHead(400);
      return res.end('bad input');
    }
    const s = session ?? (await warmUp());

    const image = new Float32Array(3 * N);
    for (let i = 0; i < N; i++) {
      image[i] = body[i * 3] / 255;
      image[N + i] = body[i * 3 + 1] / 255;
      image[2 * N + i] = body[i * 3 + 2] / 255;
    }
    const mask = new Float32Array(N);
    for (let y = y0; y < y1; y++) mask.fill(1, y * SIZE + x0, y * SIZE + x1);

    const out = await s.run({
      image: new ort.Tensor('float32', image, [1, 3, SIZE, SIZE]),
      mask: new ort.Tensor('float32', mask, [1, 1, SIZE, SIZE]),
    });
    const data = out[s.outputNames[0]].data as Float32Array;
    const rgb = Buffer.alloc(N * 3);
    for (let i = 0; i < N; i++) {
      rgb[i * 3] = Math.max(0, Math.min(255, data[i]));
      rgb[i * 3 + 1] = Math.max(0, Math.min(255, data[N + i]));
      rgb[i * 3 + 2] = Math.max(0, Math.min(255, data[2 * N + i]));
    }
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(rgb);
  } catch (e) {
    console.error('[repaint]', e instanceof Error ? e.message : e);
    if (!res.headersSent) res.writeHead(503);
    res.end();
  }
}
