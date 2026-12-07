import type { Box, Finding, Photo } from './types';
import { lamaReady, run as runLama, SIZE as LAMA } from './lama';

export type Method = 'erase' | 'blur' | 'crop';

export type PhotoEdit = {
  findingId: string;
  /** The clue's number in step 1. */
  n: number;
  label: string;
  box: Box;
  method: Method;
  on: boolean;
  /** Crop only makes sense for clues near an edge of the photo. */
  canCrop: boolean;
};

type Side = 'left' | 'right' | 'top' | 'bottom';

/** Which edge of the photo a clue is closest to, and how far away it is. */
function nearestEdge(b: Box): { side: Side; dist: number } {
  const d: [Side, number][] = [
    ['left', b.x],
    ['right', 1 - (b.x + b.w)],
    ['top', b.y],
    ['bottom', 1 - (b.y + b.h)],
  ];
  d.sort((a, z) => a[1] - z[1]);
  return { side: d[0][0], dist: d[0][1] };
}

function croppable(b: Box) {
  const { side, dist } = nearestEdge(b);
  const kept = side === 'left' ? 1 - (b.x + b.w) : side === 'right' ? b.x : side === 'top' ? 1 - (b.y + b.h) : b.y;
  // Never trim more than a fifth of the photo: it has to stay worth posting.
  return dist < 0.1 && kept > 0.8;
}

export function defaultEdits(findings: Finding[], preset?: Record<string, Method>): PhotoEdit[] {
  return findings.flatMap((f, i) => {
    if (f.source !== 'photo' || !f.box) return [];
    const canCrop = croppable(f.box);
    const method = preset?.[f.id] ?? 'erase';
    return [{ findingId: f.id, n: i + 1, label: f.label, box: f.box, method, on: true, canCrop }];
  });
}

export type Crop = { x0: number; y0: number; x1: number; y1: number };

/** The part of the photo that remains after every crop edit. */
export function cropFor(edits: PhotoEdit[]): Crop {
  const c = { x0: 0, y0: 0, x1: 1, y1: 1 };
  const pad = 0.012;
  for (const e of edits) {
    if (!e.on || e.method !== 'crop') continue;
    const b = e.box;
    const { side } = nearestEdge(b);
    if (side === 'left') c.x0 = Math.max(c.x0, b.x + b.w + pad);
    if (side === 'right') c.x1 = Math.min(c.x1, b.x - pad);
    if (side === 'top') c.y0 = Math.max(c.y0, b.y + b.h + pad);
    if (side === 'bottom') c.y1 = Math.min(c.y1, b.y - pad);
  }
  return c;
}

export function cropSide(e: PhotoEdit): Side {
  return nearestEdge(e.box).side;
}

/** A clue's box in the cropped photo, or null if the crop removed it. */
export function mapBox(b: Box, c: Crop): Box | null {
  const w = c.x1 - c.x0;
  const h = c.y1 - c.y0;
  const x = (b.x - c.x0) / w;
  const y = (b.y - c.y0) / h;
  const bw = b.w / w;
  const bh = b.h / h;
  if (x + bw <= 0 || y + bh <= 0 || x >= 1 || y >= 1) return null;
  const cx = Math.max(0, x);
  const cy = Math.max(0, y);
  return { x: cx, y: cy, w: Math.min(1, x + bw) - cx, h: Math.min(1, y + bh) - cy };
}

const MAX_EDGE = 4096;

function load(url: string) {
  const img = new Image();
  img.src = url;
  return img.decode().then(() => img);
}

type Rect = { x: number; y: number; w: number; h: number };

/** Alpha for blending an edit back in: solid over the clue, fading out around it. */
function featherAlpha(px: number, py: number, r: Rect, feather: number) {
  const dx = Math.max(r.x - px, 0, px - (r.x + r.w));
  const dy = Math.max(r.y - py, 0, py - (r.y + r.h));
  const d = Math.hypot(dx, dy);
  if (d <= 0) return 1;
  if (d >= feather) return 0;
  const t = 1 - d / feather;
  return t * t * (3 - 2 * t);
}

