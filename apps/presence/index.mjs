/**
 * Desktop half of Nexus.
 * Speaks the same Wi-Fi protocol as the Android app:
 * UDP presence on 47821, then a direct TCP link for chat, files, and call signals.
 * The browser UI connects to ws://127.0.0.1:49720.
 */
import dgram from 'node:dgram';
import net from 'node:net';
import os from 'node:os';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DISCOVERY = 47821;
const UI_PORT = 49720;
const STATE_FILE = path.join(os.homedir(), '.nexus-lan.json');
const NAMES = [
  'Naruto','Sasuke','Sakura','Kakashi','Itachi','Hinata','Gaara',
  'Goku','Vegeta','Gohan','Piccolo','Bulma',
  'Luffy','Zoro','Nami','Sanji','Robin','Chopper','Ace',
  'Ichigo','Rukia','Orihime','Renji',
  'Levi','Eren','Mikasa','Armin','Hange','Erwin',
  'Deku','Bakugo','Todoroki','Ochaco',
  'Tanjiro','Nezuko','Zenitsu','Inosuke','Giyu','Rengoku',
  'Gojo','Yuji','Megumi','Nobara','Sukuna',
  'Denji','Power','Aki','Makima',
  'Rem','Emilia','Subaru',
  'Senku','Kohaku','Rimuru','Shion',
];

function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { return {}; }
}
function saveState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state));
}

const WORLDS = ['konoha','namek','eastblue','soulsociety','surveycorps','uahigh','butterfly','jujutsu','devilhunter','tempest','ishigami','karakura'];
function animeMail(name) {
  const slug = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'nexus';
  let hash = 0;
  for (let i = 0; i < slug.length; i++) hash = (hash * 33 + slug.charCodeAt(i)) | 0;
  const idx = Math.abs(hash) % WORLDS.length;
  return `${slug}@${WORLDS[idx]}`;
}

const saved = loadState();
const me = {
  id: saved.id || crypto.randomBytes(8).toString('hex'),
  name: saved.name || NAMES[Math.floor(Math.random() * NAMES.length)],
  about: saved.about || '',
  story: saved.story || '',
  storyTs: saved.storyTs || 0,
};
me.mail = animeMail(me.name);
saveState(me);

const inboxDir = path.join(os.tmpdir(), 'nexus-inbox');
fs.mkdirSync(inboxDir, { recursive: true });
const inbox = new Map();
const savedFiles = new Map();

const peers = new Map();
const uiClients = new Set();

function lanIPv4() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const neti of list || []) {
      if (neti.family === 'IPv4' && !neti.internal) return neti.address;
    }
  }
  return '127.0.0.1';
}

function broadcastAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const neti of list || []) {
      if (neti.family !== 'IPv4' || neti.internal || !neti.netmask) continue;
      const ip = neti.address.split('.').map(Number);
      const mask = neti.netmask.split('.').map(Number);
      return ip.map((part, i) => (part | (~mask[i] & 255)) >>> 0).join('.');
    }
  }
  return '255.255.255.255';
}

function uiSend(obj) {
  const line = JSON.stringify(obj);
  for (const ws of uiClients) ws.send(line);
}

function tcpPort() {
  const addr = tcp.address();
  return addr && typeof addr === 'object' ? addr.port : 0;
}

function live(peer) {
  return !!(peer && peer.socket && !peer.socket.destroyed);
}

function publicPeers() {
  const now = Date.now();
  return [...peers.values()]
    .filter(p => live(p) || now - p.seen < 7000)
    .map(p => ({
      id: p.id, name: p.name, host: p.host, port: p.port, linked: live(p),
      about: p.about || '',
      ...(storyFresh(p.storyTs) ? { story: p.story, storyTs: p.storyTs } : {}),
    }));
}

function pushState() {
  const port = tcpPort();
  if (!port) return;
  uiSend({
    type: 'state',
    me: { id: me.id, name: me.name, mail: me.mail, about: me.about || '', host: lanIPv4(), port, ...(storyFresh(me.storyTs) ? { story: me.story, storyTs: me.storyTs } : {}) },
    peers: publicPeers(),
  });
}

const tcp = net.createServer(socket => bindSocket(socket, socket.remoteAddress));
tcp.listen(0, '0.0.0.0');

function storyFresh(ts) {
  return ts > 0 && Date.now() - ts < 86_400_000;
}

