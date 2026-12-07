// The Breadcrumbs launcher and panel. They live in a shadow root attached
// outside Instagram's app, so neither side's styles or events leak into the other.
import { draftKey, type CheckState, type Clue, type Result } from './check';
import type { Draft } from './composer';
import { css } from './panel-css';
import type { RemakeState } from './remake';

type Handlers = {
  onRecover: () => Promise<boolean>;
  onCheck: () => void;
  onLayout: (panelWidth: number | null) => void;
  /** A photo chosen in the panel. */
  onChooseFile: (file: File) => void;
  /** A caption typed into the panel. */
  onTypedCaption: (text: string) => void;
  /** The panel was closed by the person. */
  onClose: () => void;
  /** Make a safer version of the checked photo; `variant` > 0 asks for another take. */
  onRemake: (variant: number) => void;
};

type Kid = Node | string | null | false | undefined;
const h = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {},
  ...kids: Kid[]
) => {
  const el = document.createElement(tag);
  const { class: cls, ...rest } = props;
  if (cls) el.className = cls;
  Object.assign(el, rest);
  for (const k of kids) if (k) el.append(k);
  return el;
};
const button = (label: Kid, cls: string, onClick: () => void, extra: Partial<HTMLButtonElement> = {}) => {
  const b = h('button', { class: cls, type: 'button', ...extra }, label);
  b.addEventListener('click', onClick);
  return b;
};

/** The caption with each flagged phrase marked and numbered. */
function markedCaption(text: string, clues: { c: Clue; n: number }[]) {
  const lower = text.toLowerCase();
  const spans: { start: number; end: number; n: number }[] = [];
  for (const { c, n } of clues) {
    if (!c.phrase) continue;
    const start = lower.indexOf(c.phrase.toLowerCase());
    if (start < 0) continue;
    const end = start + c.phrase.length;
    if (spans.some((s) => start < s.end && end > s.start)) continue;
    spans.push({ start, end, n });
  }
  spans.sort((a, b) => a.start - b.start);
  const out = h('blockquote', { class: 'caption' });
  let at = 0;
  for (const s of spans) {
    out.append(text.slice(at, s.start), h('mark', {}, text.slice(s.start, s.end), h('sup', {}, String(s.n))));
    at = s.end;
  }
  out.append(text.slice(at));
  return out;
}

const REMAKE_PRIVACY =
  'This sends the checked photo (without its hidden data) and the list of photo clues to the Breadcrumbs service, which asks Google’s Gemini to redraw it. Each new photo costs the Breadcrumbs account about 5 US cents. Nothing is saved on your account, and nothing is posted.';

const PRIVACY =
  'Checking sends this photo (resized, with its hidden time and location data removed) and the caption to the Breadcrumbs checking service, which uses Anthropic’s Claude to find clues. Nothing is saved, and nothing is posted.';

