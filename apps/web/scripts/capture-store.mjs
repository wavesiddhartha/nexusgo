/**
 * Capture Play phone screenshots from the static export.
 * Usage: node scripts/capture-store.mjs http://127.0.0.1:4173
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const base = process.argv[2] || 'http://127.0.0.1:4173';
const outDir = path.resolve(process.argv[3] || '../../store/screenshots');
fs.mkdirSync(outDir, { recursive: true });

const shots = [
  ['01-intro', 'intro'],
  ['02-chats', 'home'],
  ['03-conversation', 'chat'],
  ['04-photos', 'media'],
  ['05-typing', 'typing'],
  ['06-you', 'settings'],
  ['07-dark', 'dark'],
  ['08-file-transfer', 'files'],
];

const chrome = process.env.CHROME || '/usr/local/bin/google-chrome';
const port = 9222;
const child = spawn(chrome, [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--hide-scrollbars',
  `--remote-debugging-port=${port}`,
  'about:blank',
], { stdio: 'ignore' });

function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

async function cdp() {
  for (let i = 0; i < 40; i++) {
    try {
      const ver = await fetch(`http://127.0.0.1:${port}/json/version`).then(r => r.json());
      return ver.webSocketDebuggerUrl;
    } catch { await sleep(150); }
  }
  throw new Error('Chrome did not open a debugging port');
}

const wsUrl = await cdp();
const ws = new WebSocket(wsUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let seq = 0;
const pending = new Map();
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) pending.get(msg.id)(msg.result);
};
function send(method, params = {}) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise(resolve => pending.set(id, resolve));
}

const width = 390;
const height = 693;
const scale = 1080 / width;

for (const [name, scene] of shots) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const list = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
  const page = list.find(item => item.id === targetId);
  const pageWs = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(resolve => { pageWs.onopen = resolve; });
  let pageSeq = 0;
  const pagePending = new Map();
  pageWs.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pagePending.has(msg.id)) pagePending.get(msg.id)(msg);
  };
  const call = (method, params = {}) => {
    const id = ++pageSeq;
    pageWs.send(JSON.stringify({ id, method, params }));
    return new Promise(resolve => pagePending.set(id, resolve));
  };
  await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: scale, mobile: true,
  });
  await call('Page.navigate', { url: `${base}/?demo=${scene}` });
  await sleep(400);
  const deadline = Date.now() + 8000;
  let ready = false;
  while (Date.now() < deadline) {
    const result = await call('Runtime.evaluate', {
      expression: `document.querySelector('[data-ready="true"][data-screen="${scene}"]') ? 'yes' : ''`,
      returnByValue: true,
    });
    if (result.result?.result?.value === 'yes') { ready = true; break; }
    await sleep(150);
  }
  if (!ready) console.error('not ready', scene);
  await sleep(250);
  const shot = await call('Page.captureScreenshot', { format: 'png' });
  const file = path.join(outDir, `${name}.png`);
  fs.writeFileSync(file, Buffer.from(shot.result.data, 'base64'));
  console.log(file, ready ? 'ok' : 'UNREADY');
  pageWs.close();
  await send('Target.closeTarget', { targetId });
}

ws.close();
child.kill();
process.exit(0);