function helloPacket(beacon) {
  const packet = { v: 1, id: me.id, name: me.name, port: tcpPort() };
  if (beacon) packet.beacon = true;
  if (me.about) packet.about = me.about;
  if (storyFresh(me.storyTs)) {
    packet.story = me.story;
    packet.storyTs = me.storyTs;
  }
  return Buffer.from(JSON.stringify(packet));
}

function helloLine() {
  const body = { type: 'hello', id: me.id, name: me.name, port: tcpPort() };
  if (me.about) body.about = me.about;
  if (storyFresh(me.storyTs)) {
    body.story = me.story;
    body.storyTs = me.storyTs;
  }
  return JSON.stringify(body);
}

function bindSocket(socket, hostHint) {
  socket.setEncoding('utf8');
  let buf = '';
  let peer = null;
  const write = (obj) => {
    if (!socket.destroyed) socket.write(JSON.stringify(obj) + '\n');
  };
  socket.on('data', chunk => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx);
      buf = buf.slice(idx + 1);
      if (!line.trim()) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      if (msg.type === 'hello') {
        peer = remember({
          id: msg.id,
          name: msg.name,
          host: (hostHint || '').replace('::ffff:', ''),
          port: msg.port,
          about: msg.about,
          story: msg.story,
          storyTs: msg.storyTs,
        });
        peer.socket = socket;
        peer.write = write;
        pushState();
        continue;
      }
      if (!peer) continue;
      if (msg.type === 'file-begin' || msg.type === 'file-part' || msg.type === 'file-end') {
        takeFile(peer, msg, socket);
        continue;
      }
      if (msg.type === 'chat' || msg.type === 'file' || msg.type === 'signal' || msg.type === 'call' || msg.type === 'react' || msg.type === 'receipt' || msg.type === 'profile' || msg.type === 'story') {
        uiSend({ ...msg, peerId: peer.id, mine: false });
        if ((msg.type === 'chat' || msg.type === 'file') && msg.id) {
          write({ type: 'receipt', id: msg.id, state: watching === peer.id ? 'read' : 'delivered' });
        }
        if (msg.type === 'profile') peer.about = msg.about || '';
        if (msg.type === 'story') {
          peer.story = msg.text || '';
          peer.storyTs = msg.ts || Date.now();
          pushState();
        }
      }
    }
  });
  socket.on('close', () => {
    if (peer && peer.socket === socket) {
      peer.socket = null;
      peer.write = null;
      pushState();
    }
  });
  socket.on('error', () => socket.destroy());
}

function takeFile(peer, msg, socket) {
  if (msg.type === 'file-begin') {
    const filePath = path.join(inboxDir, msg.id);
    inbox.set(msg.id, {
      name: msg.name || 'file',
      mime: msg.mime || 'application/octet-stream',
      size: msg.size || 0,
      ms: msg.ms || 0,
      filePath,
      stream: fs.createWriteStream(filePath),
      got: 0,
      peerId: peer.id,
    });
    return;
  }
  const rec = inbox.get(msg.id);
  if (!rec) return;
  if (msg.type === 'file-part' && msg.data) {
    const buf = Buffer.from(msg.data, 'base64');
    if (!rec.stream.write(buf)) {
      socket.pause();
      rec.stream.once('drain', () => socket.resume());
    }
    rec.got += buf.length;
    if ((msg.n || 0) % 4 === 0) {
      uiSend({ type: 'file-progress', peerId: rec.peerId, name: rec.name, sent: rec.got, size: rec.size, mine: false });
    }
    return;
  }
  if (msg.type === 'file-end') {
    rec.stream.end(() => {
      savedFiles.set(msg.id, { path: rec.filePath, name: rec.name, mime: rec.mime });
      uiSend({
        type: 'file', peerId: rec.peerId, id: msg.id, name: rec.name, mime: rec.mime,
        size: rec.size || rec.got, ms: rec.ms || 0, href: `http://127.0.0.1:49721/files/${msg.id}`,
        ts: Date.now(), mine: false,
      });
      socket.write(JSON.stringify({ type: 'receipt', id: msg.id, state: watching === rec.peerId ? 'read' : 'delivered' }) + '\n');
    });
    inbox.delete(msg.id);
  }
}

