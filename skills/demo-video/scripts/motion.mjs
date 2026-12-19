// Renders <dir>/out/<video.output> with HyperFrames (https://hyperframes.heygen.com): the same scenes, shots and voice as
// build.mjs, but in motion. A cursor glides to each element the shot clicked or filled, clicks with a ripple, a spotlight
// ring marks it and the camera zooms in; title cards animate word by word; each scene opens with a title chip; a progress
// bar runs along the bottom; captions can be burned in.
//   node motion.mjs [--dir demo-video] [--no-render]
// The HyperFrames project is written to <dir>/hf/ (look at it with `npx hyperframes preview` inside that folder).
// Needs Node 22.19+, network access the first time (npx fetches the hyperframes CLI, and the page loads GSAP from a CDN).
import { execFileSync, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { DIR, arg, config, plan, shotFile, frameSize, srtText, ffmpegPath } from "./lib.mjs";

const HYPERFRAMES = "hyperframes@0.10.50"; // pinned so a video re-renders the same way later
const cfg = config(), V = cfg.video, B = cfg.brand;
const { W, H } = frameSize(cfg);
const { list, total, cues } = plan(cfg);
const HF = path.join(DIR, "hf"), A = path.join(HF, "assets"), OUT = path.join(DIR, "out");
fs.rmSync(A, { recursive: true, force: true }); // only what this script generates; hf/.hyperframes is the CLI's own cache
fs.mkdirSync(path.join(A, "shots"), { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const name = V.output.replace(/\.mp4$/, "");
fs.writeFileSync(path.join(OUT, `${name}.srt`), srtText(cues));
fs.writeFileSync(path.join(HF, "meta.json"), JSON.stringify({ id: name, name }));

// ---- audio: one pre-mixed track (each clip loudness-normalised and placed at its scene, music looped under it) ----
const ain = [], af = [], mix = [];
const input = (...a) => { const k = mix.length; ain.push(...a); mix.push(`[a${k}]`); return k; };
const TMP = path.join(DIR, "tmp");
fs.mkdirSync(TMP, { recursive: true });
for (const s of list) if (s.has) {
  // levelled one clip per ffmpeg call: several loudnorm filters in one amix graph collapse the output to 0 s
  const norm = path.join(TMP, `norm-${path.basename(s.vo, ".mp3")}.wav`);
  execFileSync(ffmpegPath(), ["-y", "-loglevel", "error", "-i", s.vo, "-af", `aformat=sample_rates=44100:channel_layouts=stereo${V.loudnorm ? ",loudnorm=I=-16:TP=-1.5:LRA=11,aresample=44100" : ""}`, norm]);
  const ms = Math.round((s.start + V.lead) * 1000), k = input("-i", norm);
  af.push(`[${k}:a]adelay=${ms}|${ms}[a${k}]`);
}
const music = V.music && path.resolve(DIR, V.music);
if (music && !fs.existsSync(music)) throw new Error(`music file not found: ${music}`);
if (music) { const k = input("-stream_loop", "-1", "-i", music); af.push(`[${k}:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=${V.musicVolume},afade=t=out:st=${Math.max(0, total - 3).toFixed(2)}:d=3[a${k}]`); }
if (mix.length) execFileSync(ffmpegPath(), ["-y", "-loglevel", "error", ...ain, "-filter_complex", `${af.join(";")};${mix.join("")}amix=inputs=${mix.length}:duration=longest:normalize=0,apad[out]`, "-map", "[out]", "-t", total.toFixed(2), "-c:a", "aac", "-b:a", "192k", path.join(A, "audio.m4a")], { stdio: "inherit" });

// ---- composition ----
const u = Math.min(W, H) / 1080; // 1 design px at 1080p
const f = (n) => Math.round(n * 1000) / 1000;
const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const pct = (n) => `${f(n * 100)}%`;
const els = [], tl = [];
const tw = (method, sel, ...rest) => { const at = rest.pop(); tl.push(`tl.${method}(${JSON.stringify(sel)},${rest.map((o) => JSON.stringify(o)).join(",")},${f(at)});`); };
const clip = (id, start, dur, z, inner, cls = "") => els.push(`<div id="${id}" class="clip ${cls}" data-start="${f(start)}" data-duration="${f(dur)}" data-track-index="1" style="z-index:${z}">${inner}</div>`);
const meta = (shot) => { const p = path.join(DIR, "shots", `${shot}.json`); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : {}; };
const XF = 0.45; // crossfade between shots
const CURSOR = `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M3 2l7.5 19 2.6-7.6L21 10.8z" fill="${B.ink}" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
const mark = B.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

let cur = { x: 0.5, y: 0.7 }, n = 0;
for (const s of list) {
  const d = s.D / s.shots.length;
  s.shots.forEach((shot, j) => {
    const id = `s${++n}`, t0 = s.start + j * d, dur = Math.min(total, t0 + d + XF) - t0;
    const m = meta(shot);
    if (n > 1) tw("fromTo", `#${id} > div`, { opacity: 0 }, { opacity: 1, duration: XF, ease: "power1.inOut" }, t0);

    if (m.card) { // animated title card, drawn live instead of the captured still
      const words = esc(m.card.title).split(/\s+/).map((w) => `<span class="w">${w}</span>`).join(" ");
      const sub = m.card.subtitle ?? B.tagline;
      clip(id, t0, dur, n, `<div class="card"><div class="mark">${esc(mark)}</div><h1>${words}</h1>${sub ? `<p>${esc(sub)}</p>` : ""}<div class="bar"></div></div>`);
      tw("fromTo", `#${id} .mark`, { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.6, ease: "back.out(1.8)" }, t0 + 0.1);
      if (t0 > 0) tw("fromTo", `#${id} .w`, { y: 50 * u, opacity: 0 }, { y: 0, opacity: 1, duration: 0.65, stagger: 0.09, ease: "power3.out" }, t0 + 0.25);
      tw("fromTo", `#${id} p`, { y: 20 * u, opacity: 0 }, { y: 0, opacity: 0.75, duration: 0.6, ease: "power2.out" }, t0 + 0.6);
      tw("fromTo", `#${id} .bar`, { scaleX: 0 }, { scaleX: 1, duration: 0.7, ease: "power3.inOut" }, t0 + 0.75);
      return;
    }

    const T = m.targets ?? [];
    const last = T.at(-1);
    const origin = last ? `${pct(last.x + last.w / 2)} ${pct(last.y + last.h / 2)}` : "50% 50%";
    const pad = 0.006;
    const ring = last ? `<div class="ring" style="left:${pct(last.x - pad)};top:${pct(last.y - pad * W / H)};width:${pct(last.w + 2 * pad)};height:${pct(last.h + 2 * pad * W / H)}"></div>` : "";
    clip(id, t0, dur, n, `<div><div class="cam" style="transform-origin:${origin}"><img src="assets/shots/${path.basename(shotFile(shot))}" alt="">${ring}${T.length ? `<div class="ripple"></div><div class="cursor">${CURSOR}</div>` : ""}</div></div>`);
    fs.copyFileSync(shotFile(shot), path.join(A, "shots", path.basename(shotFile(shot))));
    const cam = `#${id} .cam`;
    if (!T.length) { tw("fromTo", cam, { scale: 1 }, { scale: 1 + V.zoom, duration: dur, ease: "none" }, t0); return; }

    // cursor: enters where the last one left off, glides to each target and clicks
    const k = `#${id} .cursor`, p = `#${id} .ripple`;
    const gap = Math.min(1.1, (d * 0.5) / T.length), move = Math.min(0.75, gap * 0.75);
    tw("set", k, { x: cur.x * W, y: cur.y * H }, t0);
    tw("fromTo", k, { opacity: 0 }, { opacity: 1, duration: 0.25 }, t0 + 0.1);
    let tc = t0;
    T.forEach((r, i) => {
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2, ta = t0 + 0.35 + i * gap;
      tc = ta + move;
      tw("to", k, { x: cx * W, y: cy * H, duration: move, ease: "power2.inOut" }, ta);
      tw("to", k, { scale: 0.82, duration: 0.08, yoyo: true, repeat: 1 }, tc);
      tw("set", p, { x: cx * W, y: cy * H }, tc);
      tw("fromTo", p, { scale: 0, opacity: 0.6 }, { scale: 1, opacity: 0, duration: 0.6, ease: "power2.out" }, tc);
      cur = { x: cx, y: cy };
    });
    tw("fromTo", `#${id} .ring`, { opacity: 0, scale: 0.97 }, { opacity: 1, scale: 1, duration: 0.4, ease: "power2.out" }, tc + 0.05);
    // camera: push in on the last target (so it fills about half the frame), ease back out before the shot ends
    const Z = Math.min(1.6, Math.max(1.12, Math.min(0.5 / last.w, 0.5 / last.h)));
    if (d > 3) tw("to", cam, { scale: Z, duration: 1.1, ease: "power2.inOut" }, tc + 0.15);
    if (d > 5) tw("to", cam, { scale: 1, duration: 0.9, ease: "power2.inOut" }, t0 + d - 1);
  });

  // scene title chip
  const first = meta(s.shots[0]);
  if (V.chips !== false && s.title && !first.card) {
    const at = s.start + 0.35, dur = Math.min(3, total - at);
    clip(`c${s.i}`, at, dur, 900, `<div class="chip"><i></i>${esc(s.title)}</div>`, "over");
    tw("fromTo", `#c${s.i} .chip`, { x: -30 * u, opacity: 0 }, { x: 0, opacity: 1, duration: 0.5, ease: "power3.out" }, at);
    tw("to", `#c${s.i} .chip`, { x: -12 * u, opacity: 0, duration: 0.4, ease: "power2.in" }, at + dur - 0.45);
  }
}

