// Dev and preview server API for the post checker. The browser never sees the
// API key: photos and captions come here, and only the findings go back.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { repaint, warmUp } from './repaint.ts';
import { remake } from './remake.ts';
import { mountAccess } from './access.ts';
import type { Connect, Plugin } from 'vite';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

const MODEL = 'claude-opus-5-5';
// If the model declines a request, the API retries it on a fallback model.
const FALLBACK = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };

/* ---------- Spot the clues, and what they add up to ---------- */

const ClueSchema = z.object({
  photo_clues: z.array(
    z.object({
      label: z.string().describe('Short name for the clue, under 6 words, e.g. "Studio name on the wall"'),
      detail: z.string().describe('One plain sentence: what is visible and why it could help someone find the place or routine'),
      x: z.number().describe('Left edge of the clue, in pixels of the image'),
      y: z.number().describe('Top edge of the clue, in pixels of the image'),
      width: z.number().describe('Width of the clue, in pixels'),
      height: z.number().describe('Height of the clue, in pixels'),
      fix: z
        .string()
        .describe(
          'One short, practical edit the person can make before posting, e.g. "Crop the right edge so the sign is out of frame" or "Retake with the window behind you out of shot"',
        ),
    }),
  ),
  caption_clues: z.array(
    z.object({
      phrase: z.string().describe('The revealing words, copied exactly from the caption'),
      label: z.string().describe('Short name for the clue, under 6 words'),
      detail: z.string().describe('One plain sentence on what the words reveal'),
      fix: z.string().describe('One short, practical change, e.g. "Leave out the day and time" or "Drop the studio hashtag"'),
    }),
  ),
  inferences: z.array(
    z.object({
      claim: z
        .string()
        .describe(
          'What someone could reasonably work out by putting clues together, in one plain sentence, e.g. "The studio name and class timetable could reveal where you are and which class you attend."',
        ),
      evidence: z
        .array(
          z.object({
            source: z.enum(['photo', 'caption']),
            index: z.number().int().describe('Zero-based position in photo_clues or caption_clues'),
          }),
        )
        .describe('The clues this rests on'),
      confidence: z
        .enum(['likely', 'possible', 'speculative'])
        .describe('likely: the clues state it directly; possible: a reasonable reading; speculative: a guess the clues only hint at'),
      uncertainty: z.string().describe('One or two plain sentences on what is uncertain or could be wrong'),
    }),
  ),
  public_venue_name: z
    .string()
    .nullable()
    .describe('The name of a public venue (studio, gym, café, school) that the photo or caption identifies, or null'),
  retake_tips: z
    .array(
      z.object({
        tip: z
          .string()
          .describe(
            'One practical sentence on retaking the photo so a photo clue stays out of it: which way to turn or step, what to use as a backdrop, how to angle the phone. Keep the same people and vibe.',
          ),
        photo_clues: z.array(z.number().int()).describe('Zero-based positions in photo_clues this tip keeps out of shot'),
      }),
    )
    .describe('One tip per photo clue or group of nearby clues; empty if there are no photo clues'),
  safer_caption: z
    .string()
    .describe(
      'The caption rewritten to keep its feeling, emoji and voice but leave out every revealing detail flagged in caption_clues (venue names and hashtags, place tags, days, times, instructor names, routine words). Empty if there is no caption.',
    ),
});

const SYSTEM = `You are Breadcrumbs, a privacy check for social posts. Someone is about to share a photo and caption. Find the details that could help a stranger work out where they are or where they go regularly.

Count as clues: business or venue names, signs and logos, timetables and opening hours, street names and road signs, house numbers, landmarks visible through windows or behind people, distinctive buildings and skylines, school crests and uniforms, number plates, distinctive shopfronts, clocks and screens showing the time, and light, shadows or sky that show the time of day. In the caption: place names, venue hashtags, tagged accounts that are places, days, times and words that suggest a routine ("every Wednesday", "as usual").

Do not flag people's faces, bodies, clothing without logos, or generic objects that could be anywhere. Only flag what is actually visible or written. Be specific and calm; never alarming. If nothing reveals a location or routine, return empty lists.

For photo clues, give a tight box around the clue in pixel coordinates of the image as provided. For caption clues, copy the phrase exactly as written.

Then say what the clues could reveal together: where the person is, where they go regularly, which class or session, and when. Combine clues where they reinforce each other. Ground every inference in the listed clues, say honestly how sure someone could be, and name what is only a guess. Address the person as "you". Two to four inferences is usually right; none if there are no clues.`;

