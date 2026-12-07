import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Phone from './Phone';
import { exampleMethods } from './example';
import {
  cropFor,
  cropSide,
  defaultEdits,
  mapBox,
  removedPhrases,
  renderSafer,
  trimCaption,
  type Method,
  type PhotoEdit,
} from './edits';
import { captureInstant, clockAsLocal, gap } from './meta';
import { checkReady, useLama } from './lama';
import { remakeAvailable, useRemake } from './remake';
import type { Analysis, Finding, Photo } from './types';

type Props = { photo: Photo; caption: string; analysis: Analysis };

type Rendered = Awaited<ReturnType<typeof renderSafer>>;
type Arrow = { id: string; d: string; on: boolean };

const methodNames: Record<Method, string> = { erase: 'Erase', blur: 'Blur', crop: 'Crop' };
const verbs: Record<Method, string> = { erase: 'Erased', blur: 'Softly blurred', crop: 'Trimmed off' };
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

const SIX_HOURS = 6 * 60 * 60_000;

export default function Safer({ photo, caption, analysis }: Props) {
  const [edits, setEdits] = useState<PhotoEdit[]>(() =>
    defaultEdits(analysis.findings, photo.example ? exampleMethods : undefined),
  );
  const [captionOn, setCaptionOn] = useState(Boolean(caption.trim()));
  const [saferCaption, setSaferCaption] = useState(
    () => analysis.saferCaption?.trim() || trimCaption(caption, analysis.findings),
  );
  const [view, setView] = useState<'after' | 'before'>('after');
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [renderError, setRenderError] = useState(false);
  // AI remake (generative, when the server has it) or spot edits (free, local).
  const [remakeOn, setRemakeOn] = useState<boolean | null>(null);
  const [mode, setMode] = useState<'remake' | 'spots'>('remake');
  const [variant, setVariant] = useState(0);
  useEffect(() => {
    void remakeAvailable().then(setRemakeOn);
  }, []);
  const remaking = remakeOn === true && mode === 'remake';
  const remake = useRemake(photo, analysis, remaking, variant);

  const stageRef = useRef<HTMLDivElement>(null);
  const calloutRefs = useRef(new Map<string, HTMLLIElement>());

  const lama = useLama();
  const modelReady = lama.status === 'ready';
  const [busy, setBusy] = useState(false);
  useEffect(() => void checkReady(), []);

  // Redraw the safer photo whenever the chosen edits change, or once the
  // repaint model is ready.
  useEffect(() => {
    let cancelled = false;
    const made: string[] = [];
    const show = (r: Rendered) => {
      if (cancelled) return URL.revokeObjectURL(r.url);
      made.push(r.url);
      setRendered(r);
      setRenderError(false);
    };
    const needsModel = modelReady && edits.some((e) => e.on && e.method === 'erase');
    setBusy(needsModel);
    // Show the quick version at once, then swap in the AI repaint when it's back.
    renderSafer(photo, edits, false)
      .then(show)
      .then(() => (needsModel && !cancelled ? renderSafer(photo, edits, true).then(show) : undefined))
      .catch(() => !cancelled && setRenderError(true))
      .finally(() => !cancelled && setBusy(false));
    return () => {
      cancelled = true;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [photo, edits, modelReady]);

  const erasing = edits.some((e) => e.on && e.method === 'erase');

  const crop = useMemo(() => rendered?.crop ?? cropFor(edits), [rendered, edits]);
  const hasCaption = Boolean(caption.trim());
  const finalCaption = hasCaption && captionOn ? saferCaption : caption;

  // Each callout sits on the side of the phone nearest its change, top to
  // bottom in the same order as the changes, so the arrows never cross.
  const midX = (e: PhotoEdit) => e.box.x + e.box.w / 2;
  const byY = (a: PhotoEdit, b: PhotoEdit) => a.box.y - b.box.y;
  const leftEdits = edits.filter((e) => midX(e) < 0.5).sort(byY);
  const rightEdits = edits.filter((e) => midX(e) >= 0.5).sort(byY);
  const captionSide = hasCaption ? (leftEdits.length < rightEdits.length ? 'left' : 'right') : null;
  const leftCount = leftEdits.length + (captionSide === 'left' ? 1 : 0);
  const rightCount = rightEdits.length + (captionSide === 'right' ? 1 : 0);
  const metaSide = leftCount < rightCount ? 'left' : 'right';
  // Numbers follow reading order: down the left, then down the right.
  const order = [
    ...leftEdits.map((e) => e.findingId),
    ...(captionSide === 'left' ? ['caption'] : []),
    ...(metaSide === 'left' ? ['meta'] : []),
    ...rightEdits.map((e) => e.findingId),
    ...(captionSide === 'right' ? ['caption'] : []),
    ...(metaSide === 'right' ? ['meta'] : []),
  ];
  const numberOf = (id: string) => order.indexOf(id) + 1;

  // Markers on the phone for blurred and covered areas, numbered like the callouts.
  const marks: Finding[] = useMemo(
    () =>
      edits.flatMap((e) => {
        if (remaking) return [{ id: e.findingId, n: numberOf(e.findingId), source: 'photo' as const, label: e.label, detail: '', box: e.box }];
        if (!e.on || e.method === 'crop') return [];
        const box = mapBox(e.box, crop);
        return box ? [{ id: e.findingId, n: numberOf(e.findingId), source: 'photo' as const, label: e.label, detail: '', box }] : [];
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [edits, crop, order.join(), remaking],
  );

  const shownPhoto: Photo | null =
    view === 'before'
      ? photo
      : remaking
        ? remake.status === 'done'
          ? { ...photo, url: remake.url, width: remake.width, height: remake.height }
          : rendered
              ? { ...photo, url: rendered.url, width: rendered.width, height: rendered.height }
              : null
      : rendered
        ? { ...photo, url: rendered.url, width: rendered.width, height: rendered.height, example: photo.example }
        : null;

  const removed = removedPhrases(caption, saferCaption, analysis.findings);
  const meta = photo.meta;
  const hidden = [meta.capture && 'its capture time', meta.gps && 'its GPS location'].filter(Boolean) as string[];

  // Draw an arrow from each callout to the change it describes in the phone.
  const measure = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const fit = stage.querySelector<HTMLElement>('.photo-fit');
    const cap = stage.querySelector<HTMLElement>('.post-caption');
    const phone = stage.querySelector<HTMLElement>('.phone');
    if (!fit || !phone || view === 'before') return setArrows((old) => (old.length ? [] : old));
    const s = stage.getBoundingClientRect();
    const p = phone.getBoundingClientRect();
    const f = fit.getBoundingClientRect();
    const next: Arrow[] = [];

    // approach: 'side' ends travelling sideways; 'below'/'above' end travelling
    // vertically, so the arrow can reach a mark without crossing another one.
    type Approach = 'side' | 'below' | 'above';
    const add = (id: string, el: HTMLElement | undefined, tx: number, ty: number, on: boolean, approach: Approach = 'side') => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      // Only when callouts sit beside the phone, not stacked under it.
      const left = r.right <= p.left + 4;
      const right = r.left >= p.right - 4;
      if (!left && !right) return;
      const dir = left ? 1 : -1;
      const sx = (left ? r.right : r.left) - s.left;
      const sy = r.top + Math.min(34, r.height / 2) - s.top;
      const ex = tx - s.left;
      const ey = ty - s.top;
      const lead = Math.max(Math.abs(ex - sx) * 0.5, 50);
      const c1 = `${sx + dir * lead} ${sy}`;
      const c2 =
        approach === 'below'
          ? `${ex} ${ey + Math.max(50, Math.abs(sy - ey) * 0.6)}`
          : approach === 'above'
            ? `${ex} ${ey - Math.max(50, Math.abs(sy - ey) * 0.6)}`
            : `${ex - dir * Math.max(lead * 0.6, 40)} ${ey}`;
      next.push({ id, on, d: `M ${sx} ${sy} C ${c1}, ${c2}, ${ex} ${ey}` });
    };

    const onLeft = (el: HTMLElement | undefined) => Boolean(el && el.getBoundingClientRect().right <= p.left + 4);

    edits.forEach((e) => {
      const el = calloutRefs.current.get(e.findingId);
      if (e.on && e.method === 'crop') {
        const side = cropSide(e);
        const tx = side === 'right' ? f.right - 3 : f.left + 3;
        const ty = side === 'bottom' ? f.bottom - 3 : side === 'top' ? f.top + 3 : f.top + f.height / 2;
        return add(e.findingId, el, tx, ty, true);
      }
      const mark = stage.querySelector<HTMLElement>(`[data-change="${e.findingId}"]`);
      if (mark) {
        const m = mark.getBoundingClientRect();
        const toLeft = onLeft(el);
        // Is another changed area between this one and the photo's edge it faces?
        const blocked = [...stage.querySelectorAll<HTMLElement>('[data-change]')].some((o) => {
          if (o === mark) return false;
          const b = o.getBoundingClientRect();
          const between = toLeft ? b.right <= m.left + 2 : b.left >= m.right - 2;
          return between && b.top < m.bottom && b.bottom > m.top;
        });
        if (!blocked) return add(e.findingId, el, toLeft ? m.left : m.right, m.top + m.height / 2, e.on);
        const r = el?.getBoundingClientRect();
        const fromBelow = !r || r.top + 34 > m.bottom;
        return add(e.findingId, el, m.left + m.width / 2, fromBelow ? m.bottom : m.top, e.on, fromBelow ? 'below' : 'above');
      }
      const box = mapBox(e.box, crop);
      if (box) {
        const x = onLeft(el) ? box.x : box.x + box.w;
        add(e.findingId, el, f.left + x * f.width, f.top + (box.y + box.h / 2) * f.height, e.on);
      }
    });
    if (cap && hasCaption) {
      const c = cap.getBoundingClientRect();
      const el = calloutRefs.current.get('caption');
      add('caption', el, onLeft(el) ? c.left + 4 : c.right - 12, c.top + 12, captionOn);
    }
    const metaEl = calloutRefs.current.get('meta');
    add('meta', metaEl, onLeft(metaEl) ? f.left + 10 : f.right - 10, f.bottom - 10, true);
    setArrows((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
  }, [edits, crop, view, captionOn, hasCaption]);

  useLayoutEffect(() => {
    measure();
    // The new photo and markers can take a moment to settle after an edit.
    const a = window.setTimeout(measure, 120);
    const b = window.setTimeout(measure, 450);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [measure, rendered, finalCaption]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(stage);
    const screen = stage.querySelector('.phone-screen');
    const onScroll = () => measure();
    screen?.addEventListener('scroll', onScroll, { passive: true });
    stage.addEventListener('load', onScroll, true);
    // Arrows settle once the page has finished moving into place.
    const t = window.setTimeout(measure, 650);
    return () => {
      ro.disconnect();
      screen?.removeEventListener('scroll', onScroll);
      stage.removeEventListener('load', onScroll, true);
      clearTimeout(t);
    };
  }, [measure]);

  const update = (id: string, patch: Partial<PhotoEdit>) =>
    setEdits((all) => all.map((e) => (e.findingId === id ? { ...e, ...patch } : e)));

  const download = () => {
    const url = remaking ? (remake.status === 'done' ? remake.url : null) : rendered?.url;
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    const base = photo.name.replace(/\.[^.]+$/, '') || 'photo';
    a.download = `${base}-breadcrumbs-safer.jpg`;
    document.body.append(a);
    a.click();
    a.remove();
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(finalCaption);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  /* ---------- When to post ---------- */
  const cap = meta.capture;
  const taken = cap ? (captureInstant(cap.raw, cap.offset) ?? clockAsLocal(cap.raw)) : null;
  const sinceTaken = taken != null ? meta.addedAt - taken : null;
  const recent = sinceTaken != null && sinceTaken >= 0 && sinceTaken <= SIX_HOURS;
  const byId = new Map(analysis.findings.map((f, i) => [f.id, i + 1]));
  const placeClues = analysis.inferences[0]?.evidence ?? [];
  const routineIds = [
    ...new Set([
      ...analysis.inferences.filter((i) => /week|routine|regular|every|usual/i.test(i.claim)).flatMap((i) => i.evidence),
      ...analysis.findings.filter((f) => /routine|weekly|day and time|day of the week/i.test(f.label)).map((f) => f.id),
    ]),
  ];
  const clueTags = (ids: string[]) =>
    ids
      .filter((id) => byId.has(id))
      .map((id) => (
        <span key={id} className="clue-tag">
          <span aria-hidden="true">{byId.get(id)}</span>
          {analysis.findings.find((f) => f.id === id)?.label}
        </span>
      ));

  const delay = (n: number) => ({ animationDelay: `${0.35 + n * 0.12}s` });

  const editCallout = (e: PhotoEdit) => (
            <li
              key={e.findingId}
              ref={(el) => {
                if (el) calloutRefs.current.set(e.findingId, el);
                else calloutRefs.current.delete(e.findingId);
              }}
              className="callout"
              data-on={e.on || undefined}
              data-active={active === e.findingId || undefined}
              style={delay(numberOf(e.findingId) - 1)}
              onPointerEnter={() => setActive(e.findingId)}
              onPointerLeave={() => setActive(null)}
            >
              <span className="callout-n" aria-hidden="true">
                {numberOf(e.findingId)}
              </span>
              <div className="callout-body">
                <p className="callout-title">
                  {remaking ? 'Replaced' : e.on ? verbs[e.method] : 'Kept'} the {lowerFirst(e.label)}
                </p>
                <p className="callout-why">From clue {e.n}</p>
                {!remaking && (
                <div className="callout-controls">
                  <div className="seg" role="group" aria-label={`How to edit the ${lowerFirst(e.label)}`}>
                    {(['erase', 'blur', 'crop'] as Method[])
                      .filter((m) => m !== 'crop' || e.canCrop)
                      .map((m) => (
                        <button
                          key={m}
                          type="button"
                          aria-pressed={e.on && e.method === m}
                          onClick={() => update(e.findingId, { method: m, on: true })}
                        >
                          {methodNames[m]}
                        </button>
                      ))}
                  </div>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={e.on}
                      onChange={(ev) => update(e.findingId, { on: ev.target.checked })}
                    />
                    <span className="switch-track" aria-hidden="true" />
                    <span className="visually-hidden">Apply this edit</span>
                  </label>
                </div>
                )}
              </div>
            </li>
  );

  const captionCallout = (
            <li
              ref={(el) => {
                if (el) calloutRefs.current.set('caption', el);
                else calloutRefs.current.delete('caption');
              }}
              className="callout"
              data-on={captionOn || undefined}
              style={delay(numberOf('caption') - 1)}
            >
              <span className="callout-n" aria-hidden="true">
                {numberOf('caption')}
              </span>
              <div className="callout-body">
                <p className="callout-title">{captionOn ? 'Rewrote the caption' : 'Kept your caption'}</p>
                {removed.length > 0 && (
                  <p className="callout-why">
                    Leaves out{' '}
                    {removed.map((f, i) => (
                      <span key={f.id}>
                        <s>{f.phrase}</s>
                        {i < removed.length - 2 ? ', ' : i === removed.length - 2 ? ' and ' : ''}
                      </span>
                    ))}
                  </p>
                )}
                <label className="visually-hidden" htmlFor="safer-caption">
                  Safer caption
                </label>
                <textarea
                  id="safer-caption"
                  className="caption-input caption-input--small"
                  rows={3}
                  value={saferCaption}
                  disabled={!captionOn}
                  onChange={(ev) => setSaferCaption(ev.target.value)}
                />
                <div className="callout-controls">
                  <span className="callout-why">Edit it however you like</span>
                  <label className="switch">
                    <input type="checkbox" checked={captionOn} onChange={(ev) => setCaptionOn(ev.target.checked)} />
                    <span className="switch-track" aria-hidden="true" />
                    <span className="visually-hidden">Use the rewritten caption</span>
                  </label>
                </div>
              </div>
            </li>
          
  );

  const metaCallout = (
          <li
            ref={(el) => {
              if (el) calloutRefs.current.set('meta', el);
              else calloutRefs.current.delete('meta');
            }}
            className="callout"
            data-on
            style={delay(numberOf('meta') - 1)}
          >
            <span className="callout-n" aria-hidden="true">
              {numberOf('meta')}
            </span>
            <div className="callout-body">
              <p className="callout-title">Removed hidden photo data</p>
              <p className="callout-why">
                {hidden.length
                  ? `Your file had ${hidden.join(' and ')}${meta.fictional ? ' (fictional, for this example)' : ''}. The download leaves it out.`
                  : 'This file had no capture time or location, and the download won’t add any.'}
              </p>
            </div>
          </li>
  );

  return (
    <div className="safer">
      <div className="stage" ref={stageRef}>
        <ol className="callouts callouts--left" aria-label="Changes, left of the phone">
          {leftEdits.length === 0 && edits.length === 0 && (
            <li className="callout callout--empty">
              <p className="callout-title">No photo edits needed</p>
              <p className="callout-why">Nothing in the photo itself was flagged.</p>
            </li>
          )}
          {leftEdits.map((e) => editCallout(e))}
          {captionSide === 'left' && captionCallout}
          {metaSide === 'left' && metaCallout}
        </ol>

        <div className="stage-phone">
          {remakeOn && (
            <div className="seg seg--mode" role="group" aria-label="How to make the photo safer">
              <button type="button" aria-pressed={mode === 'remake'} onClick={() => setMode('remake')}>
                AI remake
              </button>
              <button type="button" aria-pressed={mode === 'spots'} onClick={() => setMode('spots')}>
                Edit spots
              </button>
            </div>
          )}
          <div className="seg seg--view" role="group" aria-label="Preview">
            <button type="button" aria-pressed={view === 'before'} onClick={() => setView('before')}>
              Before
            </button>
            <button type="button" aria-pressed={view === 'after'} onClick={() => setView('after')}>
              After
            </button>
          </div>
          <div className="phone-wrap" data-view={view}>
            <Phone
              photo={shownPhoto}
              caption={view === 'before' ? caption : finalCaption}
              findings={view === 'before' ? [] : marks}
              active={active}
              onSelect={(id) => setActive(active === id ? null : id)}
              scanning={
                (!shownPhoto || (remaking ? remake.status === 'loading' : busy && modelReady && erasing)) && !renderError
              }
              mode="changes"
            />
          </div>
          <div className="stage-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={download}
              disabled={remaking ? remake.status !== 'done' : !rendered || busy}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v12M7 11l5 5 5-5M4 19.5h16" /></svg>
              Download safer photo
            </button>
            {hasCaption && (
              <button type="button" className="btn btn-ghost" onClick={copy}>
                {copied ? 'Caption copied' : 'Copy caption'}
              </button>
            )}
          </div>
          {remaking && (remake.status === 'done' || remake.status === 'error') && (
            <button type="button" className="text-btn" onClick={() => setVariant((v) => v + 1)}>
              {remake.status === 'error' ? 'Try the AI remake again' : 'Not quite right? Try another version'}
            </button>
          )}
          <p className="stage-note" role="status" aria-live="polite">
            {remaking && remake.status === 'loading'
              ? 'Remaking your photo: you stay exactly as you are, the clues around you are swapped out. This takes about 20 seconds.'
              : remaking && remake.status === 'error'
                ? remake.message
                : renderError
              ? 'The safer photo couldn’t be made in this browser.'
              : busy && modelReady && erasing
                ? 'Repainting the erased spots…'
                : erasing && lama.status === 'preparing'
                  ? 'Getting the AI repainter ready. Erased spots will update in a moment.'
                : copied
                ? 'Caption copied. Paste it when you post.'
                : 'A JPEG with your edits and no hidden time or location data.'}
          </p>
        </div>

        <ol className="callouts callouts--right" aria-label="Changes, right of the phone">
          {rightEdits.map((e) => editCallout(e))}
          {captionSide === 'right' && captionCallout}
          {metaSide === 'right' && metaCallout}
        </ol>

        <svg className="arrows" aria-hidden="true">
          <defs>
            <marker id="arrowhead" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" />
            </marker>
          </defs>
          {arrows.map((a, i) => (
            <path
              key={a.id}
              d={a.d}
              pathLength={1}
              className="arrow"
              data-on={a.on || undefined}
              data-active={active === a.id || undefined}
              markerEnd="url(#arrowhead)"
              style={{ animationDelay: `${0.55 + i * 0.12}s` }}
            />
          ))}
        </svg>
      </div>

      {(analysis.retakeTips?.length ?? 0) > 0 && (
        <section className="reveal-block retake" aria-labelledby="retake-title">
          <h2 id="retake-title">Or take it again</h2>
          <p className="block-lede">
            The best edit is the one you don’t need. Next time, a small change in where you stand keeps these clues out of
            the photo.
          </p>
          <ol className="advice">
            {analysis.retakeTips!.map((t, i) => (
              <li key={i} className="advice-card retake-card">
                <span className="retake-n" aria-hidden="true">
                  {i + 1}
                </span>
                <p>{t.tip}</p>
                {t.evidence.length > 0 && (
                  <p className="advice-based">
                    <span>Keeps out</span>
                    {clueTags(t.evidence)}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="reveal-block when" aria-labelledby="when-title">
        <h2 id="when-title">When to post</h2>
        <div className="advice">
          {recent && sinceTaken != null && (
            <article className="advice-card">
              <h3>Post after you leave</h3>
              <p>
                Your photo was taken {gap(taken!, meta.addedAt)} before you added it here{meta.fictional ? ' (fictional time)' : ''}
                , so posting now could show where you are right now. Waiting until you’ve left keeps the moment without giving
                away where you are.
              </p>
              <p className="advice-based">
                <span>Based on</span>
                <span className="clue-tag">When it was taken</span>
                {clueTags(placeClues)}
              </p>
            </article>
          )}
          {!cap && (
            <article className="advice-card">
              <h3>Still there? Post after you leave</h3>
              <p>
                Your photo doesn’t say when it was taken. If you’re still at this place, posting once you’ve left stops it
                showing where you are right now.
              </p>
              <p className="advice-based">
                <span>Based on</span>
                <span className="clue-tag">No capture time in the file</span>
                {clueTags(placeClues)}
              </p>
            </article>
          )}
          {routineIds.length > 0 && (
            <article className="advice-card">
              <h3>Leave out the class details, or share with Close Friends</h3>
              <p>
                These clues suggest a regular routine, which tells people where you’ll be next time too. Removing the venue,
                day and time{hasCaption && captionOn ? ' (your rewritten caption already does)' : ''}, or sharing only with
                Close Friends, keeps that between you and people you know.
              </p>
              <p className="advice-based">
                <span>Based on</span>
                {clueTags(routineIds)}
              </p>
            </article>
          )}
          {!recent && cap && routineIds.length === 0 && (
            <article className="advice-card">
              <h3>Timing looks fine</h3>
              <p>
                This photo was taken a while before you added it, and nothing suggests a regular routine, so posting now
                shouldn’t show where you are right now.
              </p>
            </article>
          )}
        </div>
      </section>
    </div>
  );
}
