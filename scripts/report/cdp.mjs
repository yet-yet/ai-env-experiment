// 用 Edge 的 DevTools 协议驱动真实浏览器：截网页、打印 PDF（带页码）。
// 单独运行：node scripts/report/cdp.mjs <url> <out.png> [width] [height]
import fs from "node:fs";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";

let child = null;
let ws = null;
let nextId = 1;
const pending = new Map();
const events = new Map();

function on(method, fn) {
  if (!events.has(method)) events.set(method, []);
  events.get(method).push(fn);
}

function send(method, params = {}, sessionId) {
  const id = nextId++;
  const payload = { id, method, params };
  if (sessionId) payload.sessionId = sessionId;
  ws.send(JSON.stringify(payload));
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, method });
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`timeout: ${method}`));
      }
    }, 120000);
  });
}

export async function launch({ port = 9333, profile } = {}) {
  const { spawn } = await import("node:child_process");
  const ud = profile || path.join(process.env.TEMP || ".", `edge-cdp-${Date.now()}`);
  child = spawn(EDGE, [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${ud}`,
    "about:blank",
  ], { stdio: "ignore", detached: false });

  let info = null;
  for (let i = 0; i < 80; i++) {
    await delay(250);
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) { info = await r.json(); break; }
    } catch {}
  }
  if (!info) throw new Error("Edge 未能启动调试端口");
  ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener("open", res, { once: true });
    ws.addEventListener("error", rej, { once: true });
  });
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
      else resolve(msg.result);
    } else if (msg.method) {
      for (const fn of events.get(msg.method) || []) fn(msg.params, msg.sessionId);
    }
  });
  return info;
}

export async function newPage() {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  return { targetId, sessionId };
}

export async function shot(page, { url, out, width = 1200, height = 700, scale = 1.5, wait = 1500, fullPage = false, mobile = false }) {
  const { sessionId } = page;
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile }, sessionId);
  const loaded = new Promise((res) => {
    const timer = setTimeout(res, 30000);
    on("Page.loadEventFired", () => { clearTimeout(timer); res(); });
  });
  await send("Page.enable", {}, sessionId);
  await send("Page.navigate", { url }, sessionId);
  await loaded;
  await delay(wait);
  let params = { format: "png" };
  if (fullPage) {
    const { contentSize } = await send("Page.getLayoutMetrics", {}, sessionId);
    params = {
      format: "png",
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: contentSize.width, height: Math.min(contentSize.height, 4000), scale: 1 },
    };
  }
  const { data } = await send("Page.captureScreenshot", params, sessionId);
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, Buffer.from(data, "base64"));
  return out;
}

export async function pdf(page, { url, out, wait = 1200, footer = true }) {
  const { sessionId } = page;
  const loaded = new Promise((res) => {
    const timer = setTimeout(res, 40000);
    on("Page.loadEventFired", () => { clearTimeout(timer); res(); });
  });
  await send("Page.enable", {}, sessionId);
  await send("Emulation.setDeviceMetricsOverride", { width: 860, height: 1200, deviceScaleFactor: 1, mobile: false }, sessionId);
  await send("Page.navigate", { url }, sessionId);
  await loaded;
  await delay(wait);
  const footerTemplate = footer
    ? `<div style="width:100%;font-family:'Times New Roman',SimSun,serif;font-size:8.5pt;color:#333;text-align:center;margin:0 0 4mm 0;">
         <span class="pageNumber"></span> / <span class="totalPages"></span>
       </div>`
    : "<div></div>";
  const { data } = await send("Page.printToPDF", {
    printBackground: true,
    displayHeaderFooter: footer,
    headerTemplate: "<div></div>",
    footerTemplate,
    marginTop: 0.86,
    marginBottom: 0.79,
    marginLeft: 0.79,
    marginRight: 0.79,
    paperWidth: 8.27,
    paperHeight: 11.69,
    preferCSSPageSize: false,
  }, sessionId);
  fs.writeFileSync(out, Buffer.from(data, "base64"));
  return out;
}

export async function close() {
  try { await send("Browser.close"); } catch {}
  try { ws && ws.close(); } catch {}
  try { if (child) child.kill(); } catch {}
}

// 在页面里执行一段 JS 并取回结果，用于客观测量布局
export async function run(page, expression) {
  const { result } = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  }, page.sessionId);
  return result?.value;
}

// 设置视口尺寸（可移动端模拟）
export async function viewport(page, { width, height, scale = 1, mobile = false }) {
  await send("Emulation.setDeviceMetricsOverride", {
    width, height, deviceScaleFactor: scale, mobile,
  }, page.sessionId);
}

// 打开一个地址并等待加载
export async function goto(page, url, wait = 1500) {
  const loaded = new Promise((res) => {
    const timer = setTimeout(res, 30000);
    on("Page.loadEventFired", () => { clearTimeout(timer); res(); });
  });
  await send("Page.enable", {}, page.sessionId);
  await send("Page.navigate", { url }, page.sessionId);
  await loaded;
  await delay(wait);
}

if (process.argv[1] && process.argv[1].endsWith("cdp.mjs")) {
  const [url, out, w, h] = process.argv.slice(2);
  await launch({});
  const page = await newPage();
  await shot(page, { url, out, width: Number(w) || 1200, height: Number(h) || 700 });
  await close();
  console.log(out);
  process.exit(0);
}