type AnalyzeBody = {
  image: string;
  mediaType: string;
  width: number;
  height: number;
  caption: string;
  /** 'draft': the browser extension checking a post in Instagram's composer. */
  scope?: 'draft';
};

// The extension only shows what the person can remove or change, so it asks
// for no guesses about addresses, venues or accounts beyond what's visible.
const DRAFT_SCOPE = `

This check runs inside the post composer, just before sharing. Focus on what the person can remove or change in this photo and caption. Describe only what is actually visible or written; don't guess an address, name a place that isn't shown or written, or suggest looking anything up. Only flag details that could help a stranger identify the place or a routine: don't flag light, shadows or sky on their own, or ordinary objects and equipment. Leave public_venue_name null and inferences empty.`;

function readJson<T>(req: IncomingMessage, limit = 12 * 1024 * 1024): Promise<T> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) reject(new Error('too-large'));
      else chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('bad-json'));
      }
    });
    req.on('error', reject);
  });
}

function send(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

function sendError(res: ServerResponse, e: unknown, what: string) {
  if (e instanceof Anthropic.RateLimitError) return send(res, 429, { error: 'busy' });
  if (e instanceof Anthropic.AuthenticationError) {
    console.error('[breadcrumbs] Claude sign-in failed:', e.message);
    return send(res, 503, { error: 'unavailable' });
  }
  if (e instanceof Anthropic.APIError && /credit balance/i.test(e.message)) {
    console.error(`[breadcrumbs] ${what} failed: the Anthropic account is out of credits`);
    return send(res, 402, { error: 'billing' });
  }
  if (e instanceof Anthropic.APIError) {
    console.error(`[breadcrumbs] ${what} failed`, e.status, e.message);
    return send(res, 502, { error: 'upstream' });
  }
  // Only the error's type: messages can quote the photo or caption, which must not reach logs.
  console.error(`[breadcrumbs] ${what} failed:`, e instanceof Error ? e.name : typeof e);
  send(res, 500, { error: 'server' });
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

let client: Anthropic | null = null;
function getClient() {
  // Uses ANTHROPIC_API_KEY, or a sign-in from `ant auth login`.
  try {
    client ??= new Anthropic();
    return client;
  } catch {
    return null;
  }
}

async function analyze(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  const anthropic = getClient();
  if (!anthropic) return send(res, 503, { error: 'unavailable' });

  let body: AnalyzeBody;
  try {
    body = await readJson<AnalyzeBody>(req);
  } catch (e) {
    return send(res, 400, { error: (e as Error).message });
  }
  const { image, mediaType, width, height } = body;
  const caption = (body.caption ?? '').slice(0, 2200);
  if (!image || !width || !height || !['image/jpeg', 'image/png', 'image/webp'].includes(mediaType)) {
    return send(res, 400, { error: 'bad-image' });
  }

  try {
    const msg = await anthropic.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      ...FALLBACK,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium', format: betaZodOutputFormat(ClueSchema) },
      system: body.scope === 'draft' ? SYSTEM + DRAFT_SCOPE : SYSTEM,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType as 'image/jpeg', data: image } },
            {
              type: 'text',
              text: `The image is ${width} × ${height} pixels.\n\nCaption:\n${caption.trim() ? caption : '(no caption)'}`,
            },
          ],
        },
      ],
    });

    if (msg.stop_reason === 'refusal') return send(res, 422, { error: 'declined' });
    const out = msg.parsed_output;
    if (!out) return send(res, 502, { error: 'no-output' });

    // Number the findings: photo clues first, then caption clues whose phrase
    // really is in the caption. Keep a map so inferences can point at them.
    const lower = caption.toLowerCase();
    const findings: Record<string, unknown>[] = [];
    const photoIds: string[] = [];
    const captionIds: (string | undefined)[] = [];
    out.photo_clues.forEach((c) => {
      const id = `f${findings.length + 1}`;
      photoIds.push(id);
      findings.push({
        id,
        source: 'photo',
        label: c.label,
        detail: c.detail,
        fix: c.fix,
        box: {
          x: clamp(c.x / width),
          y: clamp(c.y / height),
          w: clamp(c.width / width) || 0.02,
          h: clamp(c.height / height) || 0.02,
        },
      });
    });
    out.caption_clues.forEach((c) => {
      if (!c.phrase.trim() || !lower.includes(c.phrase.toLowerCase())) {
        captionIds.push(undefined);
        return;
      }
      const id = `f${findings.length + 1}`;
      captionIds.push(id);
      findings.push({ id, source: 'caption', label: c.label, detail: c.detail, fix: c.fix, phrase: c.phrase });
    });

    const inferences = out.inferences
      .map((inf, i) => ({
        id: `i${i + 1}`,
        claim: inf.claim,
        confidence: inf.confidence,
        uncertainty: inf.uncertainty,
        evidence: [
          ...new Set(
            inf.evidence
              .map((e) => (e.source === 'photo' ? photoIds[e.index] : captionIds[e.index]))
              .filter((id): id is string => Boolean(id)),
          ),
        ],
      }))
      .filter((inf) => inf.evidence.length > 0);

    const retakeTips = out.retake_tips
      .map((t) => ({ tip: t.tip, evidence: t.photo_clues.map((i) => photoIds[i]).filter((id): id is string => Boolean(id)) }))
      .filter((t) => t.tip.trim());

    const draft = body.scope === 'draft';
    send(res, 200, {
      findings,
      inferences: draft ? [] : inferences,
      venue: draft ? null : out.public_venue_name,
      saferCaption: out.safer_caption,
      retakeTips,
      photoChecked: true,
    });
  } catch (e) {
    sendError(res, e, 'analyze');
  }
}