if (V.captions === "burn") cues.forEach(([a, b, x], i) => {
  clip(`q${i}`, a, Math.min(b, total) - a, 940, `<div class="cap"><span>${esc(x)}</span></div>`, "over");
  tw("fromTo", `#q${i} .cap`, { opacity: 0, y: 8 * u }, { opacity: 1, y: 0, duration: 0.2 }, a);
});
if (V.progress !== false) {
  clip("prog", 0, total, 950, `<div class="prog"></div>`, "over");
  tw("fromTo", "#prog .prog", { scaleX: 0 }, { scaleX: 1, duration: total, ease: "none" }, 0);
}

const css = `
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:${B.bg}}
#root{position:relative;width:100%;height:100%;font-family:Inter,"Segoe UI",system-ui,sans-serif;color:${B.ink}}
.clip{position:absolute;inset:0;overflow:hidden}
.clip>div{position:absolute;inset:0}
.over{pointer-events:none;overflow:visible}
.cam{position:absolute;inset:0}
.cam img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.ring{position:absolute;border:${Math.max(2, 3 * u)}px solid ${B.accent};border-radius:${10 * u}px;box-shadow:0 0 0 200vmax rgba(15,23,42,.22),0 0 ${24 * u}px ${B.accent}88}
.ripple{position:absolute;left:0;top:0;width:${90 * u}px;height:${90 * u}px;margin:${-45 * u}px 0 0 ${-45 * u}px;border-radius:50%;border:${4 * u}px solid ${B.accent};background:${B.accent}33;opacity:0}
.cursor{position:absolute;left:0;top:0;width:${40 * u}px;height:${40 * u}px;margin:${-3 * u}px 0 0 ${-3 * u}px;transform-origin:0 0;filter:drop-shadow(0 ${3 * u}px ${6 * u}px rgba(0,0,0,.35));opacity:0}
.card{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 8%;background:radial-gradient(120% 90% at 20% 10%,${B.bg},#c9d4df 60%,#aab8c6)}
.mark{width:${96 * u}px;height:${96 * u}px;border-radius:${26 * u}px;background:${B.ink};color:${B.accent};display:grid;place-items:center;font:700 ${36 * u}px ui-monospace,monospace;margin-bottom:${32 * u}px}
.card h1{font-size:${(W > H ? 84 : 72) * u}px;letter-spacing:-.03em;font-weight:700;line-height:1.08}
.card .w{display:inline-block}
.card p{margin-top:${20 * u}px;font-size:${30 * u}px;opacity:.75}
.bar{width:${130 * u}px;height:${6 * u}px;border-radius:9px;background:${B.accent};margin-top:${36 * u}px}
.over>.chip{position:absolute;inset:auto;left:${48 * u}px;top:${44 * u}px;display:flex;align-items:center;gap:${14 * u}px;padding:${14 * u}px ${26 * u}px;border-radius:999px;background:${B.ink}e6;color:#fff;font-size:${28 * u}px;font-weight:600;box-shadow:0 ${8 * u}px ${30 * u}px rgba(0,0,0,.25)}
.chip i{width:${12 * u}px;height:${12 * u}px;border-radius:50%;background:${B.accent}}
.over>.cap{position:absolute;inset:auto;left:8%;right:8%;bottom:${(W > H ? 56 : 220) * u}px;text-align:center}
.cap span{display:inline;padding:${6 * u}px ${16 * u}px;line-height:1.55;font-size:${(W > H ? 36 : 44) * u}px;font-weight:600;color:#fff;background:rgba(15,23,42,.78);border-radius:${10 * u}px;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.over>.prog{position:absolute;inset:auto;left:0;right:0;bottom:0;height:${6 * u}px;background:${B.accent};transform-origin:0 50%}
`;

