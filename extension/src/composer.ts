// Finds Instagram's new-post composer and reads only the draft inside it: the
// photo the user selected and the caption they are typing. Nothing else on the
// page (feed, profiles, DMs, published posts) is read.

export type Scope = 'photo' | 'carousel' | 'video' | 'unsupported';

export type DraftPhoto = {
  /** The file the user picked; kept in memory only. */
  blob: Blob;
  /** For showing in the panel. Revoked when the photo is replaced. */
  url: string;
  width: number;
  height: number;
  /** SHA-256 of the bytes: identifies this exact photo. */
  hash: string;
  via: 'file-picker' | 'drop' | 'composer-image' | 'manual';
};

export type Draft = {
  /** Is the composer open right now? */
  open: boolean;
  photo: DraftPhoto | null;
  scope: Scope | null;
  /** The caption being checked: Instagram's, or the one typed into the panel. */
  caption: string;
  /** Has Instagram's caption box been seen? It appears on the composer's last step. */
  captionFound: boolean;
  /** A caption typed or pasted into the panel, used until Instagram's caption box is found. */
  typedCaption: string;
  /** Opened from the toolbar, without relying on Instagram's composer being detected. */
  manual: boolean;
};

const DIALOG = '[role="dialog"]';

/** Instagram's composer file input accepts both photos and videos; other inputs (profile photo) don't. */
function isComposerInput(el: EventTarget | null): el is HTMLInputElement {
  if (!(el instanceof HTMLInputElement) || el.type !== 'file') return false;
  if (location.pathname.startsWith('/direct')) return false;
  const accept = el.accept.toLowerCase();
  return accept.includes('image') && accept.includes('video') && Boolean(el.closest(DIALOG) ?? el.form?.closest(DIALOG));
}

/** The last dialog recognised as the composer. Kept while it stays on the page, since later steps may lose the cues. */
let known: HTMLElement | null = null;

/** The dialog that holds the composer, if it's open. */
export function composerDialog(): HTMLElement | null {
  if (location.pathname.startsWith('/direct')) return null;
  if (known?.isConnected && known.matches(DIALOG)) return known;
  known = null;
  for (const d of document.querySelectorAll<HTMLElement>(DIALOG)) {
    if (d.closest('#breadcrumbs-root')) continue;
    if (
      [...d.querySelectorAll('input[type="file"]')].some((i) => isComposerInput(i)) ||
      captionBox(d) ||
      d.querySelector('img[src^="blob:"], [style*="blob:"]')
    ) {
      known = d;
      return d;
    }
  }
  return null;
}

export function captionBox(root: ParentNode | null = composerDialog()): HTMLElement | null {
  if (!root) return null;
  return root.querySelector<HTMLElement>('[contenteditable="true"][role="textbox"], div[contenteditable="true"][aria-label]');
}

function readCaption(box: HTMLElement) {
  // innerText keeps line breaks the way Instagram will post them.
  return (box.innerText ?? box.textContent ?? '').replace(/​/g, '').replace(/\n{3,}/g, '\n\n').trim();
}

async function sha256(blob: Blob) {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function toDraftPhoto(blob: Blob, via: DraftPhoto['via']): Promise<DraftPhoto> {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('unreadable');
  }
  return { blob, url, width: img.naturalWidth, height: img.naturalHeight, hash: await sha256(blob), via };
}

function scopeOf(files: File[]): Scope {
  if (files.length > 1) return 'carousel';
  const f = files[0];
  if (f.type.startsWith('video/')) return 'video';
  if (f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|avif)$/i.test(f.name)) return 'photo';
  return 'unsupported';
}

/**
 * Last resort when the file wasn't seen being picked: read the photo Instagram
 * is showing in the composer (a blob: image it made from the user's file).
 */
