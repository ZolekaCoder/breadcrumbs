// Runs a check on the current draft and keeps each result bound to the exact
// draft it was made for. A draft is identified by the SHA-256 of the photo's
// bytes plus the caption text; a result is only "current" while both match.
import { fitForModel } from '../../src/checker/fit';
import type { Draft } from './composer';

export type Box = { x: number; y: number; w: number; h: number };
export type Clue = {
  id: string;
  source: 'photo' | 'caption';
  label: string;
  detail: string;
  fix?: string;
  box?: Box;
  phrase?: string;
};

export type Result = {
  /** The draft this result belongs to. */
  key: string;
  clues: Clue[];
  saferCaption: string | null;
  /** What was checked: a private copy of the photo and the caption as it was. */
  photoUrl: string;
  photo: { blob: Blob; width: number; height: number };
  caption: string;
};

export type CheckState =
  | { status: 'idle' }
  | { status: 'checking'; key: string }
  | { status: 'done'; result: Result }
  | { status: 'error'; key: string; message: string };

export const draftKey = (d: Draft) => (d.photo ? `${d.photo.hash}|${d.caption}` : null);

const errorText: Record<string, string> = {
  locked: 'The online Breadcrumbs service needs its access code. Right-click the Breadcrumbs toolbar button, choose Options, and add it.',
  offline: 'Breadcrumbs couldn’t reach its checking service. If it runs on this computer, is it running? If it’s online, it may be waking up: try again in a minute.',
  timeout: 'The check took too long. If the service is online it may have been asleep: try again now.',
  busy: 'The checking service is busy right now. Try again in a minute.',
  unavailable: 'The checking service isn’t available right now.',
  declined: 'This photo couldn’t be checked.',
  'bad-image': 'This photo couldn’t be read. Try a JPEG or PNG.',
  billing: 'The checking service has run out of credits. Top up the Anthropic account, then try again.',
  reloaded: 'Breadcrumbs was just updated. Refresh this Instagram tab (your draft will need to be started again), then check again.',
  upstream: 'The checking service had a problem reaching Claude. Try again in a moment.',
};

export async function encode(blob: Blob) {
  const bmp = await createImageBitmap(blob);
  const { w, h } = fitForModel(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  // Re-encoding from a canvas drops the file's hidden data (time, GPS).
  return { image: c.toDataURL('image/jpeg', 0.88).split(',')[1], mediaType: 'image/jpeg', width: w, height: h };
}

export function createChecker(onState: (s: CheckState) => void) {
  let state: CheckState = { status: 'idle' };
  let latest = 0;
  const set = (s: CheckState) => {
    if (state.status === 'done' && (s.status !== 'done' || s.result !== state.result)) URL.revokeObjectURL(state.result.photoUrl);
    state = s;
    onState(s);
  };

  return {
    get state() {
      return state;
    },
    /** Check this draft. Any check still running is superseded: its answer is dropped. */
    async run(d: Draft) {
      const key = draftKey(d);
      if (!key || !d.photo) return;
      const id = ++latest;
      const photo = d.photo.blob;
      const { width, height } = d.photo;
      const caption = d.caption;
      set({ status: 'checking', key });
      let res: { ok: boolean; data?: { findings: Clue[]; saferCaption?: string | null }; error?: string };
      let body;
      try {
        body = { ...(await encode(photo)), caption };
      } catch {
        if (id === latest) set({ status: 'error', key, message: errorText['bad-image'] });
        return;
      }
      try {
        res = await chrome.runtime.sendMessage({ type: 'analyze', body });
      } catch (e) {
        // After the extension is reloaded, scripts already in the tab lose their connection to it.
        const msg = e instanceof Error ? e.message : '';
        res = { ok: false, error: /context invalidated|receiving end does not exist/i.test(msg) ? 'reloaded' : 'offline' };
      }
      if (id !== latest) return; // a newer check started; this answer belongs to an older draft
      if (!res?.ok || !res.data) {
        return set({ status: 'error', key, message: errorText[res?.error ?? ''] ?? 'The check didn’t work this time. Try again.' });
      }
      const safer = res.data.saferCaption?.trim() || null;
      set({
        status: 'done',
        result: {
          key,
          clues: res.data.findings ?? [],
          saferCaption: caption.trim() && safer && safer !== caption.trim() ? safer : null,
          photoUrl: URL.createObjectURL(photo),
          photo: { blob: photo, width, height },
          caption,
        },
      });
    },
    /** Forget everything, e.g. when the composer closes. Late answers are dropped. */
    reset() {
      latest++;
      set({ status: 'idle' });
    },
  };
}