/* ---------- Check the venue's own timetable ---------- */

const TimetableSchema = z.object({
  found: z.boolean().describe('True only if an official timetable or class schedule for this venue was found'),
  source_title: z.string().nullable().describe('Title of the official page used'),
  source_url: z.string().nullable().describe('URL of the official page used, exactly as found'),
  matches: z
    .array(
      z.object({
        kind: z.enum(['class_time', 'instructor', 'other']),
        post_detail: z.string().describe('The detail from the post, e.g. "Wednesday 6pm reformer"'),
        timetable_entry: z.string().describe('The matching entry as listed, e.g. "Wednesday 18:00 Reformer with Maya"'),
      }),
    )
    .describe('Only entries that genuinely match details in the post'),
  speculative: z
    .array(z.object({ claim: z.string(), why: z.string() }))
    .describe('Up to three things someone might conclude that the timetable does not confirm. claim: a short phrase without a full stop; why: one sentence'),
  note: z.string().describe('One or two short sentences summarising what the check found, including any doubt (e.g. several venues share this name). No advice and no lists of other venues'),
});

type VerifyBody = { venue: string; caption: string; clues: string[] };

async function verifyVenue(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  const anthropic = getClient();
  if (!anthropic) return send(res, 503, { error: 'unavailable' });

  let body: VerifyBody;
  try {
    body = await readJson<VerifyBody>(req, 64 * 1024);
  } catch (e) {
    return send(res, 400, { error: (e as Error).message });
  }
  const venue = (body.venue ?? '').trim().slice(0, 120);
  if (!venue) return send(res, 400, { error: 'no-venue' });
  const postDetails = [(body.caption ?? '').slice(0, 2200), ...(body.clues ?? []).slice(0, 20).map((c) => String(c).slice(0, 300))]
    .filter(Boolean)
    .join('\n- ');

  try {
    // 1. Search. Only the public venue name goes into searches; the person's
    //    own words are used to compare against what is found, never searched.
    const messages: Anthropic.Beta.BetaMessageParam[] = [
      {
        role: 'user',
        content: `Find the official class timetable or schedule for the public venue "${venue}". Prefer the venue's own website or booking page. Search using only the venue name with words like "timetable", "classes" or "schedule". Do not search for any person's name or for the post text below.

Then compare the timetable with these details from a post someone is about to share:
- ${postDetails}

Report: the official page you used (title and URL), each timetable entry that matches a class day, time or instructor mentioned in the post, and what someone might conclude that the timetable does not confirm. If you cannot find an official timetable, or several venues share the name, say so plainly.`,
      },
    ];
    const seenUrls = new Set<string>();
    let report = '';
    for (let turn = 0; turn < 3; turn++) {
      const msg = await anthropic.beta.messages.create({
        model: MODEL,
        max_tokens: 8000,
        ...FALLBACK,
        thinking: { type: 'adaptive' },
        output_config: { effort: 'medium' },
        tools: [
          { type: 'web_search_20260318', name: 'web_search', max_uses: 5 },
          { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 3 },
        ],
        messages,
      });
      if (msg.stop_reason === 'refusal') return send(res, 422, { error: 'declined' });
      for (const block of msg.content) {
        if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
          for (const r of block.content) if (r.type === 'web_search_result') seenUrls.add(r.url);
        }
        if (block.type === 'web_fetch_tool_result' && block.content.type === 'web_fetch_result') {
          seenUrls.add(block.content.url);
        }
        if (block.type === 'text') report += block.text;
      }
      if (msg.stop_reason !== 'pause_turn') break;
      messages.push({ role: 'assistant', content: msg.content });
    }

    // 2. Turn the report into structured results. Kept separate because
    //    search citations and structured output can't share one request.
    const parsed = await anthropic.beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      ...FALLBACK,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'low', format: betaZodOutputFormat(TimetableSchema) },
      messages: [
        {
          role: 'user',
          content: `Turn this timetable check for "${venue}" into the requested structure. Use only what the report says. Write for the person who made the post, addressing them as "you".\n\nReport:\n${report || '(the search returned nothing usable)'}`,
        },
      ],
    });
    const out = parsed.parsed_output;
    if (!out) return send(res, 502, { error: 'no-output' });

    // Never show a link the search didn't actually return.
    const url = out.source_url && seenUrls.has(out.source_url) ? out.source_url : null;
    send(res, 200, {
      venue,
      found: out.found,
      source: out.found ? { title: out.source_title ?? venue, url } : null,
      matches: out.found ? out.matches : [],
      speculative: out.speculative,
      note: out.note,
    });
  } catch (e) {
    sendError(res, e, 'verify-venue');
  }
}


