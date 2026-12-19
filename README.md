# demo-video

A Claude Code skill that turns any web app, website or product into a narrated video: a story-led demo, product tour, launch promo, feature announcement or tutorial, in 16:9, 9:16 or 1:1.

Before it makes anything, the skill asks about:

- who the video is for
- what kind of video it is
- how long it should be
- the format
- the language and accent
- how the voiceover is made
- the voice
- background music
- the visual style: motion or classic
- captions
- which flows to cover

It writes the script and waits for your approval before it spends any voice credits. Then it:

1. captures real screenshots of the app in headless Chrome
2. voices each scene with ElevenLabs
3. renders an MP4 with an SRT file, in one of two styles:
   - **Motion** (default), rendered with [HyperFrames](https://hyperframes.heygen.com): a cursor glides to each button and clicks it, a spotlight ring and camera zoom show what was clicked, title cards animate word by word, each scene opens with a title chip, and a progress bar runs along the bottom.
   - **Classic**: screenshots with slow push-ins and fades, rendered with ffmpeg alone.

## Install

```bash
claude plugin marketplace add zaidachhwa/demo-video-skill
claude plugin install demo-video@demo-video
```

Then run `/reload-plugins` (or restart Claude Code).

## Use

In any project, ask Claude:

> Make a demo video of this app

> Make a 30-second vertical promo for our new export feature

> Make a tutorial video from these screenshots

The skill handles the rest step by step. One video's files go in `demo-video/` in your project:

| File | What it is |
|---|---|
| `video.config.json` | base URL, viewport and format, brand, voice, music, captions |
| `scenes.json` | the story: each scene's narration and which shots it shows |
| `shots.json` | how to reach each screenshot in the app |
| `script.md` | the generated script, for you to read and approve |
| `shots/`, `vo/`, `out/` | screenshots (plus where each one clicked), voice clips, and the final MP4 and SRT |
| `hf/` | the generated HyperFrames project (motion style), which you can open in HyperFrames Studio |

Add `demo-video/shots/`, `demo-video/vo/`, `demo-video/tmp/`, `demo-video/out/` and `demo-video/hf/` to `.gitignore`.

## Voice options

- **ElevenLabs connector** (recommended): install the [ElevenLabs plugin](https://github.com/elevenlabs/plugin). Claude then picks voices with you, generates the clips and downloads them.
- **API key**: set `ELEVENLABS_API_KEY` and the skill generates the clips through the REST API.
- **Manual**: the skill gives you each scene's text. You make or record the clips and save them as `demo-video/vo/01.mp3`, `02.mp3` and so on.
- **No voice**: music and burned-in captions only.

## Requirements

- Node 18+ (Node 22.19+ for the motion style; the first motion render needs internet to fetch the HyperFrames CLI)
- Chrome, Edge or Chromium (or set `CHROME` to its path)
- ffmpeg and ffprobe: either on your PATH, or run `npm install` once in `skills/demo-video/scripts` to get bundled copies

## Running the scripts yourself

```bash
S=~/.claude/plugins/cache/demo-video/demo-video/<version>/skills/demo-video/scripts
node $S/capture.mjs --dir demo-video          # screenshots (--only a,b  --keep-going)
node $S/voice.mjs   --dir demo-video          # script.md (--generate with ELEVENLABS_API_KEY)
node $S/motion.mjs  --dir demo-video          # motion style: hf/ + out/<name>.mp4 + .srt (--no-render to only check)
node $S/build.mjs   --dir demo-video          # classic style: out/<name>.mp4 + .srt
```

To redo one scene, replace `demo-video/vo/NN.mp3` and run `motion.mjs` (or `build.mjs`) again.
