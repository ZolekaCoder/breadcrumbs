# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Delegated: Vite + React + TypeScript. The first build is a single static landing page, and Vite keeps it fast to load and simple to host. The same toolchain can later serve the standalone app and share components with a Chrome extension. Hosting is not yet confirmed; AWS Amplify is the likely target.

## Users

- **Creators** who share their daily lives. They post often from regular places such as studios, cafés and gyms.
- **Young people** on social media.
- **Parents** sharing photos of their children, for example at school, at clubs or at home.

In each case the person is about to publish a photo, video or caption and wants to share something about their life without accidentally revealing where they are, where they go regularly or where their children spend time.

## Product Purpose

Breadcrumbs helps people see what a social media post might reveal about them before they share it. A revealing detail can be small, and it is sometimes revealing only in combination with another, such as a studio logo in a mirror plus an instructor named in the caption, or a uniform crest plus a school gate. These are the "breadcrumbs".

Success: the person keeps what they wanted to share while controlling the details they leave in, and they decide for themselves whether to edit, wait or post as planned.

## Positioning

Breadcrumbs reviews the draft as a whole, combining image, video and caption. It reasons about how clues combine to reveal a location or routine, shows exactly where each clue is and what someone could infer, and offers specific edits the person can preview. It also addresses timing: a post can give away someone's current whereabouts simply because they post while still there.

## Operating Context

The full journey is: bring a draft in before publishing, understand the flagged clues, preview edits, and decide when to share.

1. **Spot what the post reveals.** AI reviews the photo or video alongside the caption and flags details that could reveal a location or routine. For each flag it shows what was flagged, where it appears and what someone might infer. Inference stays grounded in the visible clues, and uncertainty is communicated where it matters. Suggested edits can be previewed, for example cropping a reflection, blurring a school crest or removing a name from a caption.
2. **Decide when to share.** The capture time is used as context when it is available. When it is not, the person can say when they took the photo or whether they are still at the location. The app can suggest posting after they leave and let them choose a reminder time.

Access points: a standalone web app supports the full journey on its own. A Chrome extension (from the original concept) is one way to reach it close to the moment of posting on Instagram; it is not the product itself.

## Capabilities and Constraints

- **Current scope:** the landing page only, starting with its first viewport (the hero), with the interactive clue walkthrough to follow. The review flow, AI analysis and extension come later.
- **Working style (binding):** small, reviewable increments. The user reviews each step before the next begins. Do not build several pieces at once.
- **Undecided:** which AI provider and model run the analysis, how drafts are uploaded and stored, how reminders are delivered, privacy and data-retention policy, and the hosting target.
- The person always makes the final choice: edit, wait or post as planned. Breadcrumbs advises; it does not block posting.

## Brand Commitments

- **Name:** Breadcrumbs. The motif is a trail of crumbs: small clues that add up.
- **Voice:** observant, approachable and practical. Never alarmist, and never blaming the person for wanting to share.
- **Landing page visual reference (binding):** the yellow Otterly page from the Impeccable gallery (screenshots in the repo root). The user named the qualities to borrow: a bold field of colour, oversized chunky serif type, generous open space, hand-drawn editorial illustration, and clickable labels with leader lines that point into the scene. Breadcrumbs must have its own identity, not copy Otterly.
- **Colours:** yellow #fee742 (matched to the user's studio artwork), ink-black type, black buttons, and a deep plum accent for clue labels.
- **Hero artwork (binding):** the user's own illustration, `Friends in a selfie and Pilates.png`: three friends (Black, Indian and white) taking a selfie in the fictional Rivermere Pilates studio, plus a polaroid of the selfie. Labels baked into the file were painted out; live clue labels appear one by one on load.
- **No falling-crumb visuals.** The user removed them.
- **Post checker clues appear as received iPhone text messages:** green bubbles in Apple's exact green (#34C759) with white text, on the yellow page with no card behind them. The user chose the exact green knowing the white text has low contrast.
- **Never use the word "sample" on the site.** The hero action reads "Check your post's safety".
- **Landing copy specified by the user:**
  - Headline: "What if you're posting more than you realise?"
  - Supporting line: "Spot the clues in your posts that could give away where you are."
  - Primary action: "Check your post’s safety"
- All names and branding in demonstrations are fictional.

## Evidence on Hand

- `Screenshot 2026-12-07 at 15.39.07.png` and `Screenshot 2026-12-07 at 15.41.49.png`: the Otterly visual reference.
- `Friends in a selfie and Pilates.png`: the user's hero artwork; the shipped crops live in `src/assets/scene/`.
- No users, testimonials, metrics, partners or press exist yet. Do not invent any.

## Product Principles

1. **Preserve the post.** Help people share what they meant to share. The aim is fewer revealing details, not fewer posts.
2. **Show, don't scare.** Point to the exact clue, say plainly what it could reveal, and state the uncertainty honestly.
3. **Combinations matter.** Explain how clues add up, not only what each one shows alone.
4. **The person decides.** Offer edits and timing as choices with previews, never as gates.
5. **Timing is part of privacy.** When a post goes out can reveal as much as what is in it.

## Accessibility & Inclusion

The audience includes young people and parents. Support keyboard interaction, visible focus and reduced motion. Interactive clues must stay readable and tappable on mobile.
