// Breadcrumbs' look inside Instagram: the brand yellow, ink and cream, kept
// compact so the panel sits beside the composer without crowding it.
export const css = /* css */ `
:host { all: initial; }
* { box-sizing: border-box; }
button { font: inherit; cursor: pointer; }
[hidden] { display: none !important; }

.launcher, .panel {
  position: fixed;
  z-index: 2147483647;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  color: #1d1a16;
  -webkit-font-smoothing: antialiased;
}

.launcher {
  right: 24px;
  bottom: 24px;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 12px 20px 12px 14px;
  border: 2.5px solid #1d1a16;
  border-radius: 999px;
  background: #fee742;
  font-size: 15px;
  font-weight: 700;
  box-shadow: 0 10px 24px -10px rgb(29 26 22 / 0.55);
  transition: transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1);
  animation: pop 0.35s cubic-bezier(0.2, 0.8, 0.2, 1) both;
}
.launcher:hover { transform: translateY(-2px); }
.launcher:active { transform: translateY(0) scale(0.98); }
.launcher:focus-visible, button:focus-visible { outline: 3px solid #1d1a16; outline-offset: 3px; }
.crumb {
  width: 12px; height: 12px; border-radius: 50%;
  background: #1d1a16;
  box-shadow: 9px -5px 0 -3px #1d1a16, 15px 3px 0 -4px #1d1a16;
  margin-right: 10px;
}

.panel {
  /* Below Instagram's own close button, which sits in the top-right corner. */
  top: 64px;
  right: 16px;
  width: min(360px, calc(100vw - 32px));
  max-height: calc(100vh - 80px);
  display: flex;
  flex-direction: column;
  background: #fbf1dc;
  border: 2.5px solid #1d1a16;
  border-radius: 20px;
  box-shadow: 0 24px 48px -24px rgb(29 26 22 / 0.6);
  overflow: hidden;
  animation: slide 0.3s cubic-bezier(0.2, 0.8, 0.2, 1) both;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px 10px 18px;
  background: #fee742;
  border-bottom: 2.5px solid #1d1a16;
}
.brand { font: 800 19px/1 Georgia, "Times New Roman", serif; letter-spacing: -0.02em; }
.close {
  width: 32px; height: 32px;
  border: 0; border-radius: 50%;
  background: transparent;
  font-size: 24px; line-height: 1;
  color: #1d1a16;
}
.close:hover { background: rgb(29 26 22 / 0.1); }

.scroll { padding: 16px 18px; overflow: auto; }
h2 { margin: 0 0 12px; font-size: 17px; font-weight: 800; }
h3 { margin: 16px 0 6px; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #3b2a14; }
p { margin: 0; font-size: 14px; line-height: 1.45; }
.muted { color: #3b2a14; }
.note {
  padding: 10px 12px;
  border-radius: 12px;
  background: #fff7e0;
  border: 1.5px solid #1d1a16;
}
.draft-photo { margin: 0; }
.thumb {
  display: block;
  max-width: 100%;
  max-height: 260px;
  margin: 0 auto;
  border-radius: 12px;
  border: 1.5px solid #1d1a16;
}
.caption {
  margin: 0;
  padding: 10px 12px;
  border-radius: 12px;
  background: #fff;
  border: 1.5px solid rgb(29 26 22 / 0.2);
  font-size: 14px;
  line-height: 1.45;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.link {
  padding: 0; border: 0; background: none;
  color: #1d1a16; font-weight: 700;
  text-decoration: underline; text-underline-offset: 3px;
}

footer {
  padding: 12px 18px 16px;
  border-top: 1.5px solid rgb(29 26 22 / 0.15);
}
.primary {
  width: 100%;
  padding: 12px 16px;
  border: 0;
  border-radius: 999px;
  background: #1d1a16;
  color: #fbf1dc;
  font-size: 15px;
  font-weight: 700;
}
.primary:disabled { opacity: 0.45; cursor: not-allowed; }
.fine { margin-top: 8px; font-size: 12px; color: #3b2a14; text-align: center; }
.fine.left { text-align: left; margin-top: 6px; }
.secondary {
  width: 100%;
  margin-top: 10px;
  padding: 10px 16px;
  border: 2px solid #1d1a16;
  border-radius: 999px;
  background: transparent;
  color: #1d1a16;
  font-size: 14px;
  font-weight: 700;
}
.small {
  flex-shrink: 0;
  padding: 6px 14px;
  border: 2px solid #1d1a16;
  border-radius: 999px;
  background: #fee742;
  color: #1d1a16;
  font-size: 13px;
  font-weight: 700;
}
.typed {
  display: block;
  width: 100%;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1.5px solid #1d1a16;
  background: #fff;
  color: #1d1a16;
  font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  resize: vertical;
}
.typed:focus-visible { outline: 3px solid #fee742; outline-offset: 1px; }
.note + .secondary { margin-top: 12px; }
.privacy { margin-bottom: 10px; font-size: 12px; line-height: 1.45; color: #3b2a14; }
.error {
  margin-bottom: 10px;
  padding: 8px 12px;
  border-radius: 10px;
  background: #ffe1dc;
  border: 1.5px solid #b3261e;
  font-size: 13px;
}
.working { display: flex; align-items: center; gap: 10px; font-size: 14px; font-weight: 600; }
.spinner {
  flex-shrink: 0;
  width: 18px; height: 18px;
  border-radius: 50%;
  border: 2.5px solid rgb(29 26 22 / 0.2);
  border-top-color: #1d1a16;
  animation: spin 0.8s linear infinite;
}
.stale-banner {
  display: grid;
  gap: 10px;
  margin-bottom: 14px;
  padding: 12px;
  border-radius: 14px;
  background: #fee742;
  border: 2px solid #1d1a16;
}
footer .stale-banner { margin: 12px 0 0; }
.stale-banner .primary { padding: 9px 14px; font-size: 14px; }
.results.stale { opacity: 0.45; filter: grayscale(0.6); }
.summary { margin-bottom: 12px; font-size: 15px; font-weight: 700; }
.result-photo { position: relative; margin: 0 auto; width: fit-content; max-width: 100%; }
.result-photo img {
  display: block;
  max-width: 100%;
  max-height: 280px;
  border-radius: 12px;
  border: 1.5px solid #1d1a16;
}
.box {
  position: absolute;
  border: 2.5px solid #fee742;
  border-radius: 6px;
  box-shadow: 0 0 0 1.5px #1d1a16, inset 0 0 0 1px #1d1a16;
}
.pin {
  position: absolute;
  top: -11px; left: -11px;
  display: grid; place-items: center;
  width: 22px; height: 22px;
  border-radius: 50%;
  background: #1d1a16;
  color: #fee742;
  font-size: 12px;
  font-weight: 800;
}
mark {
  padding: 0 2px;
  border-radius: 4px;
  background: #fee742;
  box-shadow: inset 0 -2px 0 #1d1a16;
  color: inherit;
}
mark sup { margin-left: 2px; font-size: 10px; font-weight: 800; }
.clues { margin: 0; padding: 0; list-style: none; display: grid; gap: 12px; }
.clue { display: flex; gap: 10px; }
.clue .n {
  flex-shrink: 0;
  display: grid; place-items: center;
  width: 24px; height: 24px;
  border-radius: 50%;
  background: #1d1a16;
  color: #fee742;
  font-size: 12px;
  font-weight: 800;
}
.label { font-weight: 700; }
.detail { color: #3b2a14; font-size: 13px; }
.fix { margin-top: 4px; font-size: 13px; }
.safer {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  background: #fff;
  border: 1.5px solid #1d1a16;
}
.safer p { flex: 1; white-space: pre-wrap; overflow-wrap: anywhere; }
.privacy.top { margin: 8px 0 0; }
.seg {
  display: inline-flex;
  margin-bottom: 10px;
  padding: 3px;
  border: 2px solid #1d1a16;
  border-radius: 999px;
}
.seg button {
  padding: 5px 14px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #1d1a16;
  font-size: 13px;
  font-weight: 700;
}
.seg button.on { background: #1d1a16; color: #fee742; }
a.primary {
  display: block;
  margin-top: 10px;
  text-align: center;
  text-decoration: none;
}
a.primary:focus-visible { outline: 3px solid #1d1a16; outline-offset: 3px; }
.link.block { display: block; margin: 12px auto 0; font-size: 13px; }
.settings {
  margin-left: auto;
  margin-right: 6px;
  padding: 4px 8px;
  border: 0;
  border-radius: 8px;
  background: none;
  color: #1d1a16;
  font-size: 13px;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.settings:hover { background: rgb(29 26 22 / 0.08); }
@keyframes spin { to { transform: rotate(360deg); } }

@keyframes pop { from { opacity: 0; transform: translateY(8px) scale(0.96); } }
@keyframes slide { from { opacity: 0; transform: translateX(16px); } }
@media (prefers-reduced-motion: reduce) {
  .launcher, .panel { animation: none; }
  .spinner { animation-duration: 2.4s; }
  .launcher { transition: none; }
}
`;
