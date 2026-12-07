<div align="center">

# 🍞 breadcrumbs

### What if you’re posting more than you realise?

**Spot the clues in your posts that could give away where you are, before you share them.**

<img src="docs/images/landing.webp" alt="The Breadcrumbs landing page: a bold yellow page with the headline “What if you’re posting more than you realise?” above a hand-drawn Pilates studio." width="100%" />

<sub>Built for Slay Hacks · Vite + React + TypeScript · Claude + Gemini · Chrome extension</sub>

</div>

---

## The idea

A studio logo in the mirror. A class timetable on the wall. *“Wednesday 6pm, thanks Maya!”* in the caption.

None of these say much on their own. Put together, they tell a stranger **where you’ll be next Wednesday at 6pm**. Those are the breadcrumbs.

Breadcrumbs reads your photo and caption the way a stranger might, shows you exactly what gives you away, and helps you keep the post you wanted, minus the clues. **You always decide what to post, and when.**

## What it does

<img src="docs/images/checker.webp" alt="The post checker: the Pilates example loaded, with numbered clues pinned on the photo and highlighted in the caption, shown inside a phone preview." width="100%" />

| | |
|---|---|
| 🔎 **Spot the clues** | Every revealing detail is pinned on your photo or highlighted in your caption: signs, logos, landmarks, names, regular times. |
| 🧩 **What they reveal** | How the clues add up: where someone could place you, when you’re usually there, and how sure they could be. It also reads the photo file’s hidden time and GPS data. |
| ✂️ **Make it safer** | For each clue choose **Crop**, **Blur** or **Erase**, or leave it in. Or try the **AI remake**: you stay exactly as you are, and the background clues are swapped for ordinary ones. Compare before and after, then download a copy with no hidden data. |
| ✍️ **A safer caption** | A rewrite that keeps your voice and drops the giveaways. Use it, edit it or ignore it. |
| ⏰ **When to post** | Still at the studio? Breadcrumbs suggests posting after you leave. |

## The Chrome extension: *Check this post*

Breadcrumbs also works **inside Instagram’s web composer**. Press **See the clues** while you’re making a post, and a small panel checks the draft you’re about to share.

<img src="docs/images/extension.webp" alt="The Breadcrumbs extension panel beside a post being made in Instagram, listing what to change, a safer caption to copy and a safer photo to download." width="100%" />

- Reads **only the post you’re making**, and checks it **only when you click**.
- If you change the photo or caption, results are marked **out of date**. A late answer for an older draft is never shown as current.
- Clues, practical fixes, a safer caption to copy, and an optional **safer photo** to download.
- It **never posts and never edits your draft.** You stay in control.
- If Instagram changes its page, you can choose the photo and type the caption in the panel instead.

## How it works

<img src="docs/images/how-it-works.webp" alt="The How it works page: three steps along a leader line, from adding your photo to deciding what stays." width="100%" />

1. **Add your photo and caption**, then press **Check for clues**.
2. **Read the clues** and what they could reveal together.
3. **Decide what stays.** Crop, blur, erase or keep each clue, and download your safer photo.

There’s a page **for parents** too. School badges, uniforms and signs in the background can show where a child goes to school.

---

## Run it yourself

**You’ll need:** Node 20+ and Chrome.

```bash
git clone https://github.com/ZolekaCoder/breadcrumbs.git
cd breadcrumbs
npm install
```

**Sign in to Claude**, which finds the clues:

```bash
ant auth login        # or put ANTHROPIC_API_KEY in .env.local
```

**Optional: the AI remake** (Google Gemini, about US$0.05 per photo, billing must be on). Create `.env.local` in the project folder:

```bash
GEMINI_API_KEY=your-key-here
```

`.env.local` is ignored by git, so your keys never get committed. Without a Gemini key, the free Crop, Blur and Erase edits still work.

**Start it:**

```bash
npm run dev           # → http://127.0.0.1:5173
```

On first run the server downloads the free “erase” model (LaMa, ~208 MB) into `.cache/models/`. No API key needed for it.

> 💡 No photo handy? On **/check**, press **Try the Pilates example**. It runs instantly and costs nothing.

### Install the extension

```bash
npm run build:ext
```

1. Open `chrome://extensions` and switch on **Developer mode**.
2. Click **Load unpacked** and choose the `extension/` folder.
3. Keep `npm run dev` running. By default the extension talks to it at `127.0.0.1:5173`.
4. Open instagram.com, start a new post, and press **See the clues**.

**Using the online copy instead:** right-click the Breadcrumbs toolbar button, choose **Options**, pick **Online copy on Render**, and enter your `https://….onrender.com` address and access code. Then you don't need `npm run dev` running. The settings page only saves those two settings, never photos or captions.

### Deploy it for free (Render)

The repo includes a [Render](https://render.com) Blueprint (`render.yaml`) for the free plan.

1. On Render, choose **New → Blueprint** and connect this GitHub repo.
2. When asked, fill in `ANTHROPIC_API_KEY`, `ACCESS_CODE` (any phrase you choose) and, optionally, `GEMINI_API_KEY`.
3. Share the link as `https://<your-app>.onrender.com/unlock?code=<ACCESS_CODE>`.

Every check is billed to your own API accounts, so the app's API only works for people who open that unlock link, with a limit of 60 requests an hour each. The Pilates example works for everyone. The free plan has 512 MB of memory, so the LaMa erase model is off online (Crop and Blur still work), and the app sleeps after 15 minutes idle, so the first visit takes about a minute.

## Where your data goes

| What | Where it goes | Kept? |
|---|---|---|
| Your photo (resized, hidden data removed) and caption | Your local Breadcrumbs server → **Anthropic’s Claude** | Not stored by Breadcrumbs |
| *Web app only:* clue names such as a venue, for “What they reveal” and the timetable check | Claude’s **web search** | Not stored by Breadcrumbs |
| Your photo’s time and GPS data | **Read only in your browser**, never uploaded | No |
| Photo + list of photo clues, *only if you ask for an AI remake* | Your local server → **Google Gemini** | The result is cached on your own machine in `.cache/remakes/` so the same photo isn’t paid for twice |
| Crop / blur / erase edits | Your browser and your local server | No |

The extension keeps drafts **in memory only**: no storage and no logs of your content. It never searches the web or guesses addresses. It asks for one permission, to reach the local Breadcrumbs server, and its panel is sealed off from Instagram’s scripts.

## Project map

```
src/                 the web app (landing, checker, How it works, For parents)
  checker/           photo + caption checker, edits, AI remake
server/              API routes inside the Vite dev server
  api.ts             Claude analysis (/api/analyze)
  repaint.ts         LaMa erase model (/api/repaint)
  remake.ts          Gemini AI remake (/api/remake)
extension/           the “Check this post” Chrome extension (Manifest V3)
  src/               composer capture, checker, panel, background worker
  fixture/           a stand-in Instagram composer for offline testing
public/fonts/        Caprasimo + Figtree, self-hosted
```

## Built with

**Vite 8** · **React 19** · **TypeScript** · **Claude** (`claude-opus-5-5`, structured output) · **Gemini** image editing · **LaMa** via `onnxruntime-node` · **exifr** · Chrome **Manifest V3**

---

<div align="center">

**Share the moment, not the location.**

<sub>Rivermere Pilates, Maya and every name in the examples are fictional.</sub>

</div>