/* ---------- Place the photo: where and when, as a stranger could ---------- */

const Confidence = z.enum(['likely', 'possible', 'speculative']);

const PlacementSchema = z.object({
  place: z
    .array(
      z.object({
        level: z.enum(['venue', 'road', 'suburb', 'city', 'country']),
        value: z.string().describe('The name, e.g. "Wharf Lane" or "Rivermere"'),
        confidence: Confidence,
        evidence: z.string().describe('One or two plain sentences: which clues or sources this rests on'),
        source_url: z.string().nullable().describe('A web page that supports it, exactly as found, or null'),
      }),
    )
    .describe('From most specific to least. Leave out any level there is no real evidence for.'),
  time_of_day: z
    .object({
      estimate: z.string().describe('e.g. "Early evening, roughly 17:30–19:00" or "Not possible to tell"'),
      confidence: Confidence,
      evidence: z.array(z.string()).describe('Each visible or written clue behind the estimate, one short sentence each'),
    })
    .describe('When in the day the photo was taken, judged from the photo and caption only'),
  summary: z.string().describe('One or two plain sentences: how precisely a stranger could place you, and when'),
});

const LOCATE_SYSTEM = `You help people see what a stranger could work out from a photo they are about to post, so they can decide what to change. The person is checking their own post.

Work as a determined stranger would. Read every visible name, sign, logo, timetable, street sign, number and landmark, and look the useful ones up on the web: a venue's own website, map listings or directories usually give its address, road and suburb. Use the architecture, skyline, vegetation, road markings and language to narrow the area. Judge the time of day from the light (colour, direction, length of shadows, sky), lamps, clocks, screens, timetables and what the caption says.

Never try to identify the people in the photo, and never search for anyone's name. Only search for places and visible text.

Be honest about uncertainty: say what is solid, what is a reasonable guess and what you could not establish. If several places share a name, say so. Address the person as "you".`;

