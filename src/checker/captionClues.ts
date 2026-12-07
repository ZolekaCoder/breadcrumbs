import type { Finding, Inference } from './types';

// Used only when photo analysis is unavailable: simple, explainable checks on
// the caption so the person still gets something useful.
const rules: { re: RegExp; label: string; detail: string }[] = [
  {
    re: /\b(every|each)\s+(mon|tues|wednes|thurs|fri|satur|sun)day\b|#every\w+|\bas usual\b|\bweekly\b|\bevery (morning|evening|week)\b/i,
    label: 'Sounds like a routine',
    detail: 'Words like this suggest you’re in the same place at the same time each week.',
  },
  {
    re: /\b(mon|tues|wednes|thurs|fri|satur|sun)day\b(\s+(morning|evening|night|\d{1,2}(:\d{2})?\s?(am|pm)?))?/i,
    label: 'Day of the week',
    detail: 'Naming the day can show when you’re usually there.',
  },
  {
    re: /\b\d{1,2}(:\d{2})?\s?(am|pm)\b|\b\d{1,2}:\d{2}\b/i,
    label: 'Time of day',
    detail: 'A time can show when you’re usually there.',
  },
  {
    re: /@[\w.]+/,
    label: 'Tagged account',
    detail: 'If this account belongs to a place, it shows where you are.',
  },
  {
    re: /#(?!every)\w*(studio|gym|pilates|yoga|cafe|coffee|school|club|fitness)\w*/i,
    label: 'Venue hashtag',
    detail: 'This hashtag may name the place you’re at.',
  },
];

export function captionClues(caption: string): Finding[] {
  const out: Finding[] = [];
  const taken: [number, number][] = [];
  for (const r of rules) {
    const m = r.re.exec(caption);
    if (!m) continue;
    const start = m.index;
    const end = start + m[0].length;
    if (taken.some(([a, b]) => start < b && end > a)) continue;
    taken.push([start, end]);
    out.push({ id: `c${out.length + 1}`, source: 'caption', label: r.label, detail: r.detail, phrase: m[0] });
  }
  return out;
}

/** Without the photo check, only a cautious reading of the caption is possible. */
export function captionInferences(findings: Finding[]): Inference[] {
  const timing = findings.filter((f) => /routine|day|time/i.test(f.label));
  const place = findings.filter((f) => /venue|tagged/i.test(f.label));
  const out: Inference[] = [];
  if (place.length) {
    out.push({
      id: 'h1',
      claim: 'Your caption may name or tag the place you’re at.',
      evidence: place.map((f) => f.id),
      confidence: 'possible',
      uncertainty: 'This is based on the words alone. Whether the tag or hashtag is really a place wasn’t checked.',
    });
  }
  if (timing.length) {
    out.push({
      id: 'h2',
      claim: 'Your caption could show when you’re usually somewhere.',
      evidence: timing.map((f) => f.id),
      confidence: place.length ? 'possible' : 'speculative',
      uncertainty: 'Without the photo check, there’s nothing to say where. Someone would need other clues to use this.',
    });
  }
  return out;
}
