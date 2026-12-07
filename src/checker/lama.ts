// The AI repainter (LaMa) runs on our server, so nothing big is downloaded here.
import { useSyncExternalStore } from 'react';

export type LamaState = { status: 'unknown' | 'preparing' | 'ready' | 'error' };

export const SIZE = 512;

let state: LamaState = { status: 'unknown' };
const listeners = new Set<() => void>();
const set = (s: LamaState) => {
  if (s.status === state.status) return;
  state = s;
  listeners.forEach((l) => l());
};

let polling = false;

/** Ask the server whether the repainter is ready; keep asking while it starts up. */
export async function checkReady() {
  if (polling || state.status === 'ready') return;
  polling = true;
  try {
    for (let i = 0; i < 120; i++) {
      const r = await fetch('/api/repaint').then((x) => x.json() as Promise<{ ready: boolean; failed: boolean }>);
      if (r.ready) return set({ status: 'ready' });
      if (r.failed) return set({ status: 'error' });
      set({ status: 'preparing' });
      await new Promise((res) => setTimeout(res, 2000));
    }
    set({ status: 'error' });
  } catch {
    set({ status: 'error' });
  } finally {
    polling = false;
  }
}

export function lamaReady() {
  return state.status === 'ready';
}

export function useLama() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/** Repaint a rectangle of a 512×512 RGB image. Returns 512×512 RGB. */
export async function run(rgb: Uint8Array<ArrayBuffer>, rect: { x0: number; y0: number; x1: number; y1: number }) {
  const q = new URLSearchParams(Object.entries(rect).map(([k, v]) => [k, String(v)]));
  const res = await fetch(`/api/repaint?${q}`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: rgb,
  });
  if (!res.ok) throw new Error(`repaint ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}