type LocateBody = { image: string; mediaType: string; caption: string; clues: string[] };

async function locate(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  const anthropic = getClient();
  if (!anthropic) return send(res, 503, { error: 'unavailable' });

  let body: LocateBody;
  try {
    body = await readJson<LocateBody>(req);
  } catch (e) {
    return send(res, 400, { error: (e as Error).message });
  }
  const { image, mediaType } = body;
  if (!image || !['image/jpeg', 'image/png', 'image/webp'].includes(mediaType)) {
    return send(res, 400, { error: 'bad-image' });
  }
  const caption = (body.caption ?? '').slice(0, 2200);
  const clues = (body.clues ?? []).slice(0, 20).map((c) => String(c).slice(0, 300));

  try {
    // 1. Investigate with web search. Citations come back with search results,
    //    and they can't share a request with structured output, so the report
    //    is structured in a second step.
    const messages: Anthropic.Beta.BetaMessageParam[] = [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType as 'image/jpeg', data: image } },
          {
            type: 'text',
            text: `Caption:\n${caption.trim() ? caption : '(no caption)'}\n\nClues already spotted:\n- ${clues.join('\n- ') || '(none)'}\n\nWork out as precisely as the evidence allows where this photo was taken (venue, road, suburb, city, country) and what time of day it was. Report each conclusion with its evidence, how sure you are, and the URL of any page you relied on.`,
          },
        ],
      },
    ];
    const seenUrls = new Set<string>();
    let report = '';
    for (let turn = 0; turn < 4; turn++) {
      const msg = await anthropic.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        ...FALLBACK,
        thinking: { type: 'adaptive' },
        output_config: { effort: 'high' },
        system: LOCATE_SYSTEM,
        tools: [
          { type: 'web_search_20260318', name: 'web_search', max_uses: 8 },
          { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 4 },
        ],
        messages,
      });
      if (msg.stop_reason === 'refusal') return send(res, 422, { error: 'declined' });
      for (const block of msg.content) {
        if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
          for (const r of block.content) if (r.type === 'web_search_result') seenUrls.add(r.url);
        }
        if (block.type === 'web_fetch_tool_result' && block.content.type === 'web_fetch_result') {
          seenUrls.add(block.content.url);
        }
        if (block.type === 'text') report += block.text;
      }
      if (msg.stop_reason !== 'pause_turn') break;
      messages.push({ role: 'assistant', content: msg.content });
    }

    // 2. Structure the report.
    const parsed = await anthropic.beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      ...FALLBACK,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'low', format: betaZodOutputFormat(PlacementSchema) },
      messages: [
        {
          role: 'user',
          content: `Turn this investigation into the requested structure. Use only what the report says; don't add places or times it doesn't support. Write for the person who took the photo, addressing them as "you".\n\nReport:\n${report || '(the investigation returned nothing usable)'}`,
        },
      ],
    });
    const out = parsed.parsed_output;
    if (!out) return send(res, 502, { error: 'no-output' });

    send(res, 200, {
      place: out.place.map((p) => ({ ...p, source_url: p.source_url && seenUrls.has(p.source_url) ? p.source_url : null })),
      timeOfDay: out.time_of_day,
      summary: out.summary,
    });
  } catch (e) {
    sendError(res, e, 'locate');
  }
}

const mount = (middlewares: Connect.Server) => {
  mountAccess(middlewares); // a no-op unless ACCESS_CODE is set (hosted copies)
  void warmUp().catch(() => {});
  middlewares.use('/api/repaint', (req, res) => void repaint(req, res));
  middlewares.use('/api/remake', (req, res) => void remake(req, res));
  middlewares.use('/api/analyze', (req, res) => void analyze(req, res));
  middlewares.use('/api/verify-venue', (req, res) => void verifyVenue(req, res));
  middlewares.use('/api/locate', (req, res) => void locate(req, res));
};

export function checkerApi(): Plugin {
  return {
    name: 'breadcrumbs-checker-api',
    configureServer: (server) => mount(server.middlewares),
    configurePreviewServer: (server) => mount(server.middlewares),
  };
}
