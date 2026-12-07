import { useEffect, useRef, useState } from 'react';
import studio from './assets/scene/studio.webp';

// Positions are in the studio image's own pixels (1672 × 541).
const W = 1672;
const H = 541;

type Clue = {
  id: string;
  kind: 'pin' | 'calendar';
  text: string;
  box: [number, number, number, number]; // x, y, w, h of the label
  from: [number, number]; // where the leader line leaves the label
  to: [number, number]; // the clue itself
};

const clues: Clue[] = [
  { id: 'view', kind: 'pin', text: 'Landmark through the window', box: [30, 66, 250, 86], from: [240, 146], to: [318, 188] },
  { id: 'name', kind: 'pin', text: 'Studio name on the wall', box: [716, 110, 240, 84], from: [904, 188], to: [938, 225] },
  { id: 'times', kind: 'calendar', text: 'Class times on the board', box: [1420, 64, 236, 82], from: [1532, 140], to: [1460, 220] },
];

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

function Icon({ kind }: { kind: Clue['kind'] }) {
  return kind === 'pin' ? (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 22s7-6.6 7-12.2A7 7 0 0 0 5 9.8C5 15.4 12 22 12 22Z" />
      <circle cx="12" cy="9.8" r="2.6" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2" />
    </svg>
  );
}

export default function StudioClues() {
  const sectionRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const section = sectionRef.current;
    const scroller = scrollRef.current;
    if (!section || !scroller) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setShown(clues.length);
      return;
    }

    // On narrow screens the studio is wider than the screen: follow each clue
    // as it appears, until the visitor takes over the scrolling themselves.
    let userTookOver = false;
    const takeOver = () => (userTookOver = true);
    scroller.addEventListener('pointerdown', takeOver, { passive: true });
    scroller.addEventListener('wheel', takeOver, { passive: true });
    const follow = (i: number) => {
      if (userTookOver || scroller.scrollWidth <= scroller.clientWidth + 2) return;
      const x = (clues[i].to[0] / W) * scroller.scrollWidth;
      scroller.scrollTo({ left: x - scroller.clientWidth / 2, behavior: 'smooth' });
    };

    const timers: number[] = [];
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        clues.forEach((_, i) => {
          timers.push(
            window.setTimeout(() => {
              follow(i);
              setShown(i + 1);
            }, 600 + i * 1000),
          );
        });
      },
      { threshold: 0.35 },
    );
    io.observe(section);

    return () => {
      io.disconnect();
      timers.forEach(clearTimeout);
      scroller.removeEventListener('pointerdown', takeOver);
      scroller.removeEventListener('wheel', takeOver);
    };
  }, []);

  return (
    <section id="clues" ref={sectionRef} className="studio" aria-labelledby="clues-title" tabIndex={-1}>
      <h2 id="clues-title" className="visually-hidden">
        Three location clues in one Pilates selfie
      </h2>
      <div className="studio-scroll" ref={scrollRef}>
        <div className="studio-frame">
          <img
            src={studio}
            width={W}
            height={H}
            alt="Three friends take a selfie in a Pilates studio. Behind them: a church spire through the window, the studio's name, Rivermere Pilates, on the wall, and a board of weekly class times."
          />
          <svg className="leaders" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
            {clues.map((c, i) => (
              <g key={c.id} className="leader" data-on={i < shown || undefined}>
                <line x1={c.from[0]} y1={c.from[1]} x2={c.to[0]} y2={c.to[1]} pathLength={1} />
                <circle className="ring" cx={c.to[0]} cy={c.to[1]} r="16" />
                <circle className="dot" cx={c.to[0]} cy={c.to[1]} r="8" />
              </g>
            ))}
          </svg>
          <ol className="clue-list">
            {clues.map((c, i) => (
              <li
                key={c.id}
                className="clue"
                data-on={i < shown || undefined}
                style={{ left: pct(c.box[0], W), top: pct(c.box[1], H), width: pct(c.box[2], W), height: pct(c.box[3], H) }}
              >
                <Icon kind={c.kind} />
                <span>
                  <small>Location clue</small>
                  {c.text}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