function remember({ id, name, host, port, about, story, storyTs }) {
  if (!id || id === me.id) return null;
  const prev = peers.get(id);
  const peer = prev || { id, name, host, port, seen: 0, socket: null, write: null, about: '', story: '', storyTs: 0 };
  peer.name = name || peer.name;
  if (host) peer.host = host;
  if (port) peer.port = port;
  if (about) peer.about = about;
  if (storyFresh(storyTs) && story) {
    peer.story = story;
    peer.storyTs = storyTs;
  }
  peer.seen = Date.now();
  peers.set(id, peer);
  return peer;
}

function ensureLink(peer) {
  if (peer.socket && !peer.socket.destroyed) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: peer.host, port: peer.port }, () => {
      bindSocket(socket, peer.host);
      peer.socket = socket;
      socket.write(helloLine() + '\n');
      resolve();
    });
    socket.setTimeout(4000, () => {
      socket.destroy();
      reject(new Error('Could not reach ' + peer.name));
    });
    socket.on('error', reject);
  });
}

async function sendTo(peerId, obj) {
  const peer = peers.get(peerId);
  if (!peer) throw new Error('That device is gone');
  await ensureLink(peer);
  peer.socket.write(JSON.stringify(obj) + '\n');
}

const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
udp.on('message', (buf, rinfo) => {
  let msg;
  try { msg = JSON.parse(buf.toString('utf8')); } catch { return; }
  if (msg.v !== 1 || !msg.id || msg.id === me.id) return;
  const host = rinfo.address.replace('::ffff:', '');
  const peer = remember({ id: msg.id, name: msg.name, host, port: msg.port, about: msg.about, story: msg.story, storyTs: msg.storyTs });
  pushState();
  if (msg.beacon && peer && !live(peer) && tcpPort()) {
    udp.send(helloPacket(false), rinfo.port, host);
  }
});
udp.bind(DISCOVERY, () => {
  udp.setBroadcast(true);
  setInterval(() => {
    const port = tcpPort();
    if (!port) return;
    const packet = helloPacket(true);
    udp.send(packet, DISCOVERY, '255.255.255.255');
    udp.send(packet, DISCOVERY, broadcastAddress());
    const now = Date.now();
    let changed = false;
    for (const [id, peer] of peers) {
      if (!live(peer) && now - peer.seen > 7000) {
        peers.delete(id);
        changed = true;
      }
    }
    if (changed) pushState();
  }, 2000);
});

function wsAccept(key) {
  return crypto.createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');
}

function encodeFrame(text) {
  const payload = Buffer.from(text);
  const len = payload.length;
  let header;
  if (len < 126) header = Buffer.from([0x81, len]);
  else if (len < 65536) header = Buffer.from([0x81, 126, len >> 8, len & 255]);
  else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function attachUi(socket) {
  let buf = Buffer.alloc(0);
  const client = {
    send(text) { if (!socket.destroyed) socket.write(encodeFrame(text)); },
  };
  uiClients.add(client);
  pushState();
  socket.on('data', data => {
    buf = Buffer.concat([buf, data]);
    while (buf.length >= 2) {
      const opcode = buf[0] & 0x0f;
      let len = buf[1] & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        len = Number(buf.readBigUInt64BE(2));
        offset = 10;
      }
      const masked = (buf[1] & 0x80) !== 0;
      if (masked) {
        if (buf.length < offset + 4 + len) return;
      } else if (buf.length < offset + len) return;
      let payload;
      if (masked) {
        const mask = buf.subarray(offset, offset + 4);
        offset += 4;
        payload = Buffer.from(buf.subarray(offset, offset + len));
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      } else {
        payload = buf.subarray(offset, offset + len);
      }
      buf = buf.subarray(offset + len);
      if (opcode === 0x8) { socket.end(); return; }
      if (opcode !== 0x1) continue;
      let msg;
      try { msg = JSON.parse(payload.toString('utf8')); } catch { continue; }
      handleUi(msg).catch(err => client.send(JSON.stringify({ type: 'error', message: err.message })));
    }
  });
  socket.on('close', () => uiClients.delete(client));
  socket.on('error', () => socket.destroy());
}

let watching = '';