export async function photoFromComposer(dialog: HTMLElement): Promise<Blob | null> {
  const imgs = [...dialog.querySelectorAll<HTMLImageElement>('img[src^="blob:"]')].sort(
    (a, b) => b.naturalWidth * b.naturalHeight - a.naturalWidth * a.naturalHeight,
  );
  for (const img of imgs) {
    try {
      const r = await fetch(img.src);
      if (r.ok) return await r.blob();
    } catch {
      /* try the next one */
    }
  }
  for (const el of dialog.querySelectorAll<HTMLElement>('[style*="blob:"]')) {
    const m = /url\(["']?(blob:[^"')]+)/.exec(el.style.backgroundImage);
    if (!m) continue;
    try {
      const r = await fetch(m[1]);
      if (r.ok) return await r.blob();
    } catch {
      /* keep looking */
    }
  }
  return null;
}

type Listener = (d: Draft, change: 'photo' | 'caption' | 'open' | 'closed' | 'scope') => void;

/** Watches the composer and keeps the current draft up to date. */
export function watchComposer(onChange: Listener) {
  const draft: Draft = { open: false, photo: null, scope: null, caption: '', captionFound: false, typedCaption: '', manual: false };
  let igCaption = '';
  const effectiveCaption = () => (draft.captionFound ? igCaption : draft.typedCaption.trim());
  const updateCaption = () => {
    const next = effectiveCaption();
    if (next === draft.caption) return;
    draft.caption = next;
    onChange(draft, 'caption');
  };
  let pickId = 0;
  let closeTimer = 0;

  const setPhoto = (p: DraftPhoto | null) => {
    if (draft.photo) URL.revokeObjectURL(draft.photo.url);
    draft.photo = p;
    onChange(draft, 'photo');
  };

  const takeFiles = async (files: File[], via: DraftPhoto['via']) => {
    if (!files.length) return;
    const id = ++pickId;
    const scope = scopeOf(files);
    draft.scope = scope;
    if (scope !== 'photo') {
      setPhoto(null);
      onChange(draft, 'scope');
      return;
    }
    try {
      const p = await toDraftPhoto(files[0], via);
      if (id !== pickId) return URL.revokeObjectURL(p.url); // a newer pick won
      setPhoto(p);
    } catch {
      if (id === pickId) setPhoto(null);
    }
  };

  // Capture phase, so we see the files before Instagram's own handlers run.
  document.addEventListener(
    'change',
    (e) => {
      if (!isComposerInput(e.target)) return;
      void takeFiles([...(e.target.files ?? [])], 'file-picker');
    },
    true,
  );
  document.addEventListener(
    'drop',
    (e) => {
      const t = e.target instanceof Element ? e.target : null;
      if (!t?.closest(DIALOG) || !composerDialog()) return;
      const files = [...(e.dataTransfer?.files ?? [])];
      if (files.length) void takeFiles(files, 'drop');
    },
    true,
  );

  const syncCaption = () => {
    const box = captionBox();
    if (!box) return;
    draft.captionFound = true;
    igCaption = readCaption(box);
    updateCaption();
  };
  document.addEventListener('input', (e) => {
    if (e.target instanceof Element && e.target.closest('[contenteditable="true"]')?.closest(DIALOG)) syncCaption();
  }, true);

  const clear = () => {
    draft.open = false;
    draft.manual = false;
    draft.scope = null;
    draft.caption = '';
    draft.captionFound = false;
    draft.typedCaption = '';
    igCaption = '';
    pickId++;
    if (draft.photo) URL.revokeObjectURL(draft.photo.url);
    draft.photo = null;
  };

  const check = () => {
    const open = Boolean(composerDialog());
    if (open) {
      window.clearTimeout(closeTimer);
      closeTimer = 0;
      if (!draft.open) {
        draft.open = true;
        onChange(draft, 'open');
      }
      syncCaption();
    } else if (draft.open && !draft.manual && !closeTimer) {
      // Instagram swaps dialogs between steps; only treat it as closed if it stays gone.
      closeTimer = window.setTimeout(() => {
        closeTimer = 0;
        if (composerDialog() || draft.manual) return;
        clear();
        onChange(draft, 'closed');
      }, 900);
    }
  };

  // Instagram's page changes constantly; look at most once per frame.
  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      check();
    });
  };
  const start = () => {
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true });
    check();
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });

  return {
    draft,
    /** Try to read the photo straight from the composer, if the pick wasn't seen. Returns whether it worked. */
    async recover() {
      if (draft.photo) return true;
      const d = composerDialog();
      if (!d || (draft.scope && draft.scope !== 'photo')) return false;
      const blob = await photoFromComposer(d);
      if (!blob) return false;
      if (draft.photo) return true;
      try {
        const p = await toDraftPhoto(blob, 'composer-image');
        draft.scope = 'photo';
        setPhoto(p);
        return true;
      } catch {
        return false;
      }
    },
    /** A photo chosen in the panel, when the draft's photo can't be read. Instagram's draft is untouched. */
    useFile(file: File) {
      void takeFiles([file], 'manual');
    },
    /** A caption typed or pasted into the panel. */
    setTypedCaption(text: string) {
      draft.typedCaption = text;
      updateCaption();
    },
    /** Open from the toolbar: works even if the composer isn't detected. */
    openManually() {
      if (draft.open) return;
      draft.open = true;
      draft.manual = true;
      onChange(draft, 'open');
    },
    /** The panel was closed after a manual open. */
    endManual() {
      if (!draft.manual) return;
      if (composerDialog()) {
        draft.manual = false;
        return;
      }
      clear();
      onChange(draft, 'closed');
    },
  };
}

/** The composer's visible box (Instagram's dialog element can be the full-screen overlay). */
function composerBox(dialog: HTMLElement) {
  let el: HTMLElement = dialog;
  const vw = window.innerWidth;
  for (let i = 0; i < 12 && el.getBoundingClientRect().width >= vw * 0.95; i++) {
    const kids = [...el.children].filter((k): k is HTMLElement => k instanceof HTMLElement && k.getBoundingClientRect().width > 0);
    if (!kids.length) break;
    el = kids.reduce((a, b) => (b.getBoundingClientRect().width * b.getBoundingClientRect().height > a.getBoundingClientRect().width * a.getBoundingClientRect().height ? b : a));
  }
  return el;
}

let moved: HTMLElement | null = null;
/**
 * Slide the composer left so the Breadcrumbs panel doesn't cover Instagram's
 * Next and Share buttons or the caption box. Only a visual offset; the draft is untouched.
 */
export function makeRoom(panelWidth: number | null) {
  if (moved) {
    moved.style.translate = '';
    moved = null;
  }
  const dialog = composerDialog();
  if (!dialog || panelWidth == null) return;
  const box = composerBox(dialog);
  const r = box.getBoundingClientRect();
  const free = window.innerWidth - panelWidth - 32;
  const shift = Math.min(Math.max(0, r.right - free), Math.max(0, r.left - 8));
  if (shift > 0) {
    box.style.translate = `${-Math.round(shift)}px 0`;
    moved = box;
  }
}