fs.writeFileSync(path.join(HF, "index.html"), `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=${W}, height=${H}">
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<style>${css}</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${f(total)}" data-width="${W}" data-height="${H}" data-fps="${V.fps}">
${els.join("\n")}
${mix.length ? `<audio id="mix" class="clip" src="assets/audio.m4a" data-start="0" data-duration="${f(total)}" data-track-index="0" data-volume="1"></audio>` : ""}
</div>
<script>
const tl = gsap.timeline({ paused: true });
${tl.join("\n")}
window.__timelines = window.__timelines || {};
window.__timelines["main"] = tl;
tl.seek(0);
</script>
</body>
</html>
`);
console.log(`HyperFrames project: ${HF} (${list.length} scenes, ${n} shots, ${f(total)}s)`);

// hyperframes needs ffmpeg and ffprobe on PATH: put the bundled ones (npm install in this folder) first
let probe; try { probe = createRequire(import.meta.url)("ffprobe-static").path; } catch {}
const bins = [path.dirname(ffmpegPath()), probe && path.dirname(probe)].filter((d) => d && d !== ".");
const env = { ...process.env, PATH: [...bins, process.env.PATH].join(path.delimiter) };
// one command string: npx is a .cmd on Windows and needs a shell; every argument here is ours and has no spaces
const hf = (...a) => spawnSync(["npx", "--yes", HYPERFRAMES, ...a].join(" "), { cwd: HF, env, stdio: "inherit", shell: true }).status;
if (hf("check") !== 0) { console.error("\nhyperframes check found errors (above). The project is in hf/; fix and re-run."); process.exit(1); }
if (arg("no-render")) process.exit(0);
if (hf("render", "-o", `../out/${name}.mp4`, "--fps", String(V.fps), "--quality", "high") !== 0) process.exit(1);
console.log(`\n${path.join(OUT, `${name}.mp4`)} ready\ncaptions: ${path.join(OUT, `${name}.srt`)}${V.captions === "burn" ? " (also burned in)" : ""}`);
