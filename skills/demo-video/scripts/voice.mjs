// Writes <dir>/script.md from scenes.json (the readable script for review).
// With ELEVENLABS_API_KEY set and --generate, it also creates <dir>/vo/01.mp3 ... (existing clips are kept).
//   node voice.mjs [--dir demo-video] [--generate] [--only 3,7]
// The ElevenLabs MCP connector is the preferred route (see SKILL.md); this is the API-key route.
import fs from "node:fs";
import path from "node:path";
import { DIR, arg, config, scenes, id, words } from "./lib.mjs";

const cfg = config();
const list = scenes();
const total = list.reduce((n, s) => n + words(s.vo), 0);
const secs = total / cfg.voice.wordsPerSecond + list.length * (cfg.video.lead + cfg.video.tail);
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, "0")}`;

fs.writeFileSync(path.join(DIR, "script.md"), [
  `# ${cfg.brand.name}: demo video script`,
  "",
  `${list.length} scenes · ${total} words · about ${mmss(secs)}${cfg.voice.name ? ` · voice: ${cfg.voice.name}` : ""}`,
  "",
  ...(cfg.voice.direction ? [`Voice direction: ${cfg.voice.direction}`, ""] : []),
  ...list.flatMap((s, i) => [`## ${id(i)} · ${s.title}`, "", `*On screen:* ${s.screen}`, "", `> ${s.vo}`, ""]),
].join("\n"));
console.log(`wrote ${path.join(DIR, "script.md")} (${total} words, about ${mmss(secs)})`);

if (!arg("generate")) process.exit(0);
const key = process.env.ELEVENLABS_API_KEY;
if (!key) { console.error("Set ELEVENLABS_API_KEY to generate, or use the ElevenLabs MCP connector."); process.exit(1); }
if (!cfg.voice.voice_id) { console.error("Set voice.voice_id in video.config.json first."); process.exit(1); }
const only = arg("only") ? String(arg("only")).split(",").map(Number) : null;
fs.mkdirSync(path.join(DIR, "vo"), { recursive: true });
for (const [i, s] of list.entries()) {
  if (only && !only.includes(i + 1)) continue;
  const out = path.join(DIR, "vo", `${id(i)}.mp3`);
  if (fs.existsSync(out) && !only) { console.log("keep", out); continue; }
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${cfg.voice.voice_id}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json" },
    // neighbouring scenes keep the delivery continuous across clips
    body: JSON.stringify({ text: s.vo, model_id: cfg.voice.model_id, previous_text: list[i - 1]?.vo, next_text: list[i + 1]?.vo, voice_settings: { stability: cfg.voice.stability, similarity_boost: cfg.voice.similarity_boost } }),
  });
  if (!res.ok) { console.error(`ElevenLabs refused scene ${id(i)}: ${res.status} ${await res.text()}`); process.exit(1); }
  fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  console.log("saved", out);
}
