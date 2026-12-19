---
name: demo-video
description: Make a narrated video of any web app, website or product: a story-led demo, product tour, launch promo, feature announcement or tutorial, in landscape, vertical or square. It asks about the audience, kind of video, length, format, language, voice, music and captions, writes the script for approval, captures real screenshots of the app (local, deployed or a static page) in headless Chrome or uses images the user provides, voices each scene with ElevenLabs (MCP connector, API key, or clips the user records), and renders an MP4 with subtitles: in motion with HyperFrames (an animated cursor that clicks, a spotlight and zoom on what is clicked, animated titles) or as a classic slideshow with slow pans. Use when the user asks for a demo video, product walkthrough, explainer, promo, launch or feature video, tutorial, social clip or video tour of their app, site or project, or for a voiceover or script for one.
---

# Demo video

Turn a web app, website or product into a narrated video that tells a story, not a feature list. It works for any product: the source can be this project run locally, a deployed URL, a static HTML page, or screenshots and images the user already has.

The scripts live in this skill's `scripts/` folder (the base directory shown when the skill loads; call it `<skill>`). Everything for one video goes in the project's `demo-video/` folder:

```
demo-video/
  video.config.json   base URL, viewport, brand, voice, video options
  scenes.json         the story: title, what is on screen, the narration, which shots
  shots.json          how to reach each screenshot in the app (recipes)
  script.md           generated, for the user to read and approve
  shots/  vo/  out/   generated screenshots (+ where each shot clicked), voice clips (01.mp3 ...), the final MP4 and SRT
  hf/                 generated HyperFrames project (motion style)
```

