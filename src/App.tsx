import StudioClues from './StudioClues';
import polaroid from './assets/scene/polaroid.webp';
import Checker from './checker/Checker';
import { ForParents, HowItWorks } from './InfoPages';
import SiteNav, { currentPath } from './SiteNav';

export default function App() {
  switch (currentPath()) {
    case '/check':
      return <Checker />;
    case '/how-it-works':
      return <HowItWorks />;
    case '/for-parents':
      return <ForParents />;
    default:
      return <Landing />;
  }
}

function Landing() {
  return (
    <div className="page">
      <a className="skip" href="#clues">Skip to the clues</a>
      <SiteNav />

      <main>
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <h1 id="hero-title">What if you’re posting more than you realise?</h1>
            <p className="lede">Spot the clues in your posts that could give away where you are.</p>
            <a className="cta" href="/check">
              Check your post’s safety
              <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                <path d="M3.5 10h12M10.5 4.5 16 10l-5.5 5.5" />
              </svg>
            </a>
          </div>
          <img
            className="polaroid"
            src={polaroid}
            width={512}
            height={384}
            alt="A selfie of three friends after their Pilates class."
          />
        </section>

        <StudioClues />
      </main>
    </div>
  );
}