export function createPanel({ onRecover, onCheck, onLayout, onChooseFile, onTypedCaption, onClose, onRemake }: Handlers) {
  const host = document.createElement('div');
  host.id = 'breadcrumbs-root';
  // Closed, so Instagram's scripts can't read the draft shown in the panel.
  // The test fixture opens it so automated tests can inspect it.
  const shadow = host.attachShadow({ mode: document.documentElement.dataset.breadcrumbsTest === '1' ? 'open' : 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  shadow.adoptedStyleSheets = [sheet];

  const launcher = h('button', { class: 'launcher', type: 'button' }, h('span', { class: 'crumb', ariaHidden: 'true' }), 'See the clues');
  const panel = h('section', { class: 'panel' });
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Breadcrumbs: check this post');
  panel.hidden = true;
  shadow.append(launcher, panel);

  // Keep the panel's keys, clicks and focus to itself, so typing here can't
  // trigger Instagram's shortcuts or its dialog's focus handling.
  for (const type of ['keydown', 'keyup', 'keypress', 'input', 'paste', 'focusin', 'focusout', 'mousedown', 'pointerdown', 'click']) {
    host.addEventListener(type, (e) => e.stopPropagation());
  }

  // A file picker for choosing the photo by hand.
  const fileInput = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/avif' });
  fileInput.hidden = true;
  fileInput.addEventListener('change', () => {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (f) {
      recoverFailed = false;
      onChooseFile(f);
    }
  });
  shadow.append(fileInput);

  let open = false;
  let lastDraft: Draft | null = null;
  let lastCheck: CheckState = { status: 'idle' };
  let lastRemake: RemakeState = { status: 'idle' };
  let showOriginal = false;
  let copied = false;
  let recoverFailed = false;
  let recovering = false;

  // Instagram rebuilds the composer between steps, so keep making room while open.
  let roomTimer = 0;
  const keepRoom = (on: boolean) => {
    window.clearInterval(roomTimer);
    roomTimer = 0;
    if (!on) return onLayout(null);
    const tick = () => onLayout(panel.getBoundingClientRect().width);
    tick();
    roomTimer = window.setInterval(tick, 400);
  };

  const rerender = () => {
    if (lastDraft) render(lastDraft, lastCheck, lastRemake);
  };
  launcher.addEventListener('click', () => {
    open = true;
    rerender();
  });

  const chooseButton = (label: string, cls = 'secondary') => button(label, cls, () => fileInput.click());

  function typedCaptionBox(d: Draft) {
    const ta = h('textarea', {
      class: 'typed',
      rows: 3,
      value: d.typedCaption,
      placeholder: 'Paste or type your caption (optional)',
      maxLength: 2200,
    });
    ta.dataset.keep = 'typed-caption';
    ta.setAttribute('aria-label', 'Caption to check');
    ta.addEventListener('input', () => onTypedCaption(ta.value));
    return ta;
  }

  function preview(d: Draft) {
    const parts: Kid[] = [];
    if (d.photo) {
      parts.push(h('figure', { class: 'draft-photo' }, h('img', { class: 'thumb', src: d.photo.url, alt: 'The photo to check' })));
      if (d.photo.via === 'manual') {
        parts.push(h('p', { class: 'fine left' }, 'Chosen here in Breadcrumbs. Your Instagram draft stays as it is. ', button('Choose another', 'link', () => fileInput.click())));
      }
    }
    parts.push(h('h3', {}, 'Caption'));
    if (d.captionFound) {
      parts.push(d.caption ? h('blockquote', { class: 'caption' }, d.caption) : h('p', { class: 'muted' }, 'No caption. That’s fine: the photo is checked on its own.'));
    } else {
      parts.push(
        typedCaptionBox(d),
        h(
          'p',
          { class: 'fine left' },
          d.manual
            ? 'Paste or type the caption you plan to use, or leave it empty.'
            : 'Instagram shows its caption box on the last step, and Breadcrumbs reads it from there. Until then, you can type it here.',
        ),
      );
    }
    return parts;
  }

  function noPhoto(d: Draft) {
    const parts: Kid[] = [];
    if (d.manual && !d.open) return parts;
    if (recoverFailed || d.manual) {
      parts.push(
        h(
          'p',
          { class: 'note' },
          recoverFailed
            ? 'Breadcrumbs couldn’t read the photo from Instagram’s composer. Choose the same photo here instead. Your Instagram draft stays as it is.'
            : 'Choose the photo you plan to post. It’s only read here, in your browser, until you ask for a check.',
        ),
      );
    } else {
      parts.push(
        h(
          'p',
          { class: 'muted' },
          'Choose a photo in Instagram’s composer and it will appear here. ',
          button(recovering ? 'Reading…' : 'Read it from the composer', 'link', () => {
            recovering = true;
            rerender();
            void onRecover().then((ok) => {
              recovering = false;
              recoverFailed = !ok;
              rerender();
            });
          }),
        ),
      );
    }
    parts.push(chooseButton('Choose the photo yourself'));
    parts.push(h('h3', {}, 'Caption'));
    if (d.captionFound) parts.push(d.caption ? h('blockquote', { class: 'caption' }, d.caption) : h('p', { class: 'muted' }, 'No caption yet.'));
    else parts.push(typedCaptionBox(d));
    return parts;
  }

  function results(r: Result, stale: boolean) {
    const numbered = r.clues.map((c, i) => ({ c, n: i + 1 }));
    const fig = h('figure', { class: 'result-photo' }, h('img', { src: r.photoUrl, alt: 'The photo that was checked, with clues marked' }));
    for (const { c, n } of numbered) {
      if (!c.box) continue;
      const b = c.box;
      const box = h('span', { class: 'box' }, h('span', { class: 'pin' }, String(n)));
      Object.assign(box.style, { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` });
      fig.append(box);
    }

    const count = r.clues.length;
    const parts: Kid[] = [
      h(
        'p',
        { class: 'summary' },
        count === 0
          ? 'Nothing stood out. This draft doesn’t show where you are or where you go regularly.'
          : `${count} ${count === 1 ? 'clue' : 'clues'} to look at before you share.`,
      ),
      fig,
      h('h3', {}, 'Caption'),
      r.caption ? markedCaption(r.caption, numbered) : h('p', { class: 'muted' }, 'No caption was checked.'),
    ];

    if (count) {
      parts.push(
        h('h3', {}, 'What to change'),
        h(
          'ol',
          { class: 'clues' },
          ...numbered.map(({ c, n }) =>
            h(
              'li',
              { class: 'clue' },
              h('span', { class: 'n', ariaHidden: 'true' }, String(n)),
              h(
                'div',
                {},
                h('p', { class: 'label' }, c.label),
                h('p', { class: 'detail' }, c.detail),
                c.fix && h('p', { class: 'fix' }, h('b', {}, 'Try: '), c.fix),
              ),
            ),
          ),
        ),
      );
    }
    if (r.saferCaption) {
      const text = r.saferCaption;
      const copy = button(copied ? 'Copied' : 'Copy', 'small', () => {
        void navigator.clipboard.writeText(text).then(() => {
          copied = true;
          rerender();
          window.setTimeout(() => {
            copied = false;
            rerender();
          }, 2000);
        });
      });
      parts.push(
        h('h3', {}, 'A safer caption'),
        h('div', { class: 'safer' }, h('p', {}, text), copy),
        h('p', { class: 'fine left' }, 'Copy it and paste it into Instagram’s caption box if you like it.'),
      );
    }
    if (numbered.some(({ c }) => c.source === 'photo')) parts.push(...saferPhoto(r, stale));
    const wrap = h('div', { class: stale ? 'results stale' : 'results' }, ...parts);
    if (stale) wrap.setAttribute('aria-label', 'Out of date result');
    return wrap;
  }

  /** "Make a safer photo": a redrawn photo to download, bound to this check. */
  function saferPhoto(r: Result, stale: boolean): Kid[] {
    const m = lastRemake.status !== 'idle' && lastRemake.key === r.key ? lastRemake : null;
    const parts: Kid[] = [h('h3', {}, 'A safer photo')];
    if (!m) {
      if (stale) return [];
      parts.push(
        h('p', { class: 'fine left' }, 'Breadcrumbs can redraw this photo with you kept as you are, and the clues above swapped for ordinary ones.'),
        button('Make a safer photo', 'secondary', () => onRemake(0)),
        h('p', { class: 'privacy top' }, REMAKE_PRIVACY),
      );
      return parts;
    }
    if (m.status === 'making') {
      parts.push(h('p', { class: 'working', role: 'status' }, h('span', { class: 'spinner', ariaHidden: 'true' }), 'Redrawing the photo. This usually takes about 40 seconds.'));
      return parts;
    }
    if (m.status === 'error') {
      parts.push(h('p', { class: 'error', role: 'alert' }, m.message), !stale && button('Try again', 'secondary', () => onRemake(m.variant)));
      return parts;
    }
    const seg = h(
      'div',
      { class: 'seg', role: 'group', ariaLabel: 'Compare' },
      button('Safer', showOriginal ? '' : 'on', () => ((showOriginal = false), rerender()), { ariaPressed: String(!showOriginal) }),
      button('Original', showOriginal ? 'on' : '', () => ((showOriginal = true), rerender()), { ariaPressed: String(showOriginal) }),
    );
    parts.push(
      seg,
      h(
        'figure',
        { class: 'result-photo safer-photo' },
        h('img', { src: showOriginal ? r.photoUrl : m.url, alt: showOriginal ? 'The original photo' : 'The safer photo, redrawn without the clues' }),
      ),
    );
    if (!stale) {
      const dl = h('a', { class: 'primary download', href: m.url, download: 'breadcrumbs-safer-photo.jpg' }, 'Download safer photo');
      parts.push(
        h('p', { class: 'fine left' }, 'Check that you still look like you. To use it, start a new post in Instagram with the downloaded photo. Breadcrumbs doesn’t change your draft.'),
        dl,
        button('Not quite right? Try another version', 'link block', () => onRemake(m.variant + 1)),
      );
    }
    return parts;
  }

  function render(d: Draft, c: CheckState, m: RemakeState = { status: 'idle' }) {
    lastDraft = d;
    lastCheck = c;
    if (m !== lastRemake) showOriginal = false;
    lastRemake = m;
    if (d.manual) open = true;
    if (!d.open) {
      open = false;
      launcher.hidden = true;
      panel.hidden = true;
      return keepRoom(false);
    }
    if (!host.isConnected) document.documentElement.append(host);
    launcher.hidden = open;
    panel.hidden = !open;
    if (!open) return keepRoom(false);

    const key = draftKey(d);
    const body: Kid[] = [];
    let foot: Kid[] = [];
    const checkBtn = (label: string) => button(label, 'primary', onCheck);

    if (d.scope === 'carousel') {
      body.push(
        h(
          'p',
          { class: 'note' },
          'This post has more than one photo. Breadcrumbs checks one still photo at a time, so start a post with just one photo to check it, or check each photo on its own.',
        ),
      );
    } else if (d.scope === 'video') {
      body.push(h('p', { class: 'note' }, 'Videos aren’t checked. Breadcrumbs checks one still photo and its caption.'));
    } else if (d.scope === 'unsupported') {
      body.push(h('p', { class: 'note' }, 'Breadcrumbs couldn’t read this file as a photo.'));
    } else if (!d.photo) {
      body.push(h('h2', {}, d.manual ? 'Check a photo by hand' : 'Checking this draft'), ...noPhoto(d));
    } else if (c.status === 'done') {
      const stale = c.result.key !== key;
      if (stale) {
        const photoChanged = !c.result.key.startsWith(`${d.photo.hash}|`);
        body.push(
          h(
            'div',
            { class: 'stale-banner', role: 'status' },
            h('p', {}, h('b', {}, 'Out of date. '), photoChanged ? 'You changed the photo since this check.' : 'You changed the caption since this check.'),
            checkBtn('Check again'),
          ),
        );
      }
      body.push(results(c.result, stale));
      foot = [h('p', { class: 'fine' }, 'You decide what to change, and when to share.'), !stale && button('Check again', 'secondary', onCheck)];
    } else {
      body.push(h('h2', {}, 'Checking this draft'), ...preview(d));
      if (c.status === 'checking') {
        foot = [
          h('p', { class: 'working', role: 'status' }, h('span', { class: 'spinner', ariaHidden: 'true' }), 'Looking for clues. This usually takes 20 to 40 seconds.'),
          c.key !== key &&
            h(
              'div',
              { class: 'stale-banner' },
              h('p', {}, 'You changed the draft while it was being checked, so this check will be out of date.'),
              checkBtn('Check the new version'),
            ),
        ];
      } else {
        foot = [
          c.status === 'error' && h('p', { class: 'error', role: 'alert' }, c.message),
          h('p', { class: 'privacy' }, PRIVACY),
          checkBtn(c.status === 'error' ? 'Try again' : 'Check this post'),
        ];
      }
    }

    const close = button(
      '×',
      'close',
      () => {
        open = false;
        recoverFailed = false;
        onClose();
        rerender();
      },
      { ariaLabel: 'Close Breadcrumbs' },
    );
    // Keep the reader's place, and the caption being typed, when the panel redraws.
    const scrollTop = panel.querySelector('.scroll')?.scrollTop ?? 0;
    const active = shadow.activeElement as HTMLTextAreaElement | null;
    const keep = active?.dataset?.keep;
    const sel = keep && 'selectionStart' in active! ? [active!.selectionStart, active!.selectionEnd] : null;
    const scroll = h('div', { class: 'scroll' }, ...body);
    const settings = button('Settings', 'settings', () => {
      void chrome.runtime.sendMessage({ type: 'open-settings' }).catch(() => {});
    });
    panel.replaceChildren(
      h('header', {}, h('span', { class: 'brand' }, 'breadcrumbs'), settings, close),
      scroll,
      foot.some(Boolean) ? h('footer', {}, ...foot) : '',
    );
    scroll.scrollTop = scrollTop;
    if (keep) {
      const again = panel.querySelector<HTMLTextAreaElement>(`[data-keep="${keep}"]`);
      if (again) {
        again.focus({ preventScroll: true });
        if (sel) again.setSelectionRange(sel[0], sel[1]);
      }
    }
    if (!roomTimer) keepRoom(true);
  }

  return {
    render,
    /** Open the panel (from the toolbar). */
    show() {
      open = true;
      rerender();
    },
  };
}
