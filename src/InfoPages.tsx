// "How it works" and "For parents": two short reading pages in the landing
// page's world. The steps hang off an ink leader line, like the clue labels in
// the studio scene, and the example clues use the same plum labels.
import { useEffect, type ReactNode } from 'react';
import SiteNav from './SiteNav';

function Chip({ label, note }: { label: string; note: string }) {
  return (
    <span className="chip">
      <span className="chip-label">{label}</span>
      <small>{note}</small>
    </span>
  );
}

function Step({ title, children, chips }: { title: string; children: ReactNode; chips?: ReactNode }) {
  return (
    <li className="step">
      <span className="step-dot" aria-hidden="true" />
      <h2>{title}</h2>
      {children}
      {chips && <p className="chips">{chips}</p>}
    </li>
  );
}

function Arrow() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M3.5 10h12M10.5 4.5 16 10l-5.5 5.5" />
    </svg>
  );
}

function ReadPage({ title, children }: { title: string; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · Breadcrumbs`;
  }, [title]);
  return (
    <div className="page read-page">
      <a className="skip" href="#main">Skip to the page</a>
      <SiteNav />
      <main id="main" className="read">
        {children}
      </main>
    </div>
  );
}

function End({ line, other }: { line: string; other: { href: string; label: string } }) {
  return (
    <section className="read-end" aria-label="Next">
      <p className="read-end-line">{line}</p>
      <div className="read-end-actions">
        <a className="cta" href="/check">
          Check your post’s safety
          <Arrow />
        </a>
        <a className="text-link" href={other.href}>{other.label}</a>
      </div>
    </section>
  );
}

export function HowItWorks() {
  return (
    <ReadPage title="How it works">
      <header className="read-hero">
        <h1>Look before you post, in three small steps.</h1>
        <p className="lede">
          Breadcrumbs reads your photo and caption the way a stranger might, then lets you choose what stays in.
        </p>
      </header>

      <ol className="trail">
        <Step title="Add your photo and caption">
          <p>
            Open the checker, choose the photo you’re about to share and add the caption you plan to use. Press{' '}
            <b>Check for clues</b>. It takes up to a minute, and nothing gets posted.
          </p>
        </Step>

        <Step
          title="Read the clues"
          chips={
            <>
              <Chip label="Studio name on the wall" note="Names where you train" />
              <Chip label="“every Wednesday, 6pm”" note="Says when you’ll be there" />
            </>
          }
        >
          <p>
            Each clue is pointed out on your photo or in your caption, with a line on what it gives away. Breadcrumbs then
            shows what the clues could reveal together, how sure someone could be, and whether the file itself stores a
            time or place.
          </p>
        </Step>

        <Step title="Decide what stays">
          <p>
            For each clue, choose <b>Crop</b>, <b>Blur</b> or <b>Erase</b>, or switch the edit off and leave it in.
            Compare before and after, then download your photo without its hidden data. If the caption says too much, use
            the rewrite or edit it your way. Still there? Post after you leave.
          </p>
        </Step>
      </ol>

      <End line="Breadcrumbs points things out. You decide what to post, and when." other={{ href: '/for-parents', label: 'Sharing photos of your children?' }} />
    </ReadPage>
  );
}

export function ForParents() {
  return (
    <ReadPage title="For parents">
      <header className="read-hero">
        <h1>Share the moment, not the school gate.</h1>
        <p className="lede">
          A photo of your child can say where they learn, play and spend their afternoons. The same check works for
          family photos too.
        </p>
      </header>

      <section className="read-block" aria-labelledby="giveaways">
        <h2 id="giveaways">What a background can give away</h2>
        <ul className="giveaways">
          <li>
            <Chip label="School badge" note="A crest on a jumper or bag" />
            <p>Crests are easy to look up, and many are unique to one school.</p>
          </li>
          <li>
            <Chip label="Uniform" note="Colours, ties, a logo" />
            <p>A colour and a stripe can narrow it down to a few schools near you.</p>
          </li>
          <li>
            <Chip label="Sign behind them" note="Gate, club banner, street" />
            <p>A name in the background says exactly where the photo was taken.</p>
          </li>
        </ul>
        <p className="read-note">
          On its own, a green jumper says little. Next to “first day of Year 3!” and a gate behind it, it says a lot more.
        </p>
      </section>

      <ol className="trail">
        <Step title="Check the photo before you share it">
          <p>
            Open the checker, add the photo and the caption you plan to use, and press <b>Check for clues</b>.
            Breadcrumbs points to anything that could show where your child goes.
          </p>
        </Step>
        <Step title="Choose a fix for each clue">
          <p>
            Pick <b>Crop</b>, <b>Blur</b> or <b>Erase</b>, or leave a clue in if you’re happy with it. Compare before and
            after, then download the safer copy and share that one.
          </p>
        </Step>
      </ol>

      <section className="example" aria-labelledby="example-title">
        <h2 id="example-title">If a clue is flagged</h2>
        <div className="example-flow">
          <Chip label="Crest on the school jumper" note="Could show which school" />
          <span className="example-arrow" aria-hidden="true">
            <Arrow />
          </span>
          <span className="decision">Blur it</span>
        </div>
        <p>
          Choose <b>Blur</b> for that clue. The crest goes soft and your child’s smile stays as it is. Check the before and
          after, download it, and post that version. If the caption names the school, use the rewrite: “first day at
          Hollin Brook Primary” becomes “first day of Year 3”.
        </p>
      </section>

      <End line="You know your family best. Breadcrumbs only points things out; what you share is up to you." other={{ href: '/how-it-works', label: 'How the check works' }} />
    </ReadPage>
  );
}
