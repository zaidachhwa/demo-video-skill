// Renders <dir>/out/<video.output> (1920x1080 by default) from shots/ and vo/, plus captions and optional music.
//   node build.mjs [--dir demo-video]
// A scene without vo/NN.mp3 gets silence for its estimated reading time, so the cut can be previewed before any voiceover.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DIR, config, scenes, id, words, ffmpegPath } from "./lib.mjs";

const cfg = config();
const V = cfg.video;
const FF = ffmpegPath();
const list = scenes();
const W = Math.round(cfg.viewport.width * cfg.viewport.scale / 2) * 2, H = Math.round(cfg.viewport.height * cfg.viewport.scale / 2) * 2;
const TMP = path.join(DIR, "tmp"), OUT = path.join(DIR, "out");
fs.mkdirSync(TMP, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
const ff = (args, cwd) => execFileSync(FF, ["-y", "-loglevel", "error", ...args], { stdio: ["ignore", "inherit", "inherit"], cwd });
const length = (f) => {
  const m = spawnSync(FF, ["-i", f], { encoding: "utf8" }).stderr.match(/Duration: (\d+):(\d+):([\d.]+)/);
  if (!m) throw new Error(`cannot read ${f}`);
  return +m[1] * 3600 + +m[2] * 60 + +m[3];
};
// a shot is shots/<name>.png from capture.mjs, or an image the user dropped in (.jpg, .jpeg, .webp)
const shotFile = (name) => {
  const f = ["png", "jpg", "jpeg", "webp"].map((e) => path.join(DIR, "shots", `${name}.${e}`)).find((p) => fs.existsSync(p));
  if (!f) throw new Error(`missing shots/${name}.png (or .jpg/.webp): run capture.mjs or add the image`);
  return f;
};
for (const s of list) for (const shot of s.shots) shotFile(shot);

let t = 0, missing = 0;
const cues = [];
for (const [i, s] of list.entries()) {
  const vo = path.join(DIR, "vo", `${id(i)}.mp3`);
  const has = fs.existsSync(vo);
  if (!has) missing++;
  const speech = has ? length(vo) : words(s.vo) / cfg.voice.wordsPerSecond;
  const D = V.lead + speech + V.tail;
  const F = Math.max(1, Math.round((D / s.shots.length) * V.fps));
  const args = [];
  for (const shot of s.shots) args.push("-i", shotFile(shot));
  if (has) args.push("-i", vo); else args.push("-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo");
  const k = s.shots.length;
  const filter = [
    // slow push-in on each shot; upscaled first so the zoom does not wobble; other aspect ratios are letterboxed on the brand bg
    ...s.shots.map((_, j) => `[${j}:v]scale=${W * 1.5}:${H * 1.5}:force_original_aspect_ratio=decrease,pad=${W * 1.5}:${H * 1.5}:(ow-iw)/2:(oh-ih)/2:color=${cfg.brand.bg.replace("#", "0x")},zoompan=z='min(zoom+${(V.zoom / F).toFixed(6)},${1 + V.zoom})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${F}:s=${W}x${H}:fps=${V.fps},setsar=1[v${j}]`),
    `${s.shots.map((_, j) => `[v${j}]`).join("")}concat=n=${k}:v=1:a=0,fade=t=in:st=0:d=${V.fade},fade=t=out:st=${(D - V.fade).toFixed(2)}:d=${V.fade},format=yuv420p[v]`,
    `[${k}:a]aformat=sample_rates=44100:channel_layouts=stereo,${has && V.loudnorm ? "loudnorm=I=-16:TP=-1.5:LRA=11,aresample=44100," : ""}adelay=${Math.round(V.lead * 1000)}|${Math.round(V.lead * 1000)},apad[a]`,
  ].join(";");
  ff([...args, "-filter_complex", filter, "-map", "[v]", "-map", "[a]", "-t", D.toFixed(2), "-r", `${V.fps}`, "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-c:a", "aac", "-ar", "44100", "-b:a", "192k", path.join(TMP, `${id(i)}.mp4`)]);

  // captions: the scene's sentences, spread over its speech by length
  const sentences = s.vo.match(/[^.!?]+[.!?]+["')]*|[^.!?]+$/g).map((x) => x.trim()).filter(Boolean);
  const chars = sentences.reduce((n, x) => n + x.length, 0);
  let at = t + V.lead;
  for (const line of sentences) { const d = (line.length / chars) * speech; cues.push([at, at + d, line]); at += d; }
  console.log(`scene ${id(i)}  ${D.toFixed(1)}s${has ? "" : "  (no voiceover: silent, estimated length)"}`);
  t += D;
}

const name = V.output.replace(/\.mp4$/, "");
const srt = (sec) => { const ms = Math.round(sec * 1000); const p = (v, n = 2) => String(v).padStart(n, "0"); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
fs.writeFileSync(path.join(OUT, `${name}.srt`), cues.map(([a, b, x], i) => `${i + 1}\n${srt(a)} --> ${srt(b)}\n${x}\n`).join("\n"));

fs.writeFileSync(path.join(TMP, "list.txt"), list.map((_, i) => `file '${id(i)}.mp4'`).join("\n"));
const joined = path.join(TMP, "joined.mp4");
ff(["-f", "concat", "-safe", "0", "-i", path.join(TMP, "list.txt"), "-c", "copy", joined]);

// final pass: optional background music (looped, quiet, faded out) and optional burned-in captions
const final = path.join(OUT, `${name}.mp4`);
const music = V.music && path.resolve(DIR, V.music);
if (music && !fs.existsSync(music)) throw new Error(`music file not found: ${music}`);
const burn = V.captions === "burn";
const args = ["-i", "tmp/joined.mp4"];
const fc = [];
if (music) { args.push("-stream_loop", "-1", "-i", music); fc.push(`[1:a]volume=${V.musicVolume},afade=t=out:st=${Math.max(0, t - 3).toFixed(2)}:d=3[m];[0:a][m]amix=inputs=2:duration=first:normalize=0[a]`); }
if (burn) fc.push(`[0:v]subtitles=out/${name}.srt:force_style='FontName=Segoe UI,FontSize=20,PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,BorderStyle=3,Outline=1,Shadow=0,MarginV=36'[v]`);
ff([...args, ...(fc.length ? ["-filter_complex", fc.join(";")] : []), "-map", burn ? "[v]" : "0:v", "-map", music ? "[a]" : "0:a", "-c:v", burn ? "libx264" : "copy", ...(burn ? ["-preset", "medium", "-crf", "20"] : []), "-c:a", music ? "aac" : "copy", ...(music ? ["-b:a", "192k"] : []), "-t", t.toFixed(2), "-movflags", "+faststart", `out/${name}.mp4`], DIR);
fs.rmSync(joined);

const mmss = `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, "0")}`;
console.log(`\n${final} ready (${mmss}${missing ? `, ${missing} scene(s) without voiceover` : ""})${V.captions === "none" ? "" : `\ncaptions: ${path.join(OUT, `${name}.srt`)}${burn ? " (also burned in)" : ""}`}`);
