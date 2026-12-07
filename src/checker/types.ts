/** A box in fractions of the photo's width and height (0–1). */
export type Box = { x: number; y: number; w: number; h: number };

export type Finding = {
  id: string;
  source: 'photo' | 'caption';
  label: string;
  detail: string;
  box?: Box;
  phrase?: string;
  /** A practical edit the person can make (from the check). */
  fix?: string;
  /** Number shown on the marker, when it differs from the list position. */
  n?: number;
};

export type Inference = {
  id: string;
  claim: string;
  /** Ids of the findings this rests on. */
  evidence: string[];
  confidence: 'likely' | 'possible' | 'speculative';
  uncertainty: string;
};

export type Analysis = {
  findings: Finding[];
  inferences: Inference[];
  venue: string | null;
  /** The caption rewritten without its revealing details, when the check wrote one. */
  saferCaption?: string;
  /** How to take the photo again so the clues stay out of it. */
  retakeTips?: { tip: string; evidence: string[] }[];
  /** False when only the caption could be checked. */
  photoChecked: boolean;
};

/** What the photo file itself says, read in the browser. */
export type PhotoMeta = {
  capture: {
    /** Clock time as written by the camera, e.g. "2026:12:07 17:14:02". */
    raw: string;
    field: 'DateTimeOriginal' | 'CreateDate';
    /** Time-zone offset such as "+01:00", when the camera recorded one. */
    offset: string | null;
  } | null;
  gps: { lat: number; lon: number } | null;
  /** When the person added the photo to Breadcrumbs. */
  addedAt: number;
  /** The metadata could not be read at all. */
  unreadable?: boolean;
  fictional?: boolean;
};

export type Photo = {
  url: string;
  width: number;
  height: number;
  name: string;
  file?: File;
  example?: boolean;
  meta: PhotoMeta;
};

export type Timetable = {
  venue: string;
  found: boolean;
  source: { title: string; url: string | null } | null;
  matches: { kind: 'class_time' | 'instructor' | 'other'; post_detail: string; timetable_entry: string }[];
  speculative: { claim: string; why: string }[];
  note: string;
  fictional?: boolean;
};

export type Level = 'likely' | 'possible' | 'speculative';

/** Where and when a stranger could place the photo. */
export type Placement = {
  place: {
    level: 'venue' | 'road' | 'suburb' | 'city' | 'country';
    value: string;
    confidence: Level;
    evidence: string;
    source_url: string | null;
  }[];
  timeOfDay: { estimate: string; confidence: Level; evidence: string[] };
  summary: string;
  fictional?: boolean;
};
