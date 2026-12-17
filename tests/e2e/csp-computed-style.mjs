/* Real-Chromium CSP computed-style + overflow + exit-focus checks.
   Usage: CHROME_PATH=/path/to/chrome node csp-e2e.mjs <appRoot>
   Not part of `node --test tests/*.test.mjs`: needs a Chromium binary.
   Exit 2 = Chromium unavailable (untested, not passed). */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const root = path.resolve(process.argv[2] || path.join(path.dirname(new URL(import.meta.url).pathname), "../.."));
const chromePath = process.env.CHROME_PATH || "";
if (!chromePath || !fs.existsSync(chromePath)) {
  console.error("CHROME_PATH must point at a Chromium binary; computed-style checks NOT run.");
  process.exit(2);
}
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon", ".md": "text/markdown" };
const server = http.createServer((req, res) => {
  let pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
  if (pathname === "/") pathname = "/index.html";
  const file = path.join(root, pathname);
  const rel = path.relative(root, file);
  if (rel.startsWith("..") || path.isAbsolute(rel) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); return res.end("not found");
  }
  res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;

const profile = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "csp-e2e-"));
const chrome = spawn(chromePath, [
  "--headless", "--disable-gpu", "--no-sandbox", "--remote-debugging-port=0",
  `--user-data-dir=${profile}`, "about:blank"
], { stdio: ["ignore", "pipe", "pipe"] });
let wsUrl = "";
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("chromium start timeout")), 30000);
  chrome.stderr.on("data", (chunk) => {
    const match = String(chunk).match(/DevTools listening on (ws:\/\/\S+)/);
    if (match) { wsUrl = match[1]; clearTimeout(timer); resolve(); }
  });
  chrome.once("exit", () => reject(new Error("chromium exited early")));
});
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let nextId = 1;
const pending = new Map();
const events = [];
ws.addEventListener("message", (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  else if (msg.method) events.push(msg);
});
const send = (method, params = {}, sessionId) => new Promise((resolve) => {
  const id = nextId++;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
const check = (name, ok, detail = "") => { checks.push([name, Boolean(ok), detail]); };

try {
  const { result: { targetId } } = await send("Target.createTarget", { url: `http://127.0.0.1:${port}/` });
  const { result: { sessionId } } = await send("Target.attachToTarget", { targetId, flatten: true });
  const call = (method, params) => send(method, params, sessionId);
  await call("Page.enable"); await call("Runtime.enable");
await sleep(2500);
  const evaluate = async (expression) => {
    const msg = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (msg.result?.exceptionDetails) throw new Error(JSON.stringify(msg.result.exceptionDetails).slice(0, 500));
    return msg.result?.result?.value;
  };

  for (let i = 0; i < 40; i++) {
    if (await evaluate("typeof window.__arjRequestExit === 'function'").catch(() => false)) break;
    await sleep(500);
  }
  const csp = await evaluate(`(() => {
    const attr = document.createElement("div");
    attr.setAttribute("style", "width:37px;height:5px;position:fixed;left:0;top:0");
    document.body.appendChild(attr);
    const attrWidth = getComputedStyle(attr).width;
    const cssom = document.createElement("div");
    cssom.style.cssText = "width:37px;height:5px;position:fixed;left:0;top:0";
    document.body.appendChild(cssom);
    const cssomWidth = getComputedStyle(cssom).width;
    const bar = document.createElement("div");
    bar.style.cssText = "transform:scaleX(0.37);transform-origin:left;width:200px;height:5px;position:fixed;left:0;top:0";
    document.body.appendChild(bar);
    const transform = getComputedStyle(bar).transform;
    const bboxWidth = bar.getBoundingClientRect().width;
    attr.remove(); cssom.remove(); bar.remove();
    return { attrWidth, cssomWidth, transform, bboxWidth,
             title: document.title, hasExit: typeof window.__arjRequestExit === "function" };
  })()`);
  console.log("csp probe", JSON.stringify(csp));
  check("CSP blocks style-attribute width (the 100%-bar hazard is real here)", csp.attrWidth !== "37px", csp.attrWidth);
  check("CSSOM width applies under CSP", csp.cssomWidth === "37px", csp.cssomWidth);
  check("CSSOM scaleX bar computes to 37% bbox", Math.abs(csp.bboxWidth - 74) < 2, String(csp.bboxWidth));
  check("exit prompt hook present", csp.hasExit);

  for (const [width, fontPx] of [[1440, 16], [800, 16], [480, 16], [320, 16], [320, 32], [480, 24]]) {
    await call("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
    await evaluate(`document.documentElement.style.fontSize = "${fontPx}px"; true`);
    await sleep(400);
    const overflow = await evaluate(`(() => {
      const offenders = [];
      for (const el of document.querySelectorAll("body *")) {
        const r = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        if (r.width && style.visibility !== "hidden" && style.display !== "none" && r.right > innerWidth + 1 && r.left >= 0) {
          offenders.push(el.tagName + "." + String(el.className).slice(0, 40) + "@" + Math.round(r.right));
          if (offenders.length >= 5) break;
        }
      }
      return { scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth, offenders };
    })()`);
    check(`no horizontal overflow at ${width}px font ${fontPx}px`,
      overflow.scrollWidth <= overflow.clientWidth + 1, JSON.stringify(overflow));
  }
  await call("Emulation.setDeviceMetricsOverride", { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
  await evaluate(`document.documentElement.style.fontSize = ""; true`);
  await sleep(300);

  const focus = await evaluate(`(async () => {
    const before = document.querySelector("button:not([disabled])");
    if (before) before.focus();
    const beforeText = document.activeElement ? document.activeElement.textContent.trim().split(String.fromCharCode(10))[0].slice(0, 40) : "";
    window.__arjRequestExit();
    window.__arjRequestExit(); // double-open must not stack a second prompt
    await new Promise((r) => setTimeout(r, 300));
    const stays = [...document.querySelectorAll("button")].filter((b) => b.textContent.trim() === "Stay" && b.offsetParent !== null);
    const exits = [...document.querySelectorAll("button")].filter((b) => b.textContent.trim() === "Exit" && b.offsetParent !== null);
    const focusedText = document.activeElement ? document.activeElement.textContent.trim().split(String.fromCharCode(10))[0].slice(0, 40) : "";
    if (stays[0]) stays[0].click();
    await new Promise((r) => setTimeout(r, 300));
    const staysAfter = [...document.querySelectorAll("button")].filter((b) => b.textContent.trim() === "Stay" && b.offsetParent !== null);
    return { beforeText, stayCount: stays.length, exitCount: exits.length, focusedText,
             stayAfter: staysAfter.length,
             focusAfter: document.activeElement ? document.activeElement.textContent.trim().split(String.fromCharCode(10))[0].slice(0, 40) : "" };
  })()`);
  console.log("exit focus", JSON.stringify(focus));
  check("exactly one Stay and one Exit after double exit request", focus.stayCount === 1 && focus.exitCount === 1);
  check("Stay closes the prompt", focus.stayAfter === 0);
  check("focus lands in dialog or returns after Stay",
    focus.focusedText === "Stay" || focus.focusAfter === focus.beforeText,
    `focused=${focus.focusedText} after=${focus.focusAfter} before=${focus.beforeText}`);
} finally {
  try { ws.close(); } catch { /* gone */ }
  chrome.kill("SIGKILL");
  server.close();
  fs.rmSync(profile, { recursive: true, force: true });
}
const passed = checks.filter(([, ok]) => ok).length;
for (const [name, ok, detail] of checks) console.log(ok ? "PASS" : "FAIL", name, ok ? "" : detail);
console.log(`checks ${passed}/${checks.length}`);
process.exit(passed === checks.length ? 0 : 1);
