// Where the Breadcrumbs service runs, and the access code for a hosted copy.
// Both are set on the extension's settings page and kept in chrome.storage.local
// (only these two settings are stored: never a photo or caption).
export const LOCAL_SERVER = 'http://127.0.0.1:5173';

export type Settings = { server: string; code: string };

/** Hosts the extension may contact (see manifest.json host_permissions). */
export const allowedServer = (url: string) =>
  url === LOCAL_SERVER || /^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(url);

export async function loadSettings(): Promise<Settings> {
  const s = (await chrome.storage.local.get(['server', 'code'])) as Partial<Settings>;
  const server = s.server && allowedServer(s.server) ? s.server : LOCAL_SERVER;
  return { server, code: s.code ?? '' };
}
