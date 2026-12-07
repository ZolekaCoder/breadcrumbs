// Breadcrumbs content script for instagram.com. It only acts while the
// new-post composer is open (or the person opens it from the toolbar), and only
// reads the draft. Checks start only when the person clicks.
import { createChecker, draftKey } from './check';
import { makeRoom, watchComposer } from './composer';
import { createPanel } from './panel';
import { createRemaker } from './remake';

function start() {
  const panel = createPanel({
    onRecover: async () => {
      const ok = await watcher.recover();
      panel.render(watcher.draft, checker.state, remaker.state);
      return ok;
    },
    onCheck: () => void checker.run(watcher.draft),
    onLayout: makeRoom,
    onChooseFile: (f) => watcher.useFile(f),
    onTypedCaption: (t) => watcher.setTypedCaption(t),
    onClose: () => watcher.endManual(),
    onRemake: (variant) => {
      // Only for the check on screen, and only while it still matches the draft.
      const s = checker.state;
      if (s.status === 'done' && s.result.key === draftKey(watcher.draft)) void remaker.run(s.result, variant);
    },
  });
  const remaker = createRemaker((r) => panel.render(watcher.draft, checker.state, r));
  const checker = createChecker((s) => {
    // A safer photo belongs to one check; a new check (or none) drops it.
    if (s.status !== 'done' || (remaker.state.status !== 'idle' && remaker.state.key !== s.result.key)) remaker.reset();
    panel.render(watcher.draft, s, remaker.state);
  });
  const watcher = watchComposer((draft, change) => {
    if (change === 'closed') checker.reset();
    panel.render(draft, checker.state, remaker.state);
  });

  // The toolbar button: open the panel even if the composer wasn't detected.
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type !== 'open-panel') return;
    watcher.openManually();
    panel.show();
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();
