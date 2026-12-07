import examplePhoto from '../assets/scene/example-post.jpg';
import { localOffset, toRaw } from './meta';
import type { Method } from './edits';
import type { Analysis, Photo, Placement, Timetable } from './types';

// A fictional example. Rivermere Pilates, Maya and everything here are made up.
const W = 1220;
const H = 471;
const box = (x: number, y: number, w: number, h: number) => ({ x: x / W, y: y / H, w: w / W, h: h / H });

export const exampleCaption =
  'Wednesday 6pm reformer with my girls 💜 Thanks Maya for another brutal class! #RivermerePilates #everyWednesday';

/** The example photo, "taken" 38 minutes before it was added, with fictional metadata. */
export function makeExamplePhoto(): Photo {
  const now = Date.now();
  const taken = now - 38 * 60_000;
  return {
    url: examplePhoto,
    width: W,
    height: H,
    name: 'rivermere-selfie.jpg',
    example: true,
    meta: {
      capture: { raw: toRaw(taken), field: 'DateTimeOriginal', offset: localOffset(taken) },
      gps: null,
      addedAt: now,
      fictional: true,
    },
  };
}

/** For the example, erase everything: the photo stays whole and postable. */
export const exampleMethods: Record<string, Method> = { e1: 'erase', e2: 'erase', e3: 'erase' };

export const exampleAnalysis: Analysis = {
  venue: 'Rivermere Pilates',
  saferCaption: 'Reformer with my girls 💜 Another brutal class! #pilates',
  retakeTips: [
    {
      tip: 'Turn a little to your right so the plain blue wall fills the space behind you and the studio name sits just out of shot.',
      evidence: ['e1'],
    },
    {
      tip: 'Keep the timetable board out of frame: the green arched wall beside it makes just as good a backdrop.',
      evidence: ['e2'],
    },
    {
      tip: 'Hold the phone a bit lower, or angle it away from the window, so the view outside shows only leaves and sky, not the spire.',
      evidence: ['e3'],
    },
  ],
  inferences: [
    {
      id: 'x1',
      claim: 'The studio name and the spire could reveal where you are: Rivermere Pilates.',
      evidence: ['e1', 'e6', 'e3'],
      confidence: 'likely',
      uncertainty: 'The sign and the hashtag name the studio outright. The spire only narrows down the area; on its own it wouldn’t pin it down.',
    },
    {
      id: 'x2',
      claim: 'The class timetable and your caption could reveal which class you attend: Wednesday Reformer at 18:00.',
      evidence: ['e2', 'e4'],
      confidence: 'likely',
      uncertainty: '“Wednesday 6pm reformer” lines up with one class on the board. If you went to a different session that day, this would be wrong.',
    },
    {
      id: 'x3',
      claim: 'Together, these suggest you’re at this studio at the same time every week.',
      evidence: ['e7', 'e4', 'e2'],
      confidence: 'possible',
      uncertainty: '#everyWednesday hints at a habit, but a hashtag isn’t proof you go every week.',
    },
    {
      id: 'x4',
      claim: 'Your instructor could be identified as Maya.',
      evidence: ['e5'],
      confidence: 'speculative',
      uncertainty: '“Maya” could be your instructor or a friend. If the studio lists a Maya for that class, it would confirm both the class and the teacher.',
    },
  ],
  photoChecked: true,
  findings: [
    {
      id: 'e1',
      source: 'photo',
      label: 'Studio name on the wall',
      detail: '“Rivermere Pilates” is painted on the wall behind you. Anyone can search for it.',
      box: box(668, 108, 172, 112),
    },
    {
      id: 'e2',
      source: 'photo',
      label: 'Class timetable',
      detail: 'The board lists this week’s classes, including Wednesday Reformer at 18:00.',
      box: box(1018, 78, 184, 200),
    },
    {
      id: 'e3',
      source: 'photo',
      label: 'Spire through the window',
      detail: 'The church spire outside could help someone narrow down the street.',
      box: box(14, 24, 74, 132),
    },
    {
      id: 'e4',
      source: 'caption',
      label: 'Day and time',
      detail: 'Says exactly when you’re at the studio.',
      phrase: 'Wednesday 6pm',
    },
    {
      id: 'e5',
      source: 'caption',
      label: 'Instructor’s name',
      detail: 'Instructors are often listed on a studio’s timetable, so this can confirm the class.',
      phrase: 'Thanks Maya',
    },
    {
      id: 'e6',
      source: 'caption',
      label: 'Studio hashtag',
      detail: 'Names the studio again, in words anyone can search.',
      phrase: '#RivermerePilates',
    },
    {
      id: 'e7',
      source: 'caption',
      label: 'Weekly routine',
      detail: 'Suggests you’re there at the same time every week.',
      phrase: '#everyWednesday',
    },
  ],
};

/** A fictional result for the example's timetable check. Nothing is searched. */
export const exampleTimetable: Timetable = {
  venue: 'Rivermere Pilates',
  found: true,
  fictional: true,
  source: { title: 'Rivermere Pilates · Weekly class timetable', url: null },
  matches: [
    {
      kind: 'class_time',
      post_detail: '“Wednesday 6pm reformer”',
      timetable_entry: 'Wednesday · Reformer · 18:00–18:50',
    },
    {
      kind: 'instructor',
      post_detail: '“Thanks Maya”',
      timetable_entry: 'Wednesday 18:00 Reformer is taught by Maya',
    },
  ],
  speculative: [
    {
      claim: 'That you go every Wednesday',
      why: 'The timetable shows the class runs weekly, not that you attend it each week. Only #everyWednesday suggests that.',
    },
    {
      claim: 'That you’re at the studio right now',
      why: 'That depends on when you post. Your photo’s capture time is the better guide.',
    },
  ],
  note: 'Both the class time and the instructor in your post match the studio’s own timetable, so someone could confirm which class you take.',
};

/** A fictional result for placing the example photo. Nothing is searched. */
export const examplePlacement: Placement = {
  fictional: true,
  summary:
    'Someone could place you at one studio on one road, and say you were there in the early evening, which matches the 18:00 class in your caption.',
  place: [
    {
      level: 'venue',
      value: 'Rivermere Pilates',
      confidence: 'likely',
      evidence: 'The name is on the wall behind you and in your hashtag.',
      source_url: null,
    },
    {
      level: 'road',
      value: 'Wharf Lane',
      confidence: 'likely',
      evidence: 'The studio’s own website lists its address on Wharf Lane.',
      source_url: null,
    },
    {
      level: 'suburb',
      value: 'Rivermere',
      confidence: 'likely',
      evidence: 'The listed address is in Rivermere, and the church spire through the window matches St Aldric’s on the same street.',
      source_url: null,
    },
    {
      level: 'city',
      value: 'Kingsbridge',
      confidence: 'possible',
      evidence: 'Rivermere is a suburb of Kingsbridge. Another studio with a similar name exists elsewhere, but only this one has a spire nearby.',
      source_url: null,
    },
  ],
  timeOfDay: {
    estimate: 'Early evening, roughly 17:30–19:00',
    confidence: 'likely',
    evidence: [
      'Warm, low sunlight comes in sideways through the windows and casts long shadows across the floor.',
      'The wall lamps are switched on.',
      'Your caption says 6pm, and the timetable lists Wednesday Reformer at 18:00.',
    ],
  },
};
