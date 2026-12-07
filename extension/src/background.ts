// Background worker: the only part of Breadcrumbs that talks to the network.
// Instagram's page policy blocks other servers, so the content script hands the
// draft here, and this sends it to the Breadcrumbs service, only when the
// person asks for a check or a safer photo. Nothing is stored and nothing is
// logged.
import { loadSettings } from './config';

type Photo = { image: string; mediaType: string; width: number; height: number };
type Request =
  | { type: 'analyze'; body: Photo & { caption: string } }
  | { type: 'remake'; body: Photo & { clues: { label: string; detail: string }[]; variant: number } };

const routes = {
  // A check: Claude looks for clues in the draft (no inferences or lookups).
  analyze: (body: object) => ({ path: '/api/analyze', body: { ...body, scope: 'draft' }, timeout: 120_000 }),
  // A safer photo: Google's Gemini redraws the photo without the clues.
  remake: (body: object) => ({ path: '/api/remake', body, timeout: 180_000 }),
};

async function post(msg: Request) {
  const { path, body, timeout } = routes[msg.type](msg.body);
  const { server, code } = await loadSettings();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const r = await fetch(`${server}${path}`, {
      method: 'POST',
      // A hosted copy only answers people with its access code.
      headers: { 'content-type': 'application/json', ...(code ? { 'x-breadcrumbs-code': code } : {}) },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const data = await r.json().catch(() => null);
    if (!r.ok || !data) return { ok: false, status: r.status, error: (data as { error?: string } | null)?.error ?? 'server' };
    return { ok: true, data };
  } catch (e) {
    return { ok: false, status: 0, error: e instanceof DOMException && e.name === 'AbortError' ? 'timeout' : 'offline' };
  }
}

chrome.runtime.onMessage.addListener((msg: Request | { type: 'open-settings' }, _sender, sendResponse) => {
  if (msg?.type === 'open-settings') return void chrome.runtime.openOptionsPage();
  if (msg?.type !== 'analyze' && msg?.type !== 'remake') return;
  void post(msg).then(sendResponse);
  return true; // respond asynchronously
});

// The toolbar button opens the panel on Instagram, by hand. Needed if Instagram
// changes its page and the "See the clues" button doesn't appear.
// Only Instagram tabs run Breadcrumbs, so other tabs simply don't answer; no
// permission to read tab addresses is needed.
chrome.action.onClicked.addListener((tab) => {
  if (tab.id == null) return;
  chrome.tabs.sendMessage(tab.id, { type: 'open-panel' }).catch(() => {
    /* not Instagram, or a tab opened before Breadcrumbs was installed or updated (a refresh fixes it) */
  });
});
