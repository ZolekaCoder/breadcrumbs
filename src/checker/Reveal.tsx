import { gap, captureInstant, clockAsLocal, formatClock, formatLocal } from './meta';
import type { Analysis, Finding, Photo, Placement, Timetable } from './types';

type Props = {
  analysis: Analysis;
  photo: Photo;
  active: string | null;
  onPick: (id: string) => void;
  timetable: Timetable | null;
  timetableStatus: 'idle' | 'loading' | 'done' | 'error';
  timetableError: string | null;
  onVerify: () => void;
  placement: Placement | null;
  placementStatus: 'idle' | 'loading' | 'done' | 'error';
};

const confidenceText = {
  likely: 'Likely',
  possible: 'Possible',
  speculative: 'A guess',
} as const;

function ClueChip({ f, n, active, onPick }: { f: Finding; n: number; active: boolean; onPick: (id: string) => void }) {
  return (
    <button type="button" className="chip" aria-pressed={active} onClick={() => onPick(f.id)}>
      <span className="chip-n" aria-hidden="true">
        {n}
      </span>
      {f.label}
      <span className="visually-hidden">, clue {n}</span>
    </button>
  );
}

function TimeAndPlace({ photo }: { photo: Photo }) {
  const { meta } = photo;
  const cap = meta.capture;
  const instant = cap ? captureInstant(cap.raw, cap.offset) : null;
  const guess = cap && !instant ? clockAsLocal(cap.raw) : null;
  const when = instant ? gap(instant, meta.addedAt) : guess ? gap(guess, meta.addedAt) : null;
  const source = meta.fictional ? 'Fictional metadata for this example' : `From the photo file (${cap?.field})`;

  return (
    <section className="reveal-block" aria-labelledby="meta-title">
      <h2 id="meta-title">Time and place saved in the photo</h2>
      <p className="block-lede">
        Photos can carry hidden details, such as when and where they were taken. We read them here in your browser; they’re
        not sent anywhere.
      </p>
      <dl className="facts">
        <div className="fact">
          <dt>When it was taken</dt>
          {cap ? (
            <dd>
              <b>{formatClock(cap.raw)}</b>
              {instant ? (
                <span className="fact-sub">
                  {cap.offset && `Time zone ${cap.offset}. `}
                  {when && `Taken ${when} before you added it here.`}
                </span>
              ) : (
                <span className="fact-sub fact-warn">
                  The camera didn’t record a time zone, so this is its clock time and the exact moment is uncertain.
                  {when && ` If it was taken in your time zone, that’s ${when} before you added it here.`}
                </span>
              )}
              <span className="fact-source">Source: {source}</span>
            </dd>
          ) : (
            <dd>
              <b>Not saved in this file</b>
              <span className="fact-sub">
                There’s no capture time in the photo, which is common for screenshots, edited photos and images saved from
                apps. We can’t tell when it was taken.
              </span>
              <span className="fact-source">Source: checked the photo file; nothing found</span>
            </dd>
          )}
        </div>

        <div className="fact">
          <dt>Where it was taken</dt>
          {meta.gps ? (
            <dd>
              <b>
                Exact location saved: {meta.gps.lat.toFixed(5)}, {meta.gps.lon.toFixed(5)}
              </b>
              <span className="fact-sub fact-warn">
                Anyone with the original file could find this spot on a map. Many apps remove it when you post, but not all
                do.
              </span>
              <span className="fact-source">Source: From the photo file (GPS)</span>
            </dd>
          ) : (
            <dd>
              <b>No location saved in this file</b>
              <span className="fact-sub">The photo doesn’t carry GPS coordinates.</span>
              <span className="fact-source">
                Source: {meta.fictional ? 'Fictional metadata for this example' : 'checked the photo file; nothing found'}
              </span>
            </dd>
          )}
        </div>

        <div className="fact">
          <dt>When you added it to Breadcrumbs</dt>
          <dd>
            <b>{formatLocal(meta.addedAt)}</b>
            <span className="fact-sub">This is when you uploaded it here, not when it was taken.</span>
            <span className="fact-source">Source: this device’s clock</span>
          </dd>
        </div>
      </dl>
    </section>
  );
}

const levelNames = { venue: 'Venue', road: 'Road', suburb: 'Suburb', city: 'City or town', country: 'Country' } as const;

