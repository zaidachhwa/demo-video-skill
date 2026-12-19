// Shared helpers: argument parsing, the project's demo-video folder, config, ffmpeg and Chrome lookup.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
export const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : true;
};

/** The project's video folder (default ./demo-video), holding video.config.json, scenes.json, shots.json. */
export const DIR = path.resolve(arg("dir", "demo-video"));
const read = (f, fallback) => {
  const p = path.join(DIR, f);
  if (!fs.existsSync(p)) { if (fallback !== undefined) return fallback; throw new Error(`missing ${p} (copy it from the skill's templates/ folder)`); }
  return JSON.parse(fs.readFileSync(p, "utf8"));
};
export const config = () => {
  const c = read("video.config.json", {});
  return {
    base: "http://localhost:3000",
    viewport: { width: 1600, height: 900, scale: 1.2 }, // 1600x900 layout at 1.2x = 1920x1080 frames
    hideDevOverlay: true,
    warmup: [],
    ...c,
    brand: { name: "Product", tagline: "", accent: "#f59e0b", ink: "#1e293b", bg: "#e8eef5", ...c.brand },
    voice: { model_id: "eleven_multilingual_v2", stability: 0.5, similarity_boost: 0.75, wordsPerSecond: 2.6, ...c.voice },
    video: { fps: 30, zoom: 0.05, lead: 0.3, tail: 0.7, fade: 0.35, loudnorm: true, captions: "srt", music: null, musicVolume: 0.12, output: "demo.mp4", ...c.video },
  };
};
export const scenes = () => read("scenes.json");
export const shots = () => read("shots.json");
export const id = (i) => String(i + 1).padStart(2, "0");
export const words = (t) => t.trim().split(/\s+/).length;

/** ffmpeg: $FFMPEG, else the bundled ffmpeg-static (npm install in this scripts folder), else ffmpeg on PATH. */
export function ffmpegPath() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  try { return createRequire(import.meta.url)("ffmpeg-static"); } catch { return "ffmpeg"; }
}

export function chromePath() {
  const candidates = [
    process.env.CHROME,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error("No Chrome, Edge or Chromium found. Set CHROME to its path.");
  return found;
}

/** Final frame size: the viewport times its scale, rounded to even numbers for the encoder. */
export const frameSize = (cfg) => ({ W: Math.round(cfg.viewport.width * cfg.viewport.scale / 2) * 2, H: Math.round(cfg.viewport.height * cfg.viewport.scale / 2) * 2 });

/** A shot is shots/<name>.png from capture.mjs, or an image the user dropped in (.jpg, .jpeg, .webp). */
export const shotFile = (name) => {
  const f = ["png", "jpg", "jpeg", "webp"].map((e) => path.join(DIR, "shots", `${name}.${e}`)).find((p) => fs.existsSync(p));
  if (!f) throw new Error(`missing shots/${name}.png (or .jpg/.webp): run capture.mjs or add the image`);
  return f;
};

export function mediaLength(f) {
  const m = spawnSync(ffmpegPath(), ["-i", f], { encoding: "utf8" }).stderr.match(/Duration: (\d+):(\d+):([\d.]+)/);
  if (!m) throw new Error(`cannot read ${f}`);
  return +m[1] * 3600 + +m[2] * 60 + +m[3];
}

/** Scene timing shared by both renderers: each scene lasts lead + its clip (or estimated reading time) + tail.
 *  Captions are the scene's sentences spread over its speech by length. */
export function plan(cfg) {
  const V = cfg.video, cues = [];
  let t = 0;
  const list = scenes().map((s, i) => {
    for (const shot of s.shots) shotFile(shot);
    const vo = path.join(DIR, "vo", `${id(i)}.mp3`);
    const has = fs.existsSync(vo);
    const speech = has ? mediaLength(vo) : words(s.vo) / cfg.voice.wordsPerSecond;
    const sentences = s.vo.match(/[^.!?]+[.!?]+["')]*|[^.!?]+$/g).map((x) => x.trim()).filter(Boolean);
    const chars = sentences.reduce((n, x) => n + x.length, 0);
    let at = t + V.lead;
    for (const line of sentences) { const d = (line.length / chars) * speech; cues.push([at, at + d, line]); at += d; }
    const r = { ...s, i, vo, has, speech, D: V.lead + speech + V.tail, start: t };
    t += r.D;
    return r;
  });
  return { list, total: t, cues };
}

export const srtText = (cues) => {
  const ts = (sec) => { const ms = Math.round(sec * 1000); const p = (v, n = 2) => String(v).padStart(n, "0"); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
  return cues.map(([a, b, x], i) => `${i + 1}\n${ts(a)} --> ${ts(b)}\n${x}\n`).join("\n");
};
