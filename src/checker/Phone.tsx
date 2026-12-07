import type { ReactNode } from 'react';
import type { Finding, Photo } from './types';

type Props = {
  photo: Photo | null;
  caption: string;
  findings: Finding[];
  active: string | null;
  onSelect: (id: string) => void;
  scanning: boolean;
  /** "changes" marks edited areas instead of clues, for step 3. */
  mode?: 'clues' | 'changes';
};

// Split the caption into plain text and highlighted, numbered phrases.
function captionParts(caption: string, findings: Finding[], active: string | null, onSelect: (id: string) => void) {
  const lower = caption.toLowerCase();
  const spans: { start: number; end: number; f: Finding; n: number }[] = [];
  findings.forEach((f, i) => {
    if (!f.phrase) return;
    const start = lower.indexOf(f.phrase.toLowerCase());
    if (start < 0) return;
    const end = start + f.phrase.length;
    if (spans.some((s) => start < s.end && end > s.start)) return;
    spans.push({ start, end, f, n: i + 1 });
  });
  spans.sort((a, b) => a.start - b.start);

  const parts: ReactNode[] = [];
  let at = 0;
  for (const s of spans) {
    if (s.start > at) parts.push(caption.slice(at, s.start));
    parts.push(
      <button
        key={s.f.id}
        type="button"
        className="cap-mark"
        data-active={active === s.f.id || undefined}
        data-dim={(active && active !== s.f.id) || undefined}
        onClick={() => onSelect(s.f.id)}
        aria-label={`Clue ${s.n}: ${s.f.label}`}
      >
        {caption.slice(s.start, s.end)}
        <sup aria-hidden="true">{s.n}</sup>
      </button>,
    );
    at = s.end;
  }
  if (at < caption.length) parts.push(caption.slice(at));
  return parts;
}

export default function Phone({ photo, caption, findings, active, onSelect, scanning, mode = 'clues' }: Props) {
  // Tall photos are shown at most 4:5, like most feeds; the markers stay on the
  // photo because the frame keeps the photo's own proportions.
  const fit = photo ? Math.min(1, (1.25 * photo.width) / photo.height) : 1;

  return (
    <figure className="phone" data-mode={mode} aria-label="Preview of your post">
      <span className="phone-key phone-key--action" aria-hidden="true" />
      <span className="phone-key phone-key--up" aria-hidden="true" />
      <span className="phone-key phone-key--down" aria-hidden="true" />
      <span className="phone-key phone-key--power" aria-hidden="true" />
      <div className="phone-body">
        <div className="phone-screen">
          <div className="status-bar" aria-hidden="true">
            <span className="sb-time">9:41</span>
            <span className="island" />
            <span className="sb-icons">
              <svg viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1" /><rect x="5" y="5.5" width="3" height="6.5" rx="1" /><rect x="10" y="3" width="3" height="9" rx="1" /><rect x="15" y="0" width="3" height="12" rx="1" /></svg>
              <svg viewBox="0 0 16 12"><path d="M8 11.5 5.6 9a3.4 3.4 0 0 1 4.8 0Zm-4.2-4.3L2.3 5.7a8 8 0 0 1 11.4 0l-1.5 1.5a5.9 5.9 0 0 0-8.4 0ZM.6 4.1-.9 2.6a12.4 12.4 0 0 1 17.8 0l-1.5 1.5a10.3 10.3 0 0 0-14.8 0Z" /></svg>
              <svg viewBox="0 0 27 13"><rect x="0.5" y="0.5" width="23" height="12" rx="3.5" fill="none" stroke="currentColor" strokeOpacity=".4" /><rect x="2" y="2" width="20" height="9" rx="2" /><path d="M25 4.5v4a2 2 0 0 0 0-4Z" fillOpacity=".4" /></svg>
            </span>
          </div>

          <div className="app-bar">
            <span className="app-mark">breadcrumbs</span>
            <span className="app-tag">Draft</span>
          </div>

          <article className="post">
            <header className="post-head">
              <span className="avatar" aria-hidden="true" />
              <span className="post-who">
                <b>you</b>
                <small>Not posted yet</small>
              </span>
            </header>

            <div className="post-photo">
              {photo ? (
                <div className="photo-fit" style={{ width: `${fit * 100}%`, aspectRatio: `${photo.width} / ${photo.height}` }}>
                  <img src={photo.url} alt={photo.example ? 'Example photo: three friends taking a selfie in Rivermere Pilates studio.' : 'Your photo'} />
                  {findings.map((f, i) =>
                    f.box ? (
                      <span key={f.id} className="clue-spot" data-active={active === f.id || undefined} data-dim={(active && active !== f.id) || undefined}>
                        <span
                          className="clue-box"
                          data-change={mode === 'changes' ? f.id : undefined}
                          style={{ left: `${f.box.x * 100}%`, top: `${f.box.y * 100}%`, width: `${f.box.w * 100}%`, height: `${f.box.h * 100}%` }}
                        />
                        <button
                          type="button"
                          className="clue-pin"
                          style={
                            mode === 'changes'
                              ? { left: `${f.box.x * 100}%`, top: `${f.box.y * 100}%` }
                              : { left: `${(f.box.x + f.box.w / 2) * 100}%`, top: `${(f.box.y + f.box.h / 2) * 100}%` }
                          }
                          onClick={() => onSelect(f.id)}
                          aria-label={mode === 'changes' ? `Change ${f.n ?? i + 1}: ${f.label}` : `Clue ${i + 1}: ${f.label}`}
                        >
                          {f.n ?? i + 1}
                        </button>
                      </span>
                    ) : null,
                  )}
                  {scanning && <span className="scan" aria-hidden="true" />}
                </div>
              ) : (
                <div className="photo-empty">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5" /><circle cx="9" cy="10" r="1.8" /><path d="m4 17 5-4.5 3.5 3 3-2.5L20 17" /></svg>
                  <span>Your photo will appear here</span>
                </div>
              )}
            </div>

            <div className="post-actions" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z" /></svg>
              <svg viewBox="0 0 24 24"><path d="M20 11.5a8 8 0 0 1-11.6 7.1L4 20l1.4-4.2A8 8 0 1 1 20 11.5Z" /></svg>
              <svg viewBox="0 0 24 24"><path d="M21 4 10 14M21 4l-7 17-4-7-7-4 18-6Z" /></svg>
              <svg className="save" viewBox="0 0 24 24"><path d="M6 3.5h12v17l-6-4.5-6 4.5Z" /></svg>
            </div>

            <p className="post-caption">
              <b>you</b>{' '}
              {caption ? captionParts(caption, findings, active, onSelect) : <span className="cap-empty">Your caption will appear here</span>}
            </p>
          </article>
        </div>
      </div>
    </figure>
  );
}
