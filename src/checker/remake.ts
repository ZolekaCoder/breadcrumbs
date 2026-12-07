// "AI remake": asks the server's generative image model to redraw the photo
// with the people unchanged and the location clues swapped for generic ones.
import { useEffect, useRef, useState } from 'react';
import { photoForModel } from './image';
import type { Analysis, Photo } from './types';

export type Remake =
  | { status: 'idle' | 'loading' }
  | { status: 'done'; url: string; blob: Blob; width: number; height: number }
  | { status: 'error'; message: string };

const messages: Record<string, string> = {
  locked: 'This copy of Breadcrumbs is private. Open it with the link you were given.',
  'not-configured': 'The AI remake isn’t set up on this server yet.',
  unavailable: 'The AI remake service turned the request down. Check the API key.',
  busy: 'The AI remake is busy right now. Try again in a minute.',
  'no-image': 'The AI didn’t return a photo this time. Try another version.',
  billing: 'The AI remake needs billing turned on for the Google AI account, so the free spot edits are shown instead.',
};

let available: Promise<boolean> | null = null;
const inflight = new Map<string, Promise<Extract<Remake, { status: 'done' }>>>();
export function remakeAvailable() {
  available ??= fetch('/api/remake')
    .then((r) => r.json() as Promise<{ available: boolean }>)
    .then((d) => d.available)
    .catch(() => false);
  return available;
}

/**
 * Fit the generated image back to the original photo's shape and size, and
 * re-encode it, so the download carries no metadata at all.
 */
async function toOriginalShape(b64: string, mediaType: string, photo: Photo) {
  const img = new Image();
  img.src = `data:${mediaType};base64,${b64}`;
  await img.decode();
  const scale = Math.min(1, 4096 / Math.max(photo.width, photo.height));
  const W = Math.round(photo.width * scale);
  const H = Math.round(photo.height * scale);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  // Cover: the model may pick a slightly different aspect ratio.
  const s = Math.max(W / img.naturalWidth, H / img.naturalHeight);
  const dw = img.naturalWidth * s;
  const dh = img.naturalHeight * s;
  ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/jpeg', 0.93));
  return { blob, url: URL.createObjectURL(blob), width: W, height: H };
}

export function useRemake(photo: Photo, analysis: Analysis, enabled: boolean, variant: number) {
  const [state, setState] = useState<Remake>({ status: 'idle' });
  const done = useRef(new Map<number, Extract<Remake, { status: 'done' }>>());

  useEffect(() => {
    if (!enabled) return;
    const hit = done.current.get(variant);
    if (hit) return setState(hit);
    let cancelled = false;
    setState({ status: 'loading' });
    // One request per photo and version, even if the effect runs twice.
    const key = `${photo.url}|${variant}`;
    let job = inflight.get(key);
    if (!job) {
      job = (async () => {
      const m = await photoForModel(photo);
      const clues = analysis.findings.filter((f) => f.source === 'photo').map((f) => ({ label: f.label, detail: f.detail }));
      const r = await fetch('/api/remake', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...m, clues, variant }),
      });
      const d = (await r.json().catch(() => ({}))) as { image?: string; mediaType?: string; error?: string };
      if (!r.ok || !d.image) throw new Error(d.error ?? 'server');
      const out = await toOriginalShape(d.image, d.mediaType ?? 'image/png', photo);
      return { status: 'done' as const, ...out };
      })();
      inflight.set(key, job);
      job.catch(() => inflight.delete(key));
    }
    job
      .then((result) => {
        done.current.set(variant, result);
        if (!cancelled) setState(result);
      })
      .catch((e: Error) => {
        if (!cancelled) setState({ status: 'error', message: messages[e.message] ?? 'The AI remake didn’t work this time. Try again.' });
      });
    return () => {
      cancelled = true;
    };
  }, [photo, analysis, enabled, variant]);

  return state;
}