async function handleUi(msg) {
  if (msg.type === 'watching') {
    watching = String(msg.peerId || '');
    return;
  }
  if (msg.type === 'profile') {
    me.about = String(msg.about || '').trim().slice(0, 80);
    saveState(me);
    const note = { type: 'profile', about: me.about, name: me.name, from: me.id };
    for (const peer of peers.values()) if (live(peer)) peer.write(note);
    pushState();
    return;
  }
  if (msg.type === 'story' && msg.text) {
    me.story = String(msg.text).trim().slice(0, 140);
    me.storyTs = Date.now();
    saveState(me);
    const note = { type: 'story', id: crypto.randomBytes(6).toString('hex'), text: me.story, ts: me.storyTs, from: me.id, name: me.name };
    for (const peer of peers.values()) if (live(peer)) peer.write(note);
    uiSend({ type: 'story', peerId: me.id, name: me.name, text: me.story, ts: me.storyTs, mine: true });
    pushState();
    return;
  }
  if (msg.type === 'receipt' && msg.peerId && msg.id) {
    await sendTo(msg.peerId, { type: 'receipt', id: msg.id, state: 'read' });
    return;
  }
  if (msg.type === 'rename') return;
  if (msg.type === 'pair' && msg.host && msg.port && msg.id) {
    remember({ id: msg.id, name: msg.name || 'Device', host: msg.host, port: Number(msg.port) });
    pushState();
    return;
  }
  if (msg.type === 'react' && msg.peerId && msg.id) {
    await sendTo(msg.peerId, { type: 'react', id: msg.id, emoji: msg.emoji || '', from: me.id, name: me.name });
    uiSend({ type: 'react', peerId: msg.peerId, id: msg.id, emoji: msg.emoji || '', mine: true });
    return;
  }
  if (msg.type === 'chat' && msg.peerId && msg.text) {
    const id = crypto.randomBytes(6).toString('hex');
    const ts = Date.now();
    await sendTo(msg.peerId, { type: 'chat', id, text: String(msg.text), from: me.id, name: me.name, ts });
    uiSend({ type: 'chat', peerId: msg.peerId, id, text: String(msg.text), ts, mine: true });
    return;
  }
  if ((msg.type === 'file-begin' || msg.type === 'file-part' || msg.type === 'file-end') && msg.peerId && msg.id) {
    const out = { type: msg.type, id: msg.id, from: me.id, name: me.name };
    if (msg.name) out.fileName = msg.name;
    if (msg.type === 'file-begin' || msg.type === 'file-end') {
      out.name = msg.name;
      out.mime = msg.mime || 'application/octet-stream';
      out.size = msg.size || 0;
      if (msg.ms) out.ms = msg.ms;
    }
    if (msg.type === 'file-part') {
      out.n = msg.n;
      out.data = msg.data;
    }
    await sendTo(msg.peerId, out);
    if (msg.type === 'file-part' && msg.n % 4 === 0) {
      uiSend({ type: 'file-progress', peerId: msg.peerId, name: msg.name, sent: msg.sent || 0, size: msg.size || 0, mine: true });
    }
    if (msg.type === 'file-end') {
      uiSend({
        type: 'file', peerId: msg.peerId, id: msg.id, name: msg.name,
        mime: msg.mime, size: msg.size || 0, ms: msg.ms || 0, ts: Date.now(), mine: true,
      });
    }
    return;
  }
  if ((msg.type === 'signal' || msg.type === 'call') && msg.peerId) {
    await sendTo(msg.peerId, { type: msg.type, data: msg.data, kind: msg.kind, phase: msg.phase, from: me.id, name: me.name });
  }
}

http.createServer((req, res) => {
  const id = decodeURIComponent(String(req.url || '').replace(/^\/files\//, '').split('?')[0]);
  const file = savedFiles.get(id);
  if (!file) {
    res.writeHead(404);
    res.end();
    return;
  }
  const safe = String(file.name || 'file').replace(/["\r\n]/g, '');
  res.writeHead(200, {
    'Content-Type': file.mime || 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${safe}"`,
    'Access-Control-Allow-Origin': '*',
  });
  fs.createReadStream(file.path).pipe(res);
}).listen(49721, '127.0.0.1');

const ui = http.createServer((req, res) => {
  res.writeHead(200, { 'Access-Control-Allow-Origin': '*' });
  res.end('nexus');
});
ui.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.destroy(); return; }
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: ' + wsAccept(key) + '\r\n\r\n'
  );
  attachUi(socket);
});
ui.listen(UI_PORT, '127.0.0.1', () => {
  console.log(`[nexus] ${me.name} (${me.id}) on ${lanIPv4()}:${tcp.address().port}`);
  console.log(`[nexus] UI ws://127.0.0.1:${UI_PORT}`);
});