Work through the steps in order. Never generate voice (it spends the user's credits) before the user has approved the script in step 4.

## 1. Ask before anything else

Read the README and skim the routes (or open the URL the user gave) first, so the options you offer are specific to this product. Then ask with AskUserQuestion. Every question must stand on its own, put your recommended option first with "(Recommended)", and the user can always answer "Other".

If the source is not obvious (no runnable app in this folder), ask first: *What should the video show?* This project, run locally · A live URL · A static HTML file · Screenshots or images I'll provide.

**Round 1: the video**
1. *Who is it for?* Clients or prospects · Investors · Internal team / new hires · End users or customers.
2. *What kind of video?* Story walkthrough with a character who uses the product · Straight product tour · Launch promo or feature announcement (short, energetic) · Tutorial / how-to (step by step, calm).
3. *How long?* About 30–60 seconds (teaser or social clip) · About 2 minutes (overview) · About 3–4 minutes (walkthrough) · 5+ minutes (full tour or tutorial). Plan for about 150 words a minute of narration.
4. *Which format?* 16:9 landscape, 1920×1080 (website, YouTube, decks) · 9:16 vertical, 1080×1920 (Reels, Shorts, TikTok; shows the mobile layout) · 1:1 square, 1080×1080 (LinkedIn, X feed).

Set `viewport` from the format: 16:9 is `{"width":1600,"height":900,"scale":1.2}`, 9:16 is `{"width":390,"height":693,"scale":2.77}` (the app's mobile layout), 1:1 is `{"width":900,"height":900,"scale":1.2}`. Frames are width×scale by height×scale.

**Round 2: sound**
1. *Language and accent of the voice?* Suggest the one that matches the audience. For example English (American) · English (British) · English (Indian) · Spanish · Hindi. The narration is written in that language.
2. *How should the voiceover be made?* Offer only what is available:
   - ElevenLabs connector: when tools named like `mcp__…elevenlabs…__creative_generate_speech` exist (load them with ToolSearch). Generates and downloads the clips here.
   - ElevenLabs API key: the user sets `ELEVENLABS_API_KEY`, and `voice.mjs --generate` makes the clips.
   - "I'll make the clips myself": the user pastes each scene into ElevenLabs (or records it) and saves `vo/01.mp3`, `vo/02.mp3` and so on.
   - No voice: music and burned-in captions only.
3. *What kind of voice?* Warm, calm narrator (female) · Warm, calm narrator (male) · Energetic presenter · Neutral, professional. Match it to the kind of video: a promo wants energy, a tutorial wants calm.
4. *Background music?* None (Recommended for narrated demos) · Soft ambient bed from a file you give me · Generate a track with ElevenLabs music (only if the connector or the `elevenlabs:music` skill is available).

**Round 3: look, voice, captions and content.**
1. *Which visual style?* Motion (Recommended): the viewer watches a cursor glide to each button and click it, a spotlight ring and camera zoom on what was clicked, animated title cards and scene titles, a progress bar; rendered with HyperFrames, needs Node 22.19+ and internet the first time · Classic: screenshots with slow push-ins and fades; works offline on Node 18+. Offer Motion only when `node -v` is 22.19 or newer; otherwise say why it is not offered.
2. *Which voice?* Only when ElevenLabs is used. Call `creative_list_voices` with `languages` and the gender, accent and style from round 2 (for example `search: "warm narrator"`, `use_cases: ["narrative_story","informative_educational"]`). Offer the three best matches as options. Put each voice's description and its `preview_url` in the option description, so the user can listen first. Never invent a voice_id.
3. *Subtitles?* SRT file alongside the video (Recommended for landscape) · Burned into the picture (Recommended for vertical and square, which are often watched muted) · None.
4. *What should it cover?* Use multiSelect, and list 4 of the product's real user journeys or features you found in the code, README or site, for example "Sign up and onboarding" or "Checkout". For a feature announcement, list the new features.

Record the answers in `video.config.json` (voice name and id, `video.style` `"motion"` or `"classic"`, `video.captions`, `video.music`, `brand`).

## 2. Run the app and plan the story

- **Local project:** start the app if it is not running (`npm run dev` or the README's command) and note its URL. If the user already has a dev server running, use it. Never run a production build into the same `.next`/`dist` folder a dev server is using: it breaks that server.
- **Live URL:** set `base` to it. Use only pages the user is allowed to show; for pages behind a login, use a demo account the user gives you (a `"capture": false` sign-in shot), never their real credentials in a file they will commit.
- **Static HTML:** serve the folder (`npx serve <folder>`) and use that URL, or use `file:///` absolute URLs in `go` steps.
- **Images the user provides:** copy them into `demo-video/shots/` named after the shots in scenes.json (`.png`, `.jpg`, `.jpeg` or `.webp`) and skip capture. Images of another shape are letterboxed on `brand.bg`.
- Find the people in the story. Demo or seed data usually has names, so use them: "Meet Priya, who runs a small bakery…". Check that what is on screen matches what the narration claims (names, numbers, statuses). If it doesn't, change the story, not the user's data.
- Copy `<skill>/templates/*.json` into `demo-video/` and fill them in.

### Writing the narration (scenes.json)
- Open with a hook about the problem, not the product name. Close with one line that sums up the value (a promo or announcement may end on a call to action, such as where to sign up).
- Shape it to the kind of video: a story follows one character through their day; a tour moves screen by screen; a promo is 4 to 6 short, punchy scenes; a tutorial says each step as an instruction ("Click New note, then type a title").
- One scene, one idea, 1 to 4 shots. Most scenes run 10 to 20 seconds (25 to 50 words).
- Plain, non-technical words. Say what people can do and why it matters, never how it is built. No "AI-powered platform", "seamless", "leverage" or "robust".
- Name characters and follow them, so each feature arrives as a moment in someone's day.
- Write for the ear: short sentences, contractions only if the voice handles them well. Spell out "does not" and "is not" for a clearer synthetic delivery.
- Avoid on-screen details that contradict the story, such as an error badge or a low score on screen while the narration says everything went well.
- `screen` says in plain words what the viewer sees. It goes into script.md.

### Shot recipes (shots.json)
Shots run top to bottom in one browser tab, and each one ends with a screenshot (`"capture": false` skips it). In-app state carries over between shots. A `go` step is a full reload and resets in-memory state, so use `nav` to keep it. Steps:

| Step | Does |
|---|---|
| `{"go": "/path"}` | full page load (or an absolute URL) |
| `{"nav": "/path"}` | clicks the app's own link with that exact `href` |
| `{"card": {"title": "…", "subtitle": "…"}}` | renders a branded title card |
| `{"click": "css"}` | real mouse click: opens menus, popovers, dialogs |
| `{"clickText": "Label", "in": "css"}` | real click on the visible element whose text starts with Label |
| `{"fill": "css", "value": "…"}` | sets an input or textarea (React-safe), dates as `YYYY-MM-DD` |
| `{"upload": "css", "file": "x.csv", "content": "…"}` | puts a file in a file input (created if missing) |
| `{"key": "Escape"}` | presses a key |
| `{"scrollTo": "css" \| "top"}` | scrolls |
| `{"eval": "js"}` | runs JavaScript in the page |
| `{"wait": 800}` | waits |

Any step takes `"wait"` to change its pause. Prefer stable selectors: `aria-label`, `id`, and the role with its text.

For the motion style, the cursor acts out the `click`, `clickText`, `fill` and `upload` steps of the shot itself, in order, on that shot's screenshot. So put an action in the shot whose screenshot shows its result: a shot that clicks a tab and captures the open tab shows the cursor clicking that tab. An element that is gone after the click (a link that navigated away) gets no cursor. A shot with no such steps gets a slow push-in. Title cards made with `card` are redrawn as animations.

## 3. Capture and look

```bash
npm install --prefix <skill>/scripts          # first time only: local ffmpeg and ffprobe
node <skill>/scripts/capture.mjs --dir demo-video [--base http://localhost:3001] [--only name1,name2]
```

Then **open several screenshots with Read and look at them**, especially the ones with dialogs, menus and popovers. Check for:
- an unstyled page, which means the CSS failed to load or the server is broken
- a loading skeleton, which needs a longer `wait`
- the wrong item opened
- an error overlay
- data that contradicts the narration

Fix the recipes and capture again. If the user's demo data has a bug that shows on screen, tell them and offer a fix.

## 4. Approve the script

```bash
node <skill>/scripts/voice.mjs --dir demo-video     # writes demo-video/script.md
```

Show the user the whole script in your reply, with the voice you chose, the estimated length and the credit estimate for their voice route. ElevenLabs bills about 0.5 to 1 credit per character per take; check `account_get_usage` when you have the connector. Then ask: Approve · Make it shorter · Change the tone · I'll edit scenes.json myself. Do not go on until they approve.

## 5. Voice

**ElevenLabs connector**
1. `creative_create_flow` once, named after the video.
2. One `creative_generate_speech` per scene, with the same `flow_id`, `voice_id` and `model_id` (`eleven_v4` unless the user chose another). Use the scene's `vo` as the prompt. Calls for different scenes can run in parallel. Never repeat a call to retry: each call charges again.
3. Poll `creative_get_flow_run_status` with the first session id of each scene (at most 20 per call), waiting `poll_after_seconds`, until `all_completed`. Large results are saved to a file: parse that file with node rather than reading it whole.
4. Download each scene's first take into `demo-video/vo/NN.mp3` with `curl -sfL --max-time 60`. Try `fallback_download_url` first: `elevenlabs-usercontent.com` sometimes times out from Node. Check that every file is non-empty.
5. Tell the user the credits used, and that the other takes are in their ElevenLabs flow.

**API key**: `ELEVENLABS_API_KEY=… node <skill>/scripts/voice.mjs --dir demo-video --generate`. To redo specific scenes, add `--only 3,7`.

**Manual**: give the user, for each scene, the text to paste and the file name to save it as (`vo/01.mp3` …), plus the settings: the chosen voice, Multilingual v2 or v4, stability about 50%, similarity about 75%.

## 6. Build and check

**Motion style** (HyperFrames):

```bash
node <skill>/scripts/motion.mjs --dir demo-video              # writes hf/, runs `hyperframes check`, renders out/<output>.mp4 + .srt
node <skill>/scripts/motion.mjs --dir demo-video --no-render  # just the project and the check, to look first
```

- Uses the same scenes, timing, voice mix (levelled to -16 LUFS, music looped under it) and captions as the classic build.
- For each shot with actions, the cursor enters where the last one left off, glides to each target and clicks with a ripple. A spotlight ring marks the last target, and the camera pushes in on it and eases back out.
- Each scene opens with its `title` as a chip in the top left (`"chips": false` in `video` turns them off). A progress bar runs along the bottom (`"progress": false` turns it off). Burned captions are animated.
- Before the full render, look at frames: in `demo-video/hf` run `npx --yes hyperframes@0.10.50 snapshot --at 1,20,45` (with the skill's ffmpeg and ffprobe folders on PATH, as `motion.mjs` does), then Read the `contact-sheet.jpg` it prints. Check that the cursor lands on the right element, the zoom keeps it in view, and the captions do not hide what the narration points at.
- `hyperframes check` warnings about sub-compositions and timeline density are expected for a generated file. Errors stop the render: fix them.
- The user can open the project in HyperFrames Studio to tweak by hand: `npx hyperframes preview` inside `demo-video/hf`.

**Classic style**:

```bash
node <skill>/scripts/build.mjs --dir demo-video
```

This builds `demo-video/out/<output>.mp4` and an `.srt` next to it:
- Each scene lasts as long as its clip, plus a short lead-in and pause.
- Shots get a slow push-in, with fades between scenes.
- The voice is loudness-normalised to -16 LUFS.
- Music, if set, is looped at about 12% volume under the voice and faded out at the end.
- Captions are burned in when `captions` is `"burn"`.

Scenes without a clip are silent, so you can show the user a preview cut before any voice exists.

Check before reporting:
- `ffmpeg -i out/x.mp4` shows the expected duration and an audio stream.
- One frame from the middle (`ffmpeg -ss 60 -i out/x.mp4 -frames:v 1 frame.png`, then Read it) looks sharp.
- `ffmpeg -ss 60 -t 5 -i out/x.mp4 -af volumedetect -vn -f null -` shows a mean volume around -20 to -30 dB, not -91 (silence).

## 7. Report

Tell the user:
- where the MP4 and SRT are, the length, the voice used and the credits spent
- anything you changed in the story to match the data
- how to redo one scene: replace `vo/NN.mp3` and re-run build
- that `shots/`, `vo/`, `tmp/`, `out/` and `hf/` are generated and belong in `.gitignore`. Add them if the project uses git.
