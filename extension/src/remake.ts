// "Make a safer photo": asks the Breadcrumbs service to redraw the checked photo
// with the people unchanged and the photo's clues swapped for generic ones.
// Like a check, each safer photo is bound to the exact check (and so the exact
// draft) it was made for; answers that arrive late, for anything else, are dropped.
// Nothing here touches Instagram's draft: the person downloads the photo and
// chooses whether to use it.
import { encode, type Result } from './check';

export type RemakeState =
  | { status: 'idle' }
  | { status: 'making'; key: string; variant: number }
  | { status: 'done'; key: string; variant: number; url: string }
  | { status: 'error'; key: string; variant: number; message: string };

const errorText: Record<string, string> = {
  locked: 'The online Breadcrumbs service needs its access code. Right-click the Breadcrumbs toolbar button, choose Options, and add it.',
  'not-configured': 'Safer photos aren’t set up on the Breadcrumbs service yet (it needs a Google AI key).',
  unavailable: 'The image service turned the request down. Check the Google AI key on the Breadcrumbs service.',
  billing: 'Safer photos need billing turned on for the Google AI account.',
  busy: 'The image service is busy right now. Try again in a minute.',
  'no-image': 'The image service didn’t return a photo this time. Try again.',
  offline: 'Breadcrumbs couldn’t reach its checking service. Is it running? Try again in a moment.',
  timeout: 'Making the photo took too long. Try again.',
  reloaded: 'Breadcrumbs was just updated. Refresh this Instagram tab, then try again.',
};

function fromBase64(b64: string, type: string) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

/**
 * Fit the new image back to the original photo's shape and size, and re-encode
 * it, so the download carries no hidden data at all.
 */
async function toOriginalShape(generated: Blob, width: number, height: number) {
  const bmp = await createImageBitmap(generated);
  const scale = Math.min(1, 4096 / Math.max(width, height));
  const W = Math.round(width * scale);
  const H = Math.round(height * scale);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  // Cover: the model may pick a slightly different aspect ratio.
  const s = Math.max(W / bmp.width, H / bmp.height);
  const dw = bmp.width * s;
  const dh = bmp.height * s;
  ctx.drawImage(bmp, (W - dw) / 2, (H - dh) / 2, dw, dh);
  bmp.close();
  return new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/jpeg', 0.93));
}

export function createRemaker(onState: (s: RemakeState) => void) {
  let state: RemakeState = { status: 'idle' };
  let latest = 0;
  const set = (s: RemakeState) => {
    if (state.status === 'done' && (s.status !== 'done' || s.url !== state.url)) URL.revokeObjectURL(state.url);
    state = s;
    onState(s);
  };

  return {
    get state() {
      return state;
    },
    /** Make a safer version of the photo in this check. `variant` > 0 asks for a different take. */
    async run(r: Result, variant: number) {
      const id = ++latest;
      const key = r.key;
      set({ status: 'making', key, variant });
      let res: { ok: boolean; data?: { image?: string; mediaType?: string }; error?: string };
      try {
        const body = {
          ...(await encode(r.photo.blob)),
          clues: r.clues.filter((c) => c.source === 'photo').map((c) => ({ label: c.label, detail: c.detail })),
          variant,
        };
        res = await chrome.runtime.sendMessage({ type: 'remake', body });
      } catch (e) {
        const msg = e instanceof Error ? e.message : '';
        res = { ok: false, error: /context invalidated|receiving end does not exist/i.test(msg) ? 'reloaded' : 'offline' };
      }
      if (id !== latest) return; // superseded, or the check it belonged to is gone
      if (!res?.ok || !res.data?.image) {
        return set({ status: 'error', key, variant, message: errorText[res?.error ?? ''] ?? 'Making a safer photo didn’t work this time. Try again.' });
      }
      try {
        const blob = await toOriginalShape(fromBase64(res.data.image, res.data.mediaType ?? 'image/jpeg'), r.photo.width, r.photo.height);
        if (id !== latest) return;
        set({ status: 'done', key, variant, url: URL.createObjectURL(blob) });
      } catch {
        if (id === latest) set({ status: 'error', key, variant, message: errorText['no-image'] });
      }
    },
    /** Forget the safer photo, e.g. when a new check starts. Late answers are dropped. */
    reset() {
      latest++;
      if (state.status !== 'idle') set({ status: 'idle' });
    },
  };
}