/** Paste `filled` over the region of `ctx`, blended with a soft edge. */
function blendBack(ctx: CanvasRenderingContext2D, filled: HTMLCanvasElement, region: Rect, clue: Rect, feather: number) {
  const orig = ctx.getImageData(region.x, region.y, region.w, region.h);
  const fill = filled.getContext('2d')!.getImageData(0, 0, region.w, region.h);
  const o = orig.data;
  const f = fill.data;
  const local = { x: clue.x - region.x, y: clue.y - region.y, w: clue.w, h: clue.h };
  for (let y = 0; y < region.h; y++) {
    for (let x = 0; x < region.w; x++) {
      const a = featherAlpha(x + 0.5, y + 0.5, local, feather);
      if (!a) continue;
      const i = (y * region.w + x) * 4;
      for (let k = 0; k < 3; k++) o[i + k] = o[i + k] * (1 - a) + f[i + k] * a;
    }
  }
  ctx.putImageData(orig, region.x, region.y);
}

/**
 * Erase a clue by filling it in from the pixels around it: each pixel takes a
 * blend of the nearest untouched pixels in four directions, then the fill is
 * smoothed and given grain to match the photo. Done at a working size for
 * speed, then blended back with a soft edge.
 */
function erase(ctx: CanvasRenderingContext2D, W: number, H: number, clue: Rect) {
  const m = Math.max(10, Math.round(Math.max(clue.w, clue.h) * 0.22));
  const region = {
    x: Math.max(0, clue.x - m),
    y: Math.max(0, clue.y - m),
    w: 0,
    h: 0,
  };
  region.w = Math.min(W, clue.x + clue.w + m) - region.x;
  region.h = Math.min(H, clue.y + clue.h + m) - region.y;

  const s = Math.min(1, 320 / Math.max(region.w, region.h));
  const ww = Math.max(4, Math.round(region.w * s));
  const wh = Math.max(4, Math.round(region.h * s));
  const work = document.createElement('canvas');
  work.width = ww;
  work.height = wh;
  const w = work.getContext('2d', { willReadFrequently: true })!;
  w.imageSmoothingQuality = 'high';
  w.drawImage(ctx.canvas, region.x, region.y, region.w, region.h, 0, 0, ww, wh);
  const img = w.getImageData(0, 0, ww, wh);
  const d = img.data;

  // The clue, in working pixels, grown a touch so its edges don't survive.
  const mx0 = Math.max(0, Math.floor((clue.x - region.x) * s) - 1);
  const my0 = Math.max(0, Math.floor((clue.y - region.y) * s) - 1);
  const mx1 = Math.min(ww, Math.ceil((clue.x + clue.w - region.x) * s) + 1);
  const my1 = Math.min(wh, Math.ceil((clue.y + clue.h - region.y) * s) + 1);
  const inMask = (x: number, y: number) => x >= mx0 && x < mx1 && y >= my0 && y < my1;

  // How grainy the surroundings are, so the fill can match.
  let diff = 0;
  let count = 0;
  for (let y = 1; y < wh - 1; y++) {
    for (let x = 1; x < ww - 1; x++) {
      if (inMask(x, y) || inMask(x + 1, y)) continue;
      const i = (y * ww + x) * 4;
      diff += Math.abs(d[i] - d[i + 4]) + Math.abs(d[i + 1] - d[i + 5]) + Math.abs(d[i + 2] - d[i + 6]);
      count += 3;
    }
  }
  const grain = Math.min(16, Math.max(3, (count ? diff / count : 6) * 1.1));

  const src = new Uint8ClampedArray(d);
  for (let y = my0; y < my1; y++) {
    for (let x = mx0; x < mx1; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let wsum = 0;
      const rays: [number, number, number][] = [
        [mx0 - 1, y, x - (mx0 - 1)],
        [mx1, y, mx1 - x],
        [x, my0 - 1, y - (my0 - 1)],
        [x, my1, my1 - y],
      ];
      for (const [sx, sy, n] of rays) {
        if (sx < 0 || sy < 0 || sx >= ww || sy >= wh) continue;
        const j = (sy * ww + sx) * 4;
        const wt = 1 / (n * n);
        r += src[j] * wt;
        g += src[j + 1] * wt;
        b += src[j + 2] * wt;
        wsum += wt;
      }
      if (!wsum) continue;
      const i = (y * ww + x) * 4;
      d[i] = r / wsum;
      d[i + 1] = g / wsum;
      d[i + 2] = b / wsum;
    }
  }
  for (let it = 0; it < 40; it++) {
    for (let y = Math.max(1, my0); y < Math.min(wh - 1, my1); y++) {
      for (let x = Math.max(1, mx0); x < Math.min(ww - 1, mx1); x++) {
        const i = (y * ww + x) * 4;
        for (let k = 0; k < 3; k++) {
          d[i + k] = (d[i - 4 + k] + d[i + 4 + k] + d[i - ww * 4 + k] + d[i + ww * 4 + k]) / 4;
        }
      }
    }
  }
  w.putImageData(img, 0, 0);

  // Back to full size, with fine grain so it reads as part of the photo.
  const full = document.createElement('canvas');
  full.width = region.w;
  full.height = region.h;
  const f = full.getContext('2d', { willReadFrequently: true })!;
  f.imageSmoothingQuality = 'high';
  f.drawImage(work, 0, 0, region.w, region.h);
  const fi = f.getImageData(0, 0, region.w, region.h);
  const fd = fi.data;
  for (let i = 0; i < fd.length; i += 4) {
    const n = (Math.random() - 0.5) * grain;
    fd[i] += n;
    fd[i + 1] += n;
    fd[i + 2] += n;
  }
  f.putImageData(fi, 0, 0);
  blendBack(ctx, full, region, clue, m * 0.6);
}

