import { useEffect, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import Phone from './Phone';
import Reveal from './Reveal';
import Safer from './Safer';
import { captionClues, captionInferences } from './captionClues';
import { exampleAnalysis, exampleCaption, examplePlacement, exampleTimetable, makeExamplePhoto } from './example';
import { loadPhoto, photoForModel } from './image';
import type { Analysis, Photo, Placement, Timetable } from './types';
import './checker.css';

type Status = 'idle' | 'loading' | 'done';

const phases = ['Spot the clues', 'What they reveal', 'Make it safer'];

const errorText: Record<string, string> = {
  locked: 'This copy of Breadcrumbs needs an access code before it checks your own photos. The Pilates example works without one.',
  busy: 'Breadcrumbs is busy right now. Please try again in a moment.',
  declined: 'This photo couldn’t be checked. Try a different photo.',
  'too-large': 'That photo is too large to check. Try a smaller one.',
  unreadable: 'This photo format can’t be opened here. Try a JPEG or PNG.',
};

export default function Checker() {
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [caption, setCaption] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A hosted copy needs an access code before it runs checks (see server/access.ts).
  const [locked, setLocked] = useState(false);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [phase, setPhase] = useState(0);
  const [timetable, setTimetable] = useState<Timetable | null>(null);
  const [timetableStatus, setTimetableStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [timetableError, setTimetableError] = useState<string | null>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [placementStatus, setPlacementStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const run = useRef(0);
  const resultsRef = useRef<HTMLHeadingElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const phoneRef = useRef<HTMLDivElement>(null);

  // On narrow screens the phone sits above the list: bring it back into view
  // when a clue is chosen, so the person sees where it is.
  const pick = (id: string) => {
    const next = active === id ? null : id;
    setActive(next);
    const phone = phoneRef.current;
    if (!next || !phone || !window.matchMedia('(max-width: 900px)').matches) return;
    const r = phone.getBoundingClientRect();
    if (r.top < 0 || r.top > window.innerHeight * 0.5) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      phone.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
    }
  };

  useEffect(() => {
    document.title = 'Check your post · Breadcrumbs';
  }, []);

  // Free the previous upload's memory when the photo changes.
  useEffect(() => {
    const url = photo && !photo.example ? photo.url : null;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [photo]);

  // Any change to the draft makes earlier results out of date.
  const reset = () => {
    run.current++;
    setStatus('idle');
    setAnalysis(null);
    setActive(null);
    setError(null);
    setPhase(0);
    setTimetable(null);
    setTimetableStatus('idle');
    setTimetableError(null);
    setPlacement(null);
    setPlacementStatus('idle');
  };

  // Work out where and when a stranger could place the photo. It runs in the
  // background as soon as the clues are in, so step 2 is usually ready for it.
  const place = async (
    id: number,
    found: Analysis,
    modelImage: Awaited<ReturnType<typeof photoForModel>> | null,
    example: boolean,
  ) => {
    if (!found.photoChecked) return;
    setPlacementStatus('loading');
    let result: Placement;
    if (example) {
      await new Promise((r) => setTimeout(r, 2600));
      result = examplePlacement;
    } else {
      if (!modelImage) return;
      try {
        const res = await fetch('/api/locate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image: modelImage.image,
            mediaType: modelImage.mediaType,
            caption,
            clues: found.findings.map((f) => `${f.label}: ${f.detail}`),
          }),
        });
        if (!res.ok) throw new Error(String(res.status));
        result = (await res.json()) as Placement;
      } catch {
        if (id === run.current) setPlacementStatus('error');
        return;
      }
    }
    if (id !== run.current) return;
    setPlacement(result);
    setPlacementStatus('done');
  };

  // Move between steps. The photo and caption stay as they are.
  // Moving into or out of step 3 morphs the phone between its side column and
  // the centre of the page.
  const go = (next: number) => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const morph = !reduced && (next === 2 || phase === 2) && 'startViewTransition' in document;
    const apply = () => {
      setPhase(next);
      setActive(null);
    };
    // In step 3 the phone is the focus: once it has moved, bring the whole
    // stage into view.
    const focusStage = () => {
      if (next !== 2) return;
      const stage = document.querySelector('.stage');
      const top = stage ? stage.getBoundingClientRect().top + window.scrollY - 16 : 0;
      window.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
    };
    if (morph) {
      const t = document.startViewTransition(() => {
        flushSync(apply);
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
      t.finished.then(() => window.setTimeout(focusStage, 250));
    } else {
      apply();
      window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
      window.setTimeout(focusStage, 50);
    }
    requestAnimationFrame(() => titleRef.current?.focus({ preventScroll: true }));
  };

  const verify = async () => {
    if (!analysis?.venue || !photo) return;
    const id = run.current;
    setTimetableStatus('loading');
    setTimetableError(null);
    let result: Timetable;
    if (photo.example) {
      await new Promise((r) => setTimeout(r, 1800));
      result = exampleTimetable;
    } else {
      try {
        const res = await fetch('/api/verify-venue', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            venue: analysis.venue,
            caption,
            clues: analysis.findings.map((f) => `${f.label}: ${f.detail}`),
          }),
        });
        const data = await res.json().catch(() => ({ error: 'server' }));
        if (!res.ok) throw new Error(res.status === 503 ? 'unavailable' : data.error);
        result = data as Timetable;
      } catch (e) {
        if (id !== run.current) return;
        setTimetableStatus('error');
        setTimetableError(
          (e as Error).message === 'unavailable'
            ? 'Timetable checking isn’t available right now.'
            : (errorText[(e as Error).message] ?? 'The timetable couldn’t be checked. Please try again.'),
        );
        return;
      }
    }
    if (id !== run.current) return;
    setTimetable(result);
    setTimetableStatus('done');
  };

  const choose = async (file: File | undefined) => {
    if (!file) return;
    reset();
    if (!file.type.startsWith('image/')) {
      setError('Please choose a photo.');
      return;
    }
    try {
      setPhoto(await loadPhoto(file));
    } catch {
      setError(errorText.unreadable);
    }
  };

  const useExample = () => {
    reset();
    setPhoto(makeExamplePhoto());
    setCaption(exampleCaption);
  };

  const unlock = async (e: FormEvent) => {
    e.preventDefault();
    setCodeError(null);
    const r = await fetch(`/unlock?code=${encodeURIComponent(code.trim())}`).catch(() => null);
    if (!r?.ok) return setCodeError('That code isn’t right. Check it and try again.');
    setLocked(false);
    setCode('');
    void check();
  };

  const check = async () => {
    if (!photo) return;
    const id = ++run.current;
    setStatus('loading');
    setError(null);
    setActive(null);

    let result: Analysis;
    let modelImage: Awaited<ReturnType<typeof photoForModel>> | null = null;
    if (photo.example) {
      await new Promise((r) => setTimeout(r, 1400));
      result = exampleAnalysis;
    } else {
      try {
        const res = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...(modelImage = await photoForModel(photo)), caption }),
        });
        const data = await res.json().catch(() => ({ error: 'server' }));
        if (res.ok) result = data as Analysis;
        else if (res.status === 503 || res.status >= 500) {
          // Photo analysis is unavailable: still check the caption.
          const found = captionClues(caption);
          result = { findings: found, inferences: captionInferences(found), venue: null, photoChecked: false };
        } else throw new Error(data.error);
      } catch (e) {
        if (id !== run.current) return;
        setStatus('idle');
        setLocked((e as Error).message === 'locked');
        setError(errorText[(e as Error).message] ?? 'Something went wrong. Please try again.');
        return;
      }
    }
    if (id !== run.current) return;
    setAnalysis(result);
    void place(id, result, modelImage, Boolean(photo.example));
    setStatus('done');
    requestAnimationFrame(() => resultsRef.current?.focus());
  };

  const findings = analysis?.findings ?? [];
  const sentAt = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const photoCount = findings.filter((f) => f.source === 'photo').length;
  const captionCount = findings.length - photoCount;

  return (
    <div className="checker-page">
      <header className="nav checker-nav">
        <a className="wordmark" href="/" aria-label="Breadcrumbs home">
          breadcrumbs
        </a>
        <a className="back-link" href="/">
          Back to home
        </a>
      </header>

      <main className="checker" data-phase={phase}>
        <div className="checker-panel">
          <ol className="stepper" aria-label="Steps">
            {phases.map((p, i) => {
              const reachable = i === 0 || (status === 'done' && analysis);
              const inner = (
                <>
                  <span className="step-n">{i + 1}</span>
                  {p}
                </>
              );
              return (
                <li key={p} aria-current={i === phase ? 'step' : undefined} data-done={i < phase || undefined}>
                  {reachable && i !== phase ? (
                    <button type="button" className="step-btn" onClick={() => go(i)}>
                      {inner}
                    </button>
                  ) : (
                    inner
                  )}
                </li>
              );
            })}
          </ol>

          <h1 className="checker-title" ref={titleRef} tabIndex={-1}>
            {phase === 0 ? 'Check your post' : phase === 1 ? 'What your clues could reveal' : 'Make it safer'}
          </h1>
          <p className="checker-lede">
            {phase === 0
              ? 'Add the photo and caption you’re about to share. We’ll point out anything that could give away where you are or when you’re usually there.'
              : phase === 1
                ? 'One detail on its own rarely says much. Put together, clues can show where you are and when. Here’s what someone could reasonably work out, and how sure they could be.'
                : 'Keep the post you wanted, minus the clues. Choose your edits, compare before and after, then download.'}
          </p>

          {phase === 1 && analysis && photo && (
            <div className="phase-body">
              <Reveal
                analysis={analysis}
                photo={photo}
                active={active}
                onPick={pick}
                timetable={timetable}
                timetableStatus={timetableStatus}
                timetableError={timetableError}
                onVerify={verify}
                placement={placement}
                placementStatus={placementStatus}
              />
              <div className="phase-nav">
                <button type="button" className="btn btn-primary" onClick={() => go(2)}>
                  Make it safer
                  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 10h12M10.5 4.5 16 10l-5.5 5.5" /></svg>
                </button>
                <button type="button" className="text-btn" onClick={() => go(0)}>
                  Back to the clues
                </button>
              </div>
            </div>
          )}

          {phase === 2 && analysis && photo && (
            <div className="phase-body">
              <Safer photo={photo} caption={caption} analysis={analysis} />
              <div className="phase-nav">
                <button type="button" className="text-btn" onClick={() => go(1)}>
                  Back to what they reveal
                </button>
                <button type="button" className="text-btn" onClick={() => go(0)}>
                  Change the photo or caption
                </button>
              </div>
            </div>
          )}

          {phase === 0 && (
          <>

          <div className="draft">
            <div
              className="drop"
              data-dragging={dragging || undefined}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                choose(e.dataTransfer.files[0]);
              }}
            >
              <input
                id="photo"
                className="visually-hidden"
                type="file"
                accept="image/*"
                onChange={(e) => {
                  choose(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <label htmlFor="photo" className="btn btn-ghost">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" /></svg>
                {photo ? 'Choose a different photo' : 'Upload a photo'}
              </label>
              <span className="drop-hint">
                {photo ? (photo.example ? 'Using the Pilates example' : photo.name) : 'or drop one here'}
              </span>
            </div>

            <label className="field-label" htmlFor="caption">
              Caption <span>(optional)</span>
            </label>
            <textarea
              id="caption"
              className="caption-input"
              rows={4}
              maxLength={2200}
              value={caption}
              placeholder="Write the caption you plan to use"
              onChange={(e) => {
                setCaption(e.target.value);
                if (status !== 'idle' || analysis) reset();
              }}
            />

            <div className="actions">
              <button type="button" className="btn btn-primary" onClick={check} disabled={!photo || status === 'loading'}>
                {status === 'loading' ? (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    Looking for clues…
                  </>
                ) : (
                  'Check for clues'
                )}
              </button>
              {!photo?.example && (
                <button type="button" className="text-btn" onClick={useExample}>
                  Try the Pilates example
                </button>
              )}
            </div>
            {photo?.example && (
              <p className="note">
                This example is fictional. Rivermere Pilates, its timetable and Maya are made up.
              </p>
            )}
          </div>

          {status === 'loading' && (
            <div className="thread thread--typing" aria-hidden="true">
              <div className="typing">
                <span />
                <span />
                <span />
              </div>
            </div>
          )}

          <p className="status" role="status" aria-live="polite">
            {status === 'loading' ? 'Checking your photo and caption. This can take up to a minute.' : ''}
            {error}
          </p>

          {locked && (
            <form className="unlock" onSubmit={unlock}>
              <label className="field-label" htmlFor="access-code">
                Access code
              </label>
              <div className="unlock-row">
                <input
                  id="access-code"
                  className="caption-input caption-input--small"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  required
                />
                <button type="submit" className="btn btn-primary">
                  Unlock and check
                </button>
              </div>
              {codeError && <p className="unlock-error" role="alert">{codeError}</p>}
            </form>
          )}

          {status === 'done' && analysis && (
            <section className="results" aria-labelledby="results-title">
              <h2 id="results-title" ref={resultsRef} tabIndex={-1}>
                {findings.length === 0
                  ? 'No location clues found'
                  : `${findings.length} ${findings.length === 1 ? 'clue' : 'clues'} found`}
              </h2>
              <p className="results-sub">
                {findings.length === 0
                  ? analysis.photoChecked
                    ? 'Nothing in this photo or caption stood out as revealing where you are.'
                    : 'Nothing in the caption stood out.'
                  : [photoCount && `${photoCount} in the photo`, captionCount && `${captionCount} in the caption`]
                      .filter(Boolean)
                      .join(', ') + '. Select a clue to see it in your post.'}
              </p>
              {!analysis.photoChecked && (
                <p className="note note-warn">
                  Photo checking isn’t available right now, so only the caption was checked. Look over the photo yourself for
                  signs, names and landmarks.
                </p>
              )}
              {findings.length > 0 && (
                <div className="thread">
                  <p className="thread-time" aria-hidden="true">
                    <b>Today</b> {sentAt}
                  </p>
                  <ol className="findings chat">
                    {findings.map((f, i) => (
                      <li key={f.id} style={{ animationDelay: `${i * 0.35}s` }}>
                        <button
                          type="button"
                          className="bubble"
                          aria-pressed={active === f.id}
                          onClick={() => pick(f.id)}
                        >
                          <span className="bubble-top">
                            <span className="bubble-n">{i + 1}</span>
                            <b>{f.label}</b>
                          </span>
                          <span className="bubble-text">{f.detail}</span>
                          <small className="bubble-source">{f.source === 'photo' ? 'In the photo' : 'In the caption'}</small>
                        </button>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              <div className="phase-nav">
                <button type="button" className="btn btn-primary" onClick={() => go(1)}>
                  See what they reveal
                  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 10h12M10.5 4.5 16 10l-5.5 5.5" /></svg>
                </button>
              </div>
            </section>
          )}
          </>
          )}
        </div>

        {phase !== 2 && (
        <div className="checker-phone" ref={phoneRef}>
          <Phone
            photo={photo}
            caption={caption}
            findings={findings}
            active={active}
            onSelect={(id) => setActive(active === id ? null : id)}
            scanning={status === 'loading'}
          />
        </div>
        )}
      </main>
    </div>
  );
}