function WhereAndWhen({ placement, status }: { placement: Placement | null; status: Props['placementStatus'] }) {
  return (
    <section className="reveal-block" aria-labelledby="place-title" aria-busy={status === 'loading'}>
      <h2 id="place-title">Where and when someone could place you</h2>
      {status === 'loading' && (
        <div className="placing">
          <div className="typing" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <p className="block-lede" role="status">
            Looking up what a stranger could find: the venue, its road and suburb, and the time of day from the light. This
            can take a minute.
          </p>
        </div>
      )}
      {status === 'error' && (
        <p className="note note-warn">We couldn’t work out where and when right now. The clues below still apply.</p>
      )}
      {status === 'done' && placement && (
        <>
          <p className="block-lede">
            {placement.summary}
            {placement.fictional && <span className="tag tag-quiet tag-inline">Fictional</span>}
          </p>
          {placement.place.length > 0 && (
            <dl className="facts placed">
              {placement.place.map((p) => (
                <div className="fact" key={p.level + p.value}>
                  <dt>{levelNames[p.level]}</dt>
                  <dd>
                    <span className="placed-top">
                      <b>{p.value}</b>
                      <span className="confidence" data-level={p.confidence}>
                        {confidenceText[p.confidence]}
                      </span>
                    </span>
                    <span className="fact-sub">{p.evidence}</span>
                    {p.source_url && (
                      <a className="fact-source" href={p.source_url} target="_blank" rel="noreferrer noopener">
                        Source: {new URL(p.source_url).hostname.replace(/^www\./, '')}
                      </a>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <div className="fact time-of-day">
            <dt>Time of day in the photo</dt>
            <dd>
              <span className="placed-top">
                <b>{placement.timeOfDay.estimate}</b>
                <span className="confidence" data-level={placement.timeOfDay.confidence}>
                  {confidenceText[placement.timeOfDay.confidence]}
                </span>
              </span>
              <ul className="evidence-list">
                {placement.timeOfDay.evidence.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
              <span className="fact-source">Source: judged from the photo and caption, not the file’s data</span>
            </dd>
          </div>
        </>
      )}
    </section>
  );
}

export default function Reveal({
  analysis,
  photo,
  active,
  onPick,
  timetable,
  timetableStatus,
  timetableError,
  onVerify,
  placement,
  placementStatus,
}: Props) {
  const byId = new Map(analysis.findings.map((f, i) => [f.id, { f, n: i + 1 }]));

  return (
    <>
      {placementStatus !== 'idle' && <WhereAndWhen placement={placement} status={placementStatus} />}

      <section className="reveal-block" aria-labelledby="inferences-title">
        <h2 id="inferences-title">Put together, your clues could show</h2>
        {analysis.inferences.length === 0 ? (
          <p className="block-lede">
            {analysis.findings.length === 0
              ? 'We didn’t find clues to combine, so there’s nothing more someone could work out from this post.'
              : 'These clues don’t add up to anything more specific on their own.'}
          </p>
        ) : (
          <ol className="inferences">
            {analysis.inferences.map((inf) => (
              <li key={inf.id} className="inference">
                <div className="inference-top">
                  <span className="confidence" data-level={inf.confidence}>
                    {confidenceText[inf.confidence]}
                  </span>
                </div>
                <p className="inference-claim">{inf.claim}</p>
                <div className="inference-evidence">
                  <span className="evidence-label">Based on</span>
                  <span className="chips">
                    {inf.evidence.map((id) => {
                      const hit = byId.get(id);
                      return hit ? <ClueChip key={id} f={hit.f} n={hit.n} active={active === id} onPick={onPick} /> : null;
                    })}
                  </span>
                </div>
                <p className="inference-doubt">
                  <b>What’s uncertain:</b> {inf.uncertainty}
                </p>
              </li>
            ))}
          </ol>
        )}
        {!analysis.photoChecked && (
          <p className="note note-warn">Only the caption was checked, so these are cautious readings of your words alone.</p>
        )}
      </section>

      {analysis.venue && (
        <section className="reveal-block" aria-labelledby="timetable-title">
          <h2 id="timetable-title">Check {analysis.venue}’s timetable</h2>
          {timetableStatus !== 'done' && (
            <>
              <p className="block-lede">
                Someone could look up the venue’s public timetable and compare it with your post. We can do the same, to show
                you what they’d find. Only the venue’s name is searched, never your words or names.
              </p>
              <button type="button" className="btn btn-ghost" onClick={onVerify} disabled={timetableStatus === 'loading'}>
                {timetableStatus === 'loading' ? (
                  <>
                    <span className="spinner spinner-dark" aria-hidden="true" />
                    Checking the timetable…
                  </>
                ) : (
                  'Check the official timetable'
                )}
              </button>
              {timetableError && <p className="note note-warn">{timetableError}</p>}
            </>
          )}

          {timetableStatus === 'done' && timetable && (
            <div className="timetable">
              {timetable.found && timetable.source ? (
                <p className="timetable-source">
                  Checked:{' '}
                  {timetable.source.url ? (
                    <a href={timetable.source.url} target="_blank" rel="noreferrer noopener">
                      {timetable.source.title}
                    </a>
                  ) : (
                    <b>{timetable.source.title}</b>
                  )}
                  {timetable.fictional && <span className="tag tag-quiet">Fictional</span>}
                </p>
              ) : (
                <p className="timetable-source">
                  <b>No official timetable found.</b>
                </p>
              )}
              <p className="block-lede">{timetable.note}</p>

              {timetable.matches.length > 0 && (
                <ul className="matches">
                  {timetable.matches.map((m, i) => (
                    <li key={i} className="match">
                      <span className="tag tag-match">
                        Timetable match{m.kind === 'class_time' ? ': class time' : m.kind === 'instructor' ? ': instructor' : ''}
                      </span>
                      <span className="match-row">
                        <span className="match-k">Your post</span>
                        <span>{m.post_detail}</span>
                      </span>
                      <span className="match-row">
                        <span className="match-k">Timetable</span>
                        <span>{m.timetable_entry}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {timetable.speculative.length > 0 && (
                <ul className="speculative">
                  {timetable.speculative.map((s, i) => (
                    <li key={i}>
                      <span className="tag tag-guess">Speculative</span>
                      <b>{s.claim.replace(/[.\s]+$/, '')}.</b> {s.why}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      <TimeAndPlace photo={photo} />
    </>
  );
}