/** A soft blur that fades into the photo, strong enough that text can't be read. */
function softBlur(ctx: CanvasRenderingContext2D, W: number, H: number, clue: Rect) {
  const m = Math.max(8, Math.round(Math.max(clue.w, clue.h) * 0.18));
  const region = { x: Math.max(0, clue.x - m), y: Math.max(0, clue.y - m), w: 0, h: 0 };
  region.w = Math.min(W, clue.x + clue.w + m) - region.x;
  region.h = Math.min(H, clue.y + clue.h + m) - region.y;
  const k = Math.max(6, Math.min(clue.w, clue.h) / 6);
  const tiny = document.createElement('canvas');
  tiny.width = Math.max(2, Math.round(region.w / k));
  tiny.height = Math.max(2, Math.round(region.h / k));
  const t = tiny.getContext('2d')!;
  t.imageSmoothingQuality = 'high';
  t.drawImage(ctx.canvas, region.x, region.y, region.w, region.h, 0, 0, tiny.width, tiny.height);
  const mid = document.createElement('canvas');
  mid.width = Math.max(4, Math.round(region.w / 3));
  mid.height = Math.max(4, Math.round(region.h / 3));
  const mm = mid.getContext('2d')!;
  mm.imageSmoothingQuality = 'high';
  mm.drawImage(tiny, 0, 0, mid.width, mid.height);
  const full = document.createElement('canvas');
  full.width = region.w;
  full.height = region.h;
  const f = full.getContext('2d', { willReadFrequently: true })!;
  f.imageSmoothingQuality = 'high';
  f.drawImage(mid, 0, 0, region.w, region.h);
  blendBack(ctx, full, region, clue, m * 0.9);
}

const repaints = new Map<string, ImageData>();

/**
 * Repaint a clue with LaMa, on our server: a window around the clue is scaled
 * to the model's 512 × 512 input, the clue (plus a small margin) is masked, and
 * the model paints what would plausibly be there. Only the masked area is
 * blended back, so the rest of the photo keeps its full detail.
 */
async function repaint(ctx: CanvasRenderingContext2D, W: number, H: number, clue: Rect, key: string) {
  const pad = Math.max(4, Math.round(Math.max(clue.w, clue.h) * 0.08));
  const hole = {
    x: Math.max(0, clue.x - pad),
    y: Math.max(0, clue.y - pad),
    w: Math.min(W, clue.x + clue.w + pad) - Math.max(0, clue.x - pad),
    h: Math.min(H, clue.y + clue.h + pad) - Math.max(0, clue.y - pad),
  };
  const side = Math.round(Math.max(hole.w, hole.h) * 2.4);
  const rw = Math.min(W, Math.max(side, 192));
  const rh = Math.min(H, Math.max(side, 192));
  const region = {
    x: Math.round(Math.min(Math.max(0, hole.x + hole.w / 2 - rw / 2), W - rw)),
    y: Math.round(Math.min(Math.max(0, hole.y + hole.h / 2 - rh / 2), H - rh)),
    w: rw,
    h: rh,
  };

  let patch = repaints.get(key);
  if (!patch) {
    const src = document.createElement('canvas');
    src.width = src.height = LAMA;
    const sctx = src.getContext('2d', { willReadFrequently: true })!;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(ctx.canvas, region.x, region.y, region.w, region.h, 0, 0, LAMA, LAMA);
    const px = sctx.getImageData(0, 0, LAMA, LAMA).data;
    const N = LAMA * LAMA;
    const rgb = new Uint8Array(3 * N);
    for (let i = 0; i < N; i++) {
      rgb[i * 3] = px[i * 4];
      rgb[i * 3 + 1] = px[i * 4 + 1];
      rgb[i * 3 + 2] = px[i * 4 + 2];
    }
    const sx = LAMA / region.w;
    const sy = LAMA / region.h;
    const rect = {
      x0: Math.max(0, Math.floor((hole.x - region.x) * sx)),
      y0: Math.max(0, Math.floor((hole.y - region.y) * sy)),
      x1: Math.min(LAMA, Math.ceil((hole.x + hole.w - region.x) * sx)),
      y1: Math.min(LAMA, Math.ceil((hole.y + hole.h - region.y) * sy)),
    };

    const out = await runLama(rgb, rect);
    const rgba = new ImageData(LAMA, LAMA);
    for (let i = 0; i < N; i++) {
      rgba.data[i * 4] = out[i * 3];
      rgba.data[i * 4 + 1] = out[i * 3 + 1];
      rgba.data[i * 4 + 2] = out[i * 3 + 2];
      rgba.data[i * 4 + 3] = 255;
    }
    src.getContext('2d')!.putImageData(rgba, 0, 0);
    const back = document.createElement('canvas');
    back.width = region.w;
    back.height = region.h;
    const bctx = back.getContext('2d', { willReadFrequently: true })!;
    bctx.imageSmoothingQuality = 'high';
    bctx.drawImage(src, 0, 0, region.w, region.h);
    patch = bctx.getImageData(0, 0, region.w, region.h);
    repaints.set(key, patch);
  }
  const filled = document.createElement('canvas');
  filled.width = region.w;
  filled.height = region.h;
  filled.getContext('2d')!.putImageData(patch, 0, 0);
  blendBack(ctx, filled, region, hole, Math.max(3, Math.round(pad * 0.75)));
}

