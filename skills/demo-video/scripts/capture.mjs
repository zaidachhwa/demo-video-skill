// Drives the running app in headless Chrome and saves each shot in shots.json to <dir>/shots/<name>.png.
//   node capture.mjs [--dir demo-video] [--base http://localhost:3000] [--only name1,name2]
// Shots run in order in one tab, so in-app state (sign-ins, form input, switched accounts) carries from one to the next;
// a "go" step is a full page load and resets client-side state.
// Next to each screenshot it writes <name>.json: where the elements the shot clicked or filled sit on the final frame
// (fractions of the frame) and the title card text, so motion.mjs can animate a cursor, clicks and zooms over it.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DIR, arg, config, shots, chromePath } from "./lib.mjs";

const cfg = config();
const BASE = String(arg("base", cfg.base)).replace(/\/$/, "");
const only = arg("only") ? String(arg("only")).split(",") : null;
const OUT = path.join(DIR, "shots");
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const port = 9300 + Math.floor(Math.random() * 500);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "demo-video-"));
const chrome = spawn(chromePath(), ["--headless=new", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, "--no-first-run", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
const done = (code) => { try { chrome.kill(); } catch {} process.exit(code); };

let tabs;
for (let i = 0; i < 75 && !tabs; i++) { await sleep(200); try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch {} }
if (!tabs) { console.error("Chrome did not start."); done(1); }
const ws = new WebSocket(tabs.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0; const pend = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.error ? { error: m.error } : m.result); pend.delete(m.id); } };
const S = (method, params = {}) => new Promise((r) => { const i = ++n; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (x) => { const r = await S("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result?.value; };

await S("Page.enable"); await S("DOM.enable");
const { width, height, scale } = cfg.viewport;
await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: width < 600 });
if (cfg.hideDevOverlay) // Next.js, Vite and webpack dev overlays and badges
  await S("Page.addScriptToEvaluateOnNewDocument", { source: "addEventListener('DOMContentLoaded',()=>document.head.insertAdjacentHTML('beforeend','<style>nextjs-portal,vite-error-overlay,#webpack-dev-server-client-overlay{display:none!important}</style>'))" });
for (const p of cfg.warmup) await fetch(BASE + p).catch(() => {}); // dev servers compile on first visit

const J = JSON.stringify;
const find = (css, text) => text
  ? `[...document.querySelectorAll(${J(css ?? "button, a, [role=button], [role=tab], [role=menuitem], label")})].find(e => e.offsetParent !== null && e.innerText.trim().startsWith(${J(text)}))`
  : `document.querySelector(${J(css)})`;
let targets = [], cardText = null; // what the current shot touched
async function mouseClick(css, text) {
  targets.push({ css, text });
  const r = await ev(`(() => { const el = ${find(css, text)}; if (!el) return null; el.scrollIntoView({ block: "center" }); const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
  if (!r) throw new Error(`nothing to click: ${text ? `"${text}"` : css}`);
  // real pointer events: menus, popovers and dialogs (Radix, Headless UI, MUI) ignore synthetic .click()
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await S("Input.dispatchMouseEvent", { type, x: r.x, y: r.y, button: "left", clickCount: 1, pointerType: "mouse" });
}
const card = ({ title, subtitle = cfg.brand.tagline }) => {
  const b = cfg.brand;
  const mark = b.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return "data:text/html;charset=utf-8," + encodeURIComponent(`<!doctype html><html><body style="margin:0;height:100vh;display:grid;place-items:center;font-family:'Segoe UI',system-ui,-apple-system,sans-serif;background:radial-gradient(1200px 700px at 20% 10%,${b.bg},#c9d4df 60%,#aab8c6);color:${b.ink}">
  <div style="text-align:center;padding:0 8vw"><div style="width:84px;height:84px;margin:0 auto 28px;border-radius:24px;background:${b.ink};color:${b.accent};display:grid;place-items:center;font:700 32px ui-monospace,monospace">${mark}</div>
  <h1 style="margin:0;font-size:min(76px,11vw);letter-spacing:-2px;font-weight:650">${title}</h1>
  ${subtitle ? `<p style="margin:18px 0 0;font-size:min(28px,5vw);opacity:.75">${subtitle}</p>` : ""}
  <div style="width:120px;height:5px;border-radius:9px;background:${b.accent};margin:34px auto 0"></div></div></body></html>`);
};

const STEPS = {
  go: async (s) => { await S("Page.navigate", { url: s.go.startsWith("http") || s.go.startsWith("data:") ? s.go : BASE + s.go }); await sleep(s.wait ?? 1800); },
  card: async (s) => { cardText = s.card; await S("Page.navigate", { url: card(s.card) }); await sleep(600); },
  nav: async (s) => { // click the app's own link to that href: keeps in-memory state
    const ok = await ev(`(() => { const a = [...document.querySelectorAll('a')].find(a => a.getAttribute('href') === ${J(s.nav)}); a?.click(); return !!a; })()`);
    if (!ok) throw new Error(`no link to ${s.nav} on the page`);
    await sleep(s.wait ?? 1500);
  },
  click: async (s) => { await mouseClick(s.click); await sleep(s.wait ?? 900); },
  clickText: async (s) => { await mouseClick(s.in, s.clickText); await sleep(s.wait ?? 900); },
  fill: async (s) => { // works with React/Vue controlled inputs
    const ok = await ev(`(() => { const el = ${find(s.fill)}; if (!el) return false; const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set; set.call(el, ${J(String(s.value))}); el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
    if (!ok) throw new Error(`no field ${s.fill}`);
    targets.push({ css: s.fill });
    await sleep(s.wait ?? 400);
  },
  upload: async (s) => {
    const file = path.resolve(DIR, s.file ?? "sample.txt");
    if (!fs.existsSync(file)) fs.writeFileSync(file, s.content ?? "demo");
    const { root } = await S("DOM.getDocument");
    const { nodeId } = await S("DOM.querySelector", { nodeId: root.nodeId, selector: s.upload });
    if (!nodeId) throw new Error(`no file input ${s.upload}`);
    await S("DOM.setFileInputFiles", { nodeId, files: [file] });
    targets.push({ css: s.upload });
    await sleep(s.wait ?? 1500);
  },
  key: async (s) => {
    const codes = { Escape: 27, Enter: 13, Tab: 9 };
    for (const type of ["keyDown", "keyUp"]) await S("Input.dispatchKeyEvent", { type, key: s.key, code: s.key, windowsVirtualKeyCode: codes[s.key] ?? 0 });
    await sleep(s.wait ?? 500);
  },
  scrollTo: async (s) => { await ev(s.scrollTo === "top" ? "scrollTo(0,0)" : `${find(s.scrollTo)}?.scrollIntoView({ block: "${s.block ?? "start"}" })`); await sleep(s.wait ?? 400); },
  eval: async (s) => { await ev(s.eval); await sleep(s.wait ?? 600); },
  wait: async (s) => sleep(s.wait),
};

// box of a touched element on the current frame; a hidden file input falls back to its label or visible parent; gone or off screen = null
const rectOf = (t) => ev(`(() => { let el = ${find(t.css, t.text)}; if (el && !el.offsetWidth) el = (el.id && document.querySelector('label[for="' + CSS.escape(el.id) + '"]')) || el.closest("label") || el;
  while (el && !el.offsetWidth) el = el.parentElement; // hidden input inside a drop zone
  if (!el || !el.offsetWidth) return null; const b = el.getBoundingClientRect(); if (b.bottom < 0 || b.top > innerHeight) return null;
  const r = (v) => Math.round(v * 1e4) / 1e4; return { x: r(b.x / innerWidth), y: r(b.y / innerHeight), w: r(b.width / innerWidth), h: r(b.height / innerHeight) }; })()`).catch(() => null);

let failed = 0;
for (const shot of shots()) {
  if (only && !only.includes(shot.name)) { if (!shot.always) continue; }
  targets = []; cardText = null;
  try {
    for (const step of shot.steps ?? []) {
      const kind = Object.keys(STEPS).find((k) => k in step);
      if (!kind) throw new Error(`unknown step ${J(step)}`);
      await STEPS[kind](step);
    }
    if (shot.top !== false) await ev("scrollTo(0,0)").catch(() => {});
    if (shot.settle) await sleep(shot.settle);
    if (shot.capture === false) { console.log("ran ", shot.name); continue; }
    const { data } = await S("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUT, `${shot.name}.png`), Buffer.from(data, "base64"));
    const boxes = [];
    for (const t of targets) { const b = await rectOf(t); if (b) boxes.push(b); }
    fs.writeFileSync(path.join(OUT, `${shot.name}.json`), J({ targets: boxes, card: cardText }));
    console.log("shot", shot.name);
  } catch (e) {
    failed++;
    console.error(`FAILED ${shot.name}: ${e.message}`);
    if (!arg("keep-going")) break;
  }
}
ws.close();
done(failed ? 1 : 0);