/**
 * Draw the safer photo. Erase and blur are applied at full size, then the crop.
 * The result is re-encoded from a canvas, so it carries no capture time, GPS or
 * any other metadata from the original file.
 */
export async function renderSafer(photo: Photo, edits: PhotoEdit[], useModel = lamaReady()) {
  const img = await load(photo.url);
  const scale = Math.min(1, MAX_EDGE / Math.max(photo.width, photo.height));
  const W = Math.round(photo.width * scale);
  const H = Math.round(photo.height * scale);

  const full = document.createElement('canvas');
  full.width = W;
  full.height = H;
  const ctx = full.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, W, H);

  for (const e of edits) {
    if (!e.on || e.method === 'crop') continue;
    const clue = {
      x: Math.round(e.box.x * W),
      y: Math.round(e.box.y * H),
      w: Math.max(2, Math.round(e.box.w * W)),
      h: Math.max(2, Math.round(e.box.h * H)),
    };
    if (e.method === 'erase') {
      const key = `${photo.url}|${W}|${e.box.x},${e.box.y},${e.box.w},${e.box.h}`;
      let done = false;
      if (useModel) {
        try {
          await repaint(ctx, W, H, clue, key);
          done = true;
        } catch (err) {
          console.warn('Repaint failed, using the quick fill', err);
        }
      }
      if (!done) erase(ctx, W, H, clue);
    }
    else softBlur(ctx, W, H, clue);
  }

  const c = cropFor(edits);
  const cx = Math.round(c.x0 * W);
  const cy = Math.round(c.y0 * H);
  const cw = Math.max(1, Math.round((c.x1 - c.x0) * W));
  const ch = Math.max(1, Math.round((c.y1 - c.y0) * H));
  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  out.getContext('2d')!.drawImage(full, cx, cy, cw, ch, 0, 0, cw, ch);

  const blob = await new Promise<Blob>((resolve, reject) =>
    out.toBlob((b) => (b ? resolve(b) : reject(new Error('encode'))), 'image/jpeg', 0.92),
  );
  return { blob, url: URL.createObjectURL(blob), width: cw, height: ch, crop: c, repainted: useModel };
}

/** Without a rewritten caption from the check, leave out the flagged phrases. */
export function trimCaption(caption: string, findings: Finding[]) {
  let out = caption;
  for (const f of findings) {
    if (!f.phrase) continue;
    const i = out.toLowerCase().indexOf(f.phrase.toLowerCase());
    if (i >= 0) out = out.slice(0, i) + out.slice(i + f.phrase.length);
  }
  return out
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([!?.,])/g, '$1')
    .replace(/^[\s,.!?-]+/, '')
    .trim();
}

/** The phrases a caption rewrite left out. */
export function removedPhrases(original: string, safer: string, findings: Finding[]) {
  const s = safer.toLowerCase();
  return findings.filter((f) => f.phrase && original.toLowerCase().includes(f.phrase.toLowerCase()) && !s.includes(f.phrase.toLowerCase()));
}
