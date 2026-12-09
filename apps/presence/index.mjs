/**
 * Desktop half of NexusGo.
 * Same Wi-Fi protocol as the Android app: signed UDP presence on 47821,
 * then a direct TCP link. The browser UI connects to ws://127.0.0.1:49720.
 * No cloud signaling.
 */
import dgram from 'node:dgram';
import net from 'node:net';
import os from 'node:os';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import {
  cleanName, createIdentity, deviceId, freshNonce, signedBeacon, signedHello, signedProof,
  verifyBeacon, verifyHello, verifyProof,
} from './protocol.mjs';

const DISCOVERY = 47821;
const UI_PORT = 49720;
const STATE_FILE = path.join(os.homedir(), '.nexus-lan.json');
const inboxDir = path.join(os.tmpdir(), 'nexus-inbox');
fs.mkdirSync(inboxDir, { recursive: true });

function loadFile() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { return {}; }
}

const saved = loadFile();
const me = saved.priv && saved.pub
  ? {
      ...createIdentity(saved.name),
      ...saved,
      id: deviceId(saved.pub),
      name: cleanName(saved.name) || saved.name,
      rev: Math.max(1, Number(saved.rev) || 1),
      seq: (Number(saved.seq) || 1) + 1000,
      about: saved.about || '',
    }
  : createIdentity(saved.name || '');
if (!saved.priv) me.about = saved.about || '';

const peers = new Map();
const messages = Array.isArray(saved.messages) ? saved.messages.slice(-500) : [];
const outbox = Array.isArray(saved.outbox) ? saved.outbox : [];
for (const peer of saved.peers || []) {
  if (peer && peer.id && peer.pub) peers.set(peer.id, { ...peer, socket: null, write: null, authed: false, online: false });
}

let seqSaves = 0;
function save() {
  const body = {
    id: me.id, name: me.name, rev: me.rev, seq: me.seq, about: me.about || '',
    pub: me.pub, priv: me.priv,
    peers: [...peers.values()].filter(p => p.verified).slice(0, 80).map(p => ({
      id: p.id, name: p.name, pub: p.pub, rev: p.rev || 1, seq: p.seq || 0,
      host: p.host || '', port: p.port || 0, about: p.about || '', seen: p.seen || 0, verified: true,
    })),
    messages: messages.slice(-500),
    outbox,
  };
  fs.writeFileSync(STATE_FILE, JSON.stringify(body), { mode: 0o600 });
}
save();

const uiClients = new Set();
const incoming = new Map();
let watching = '';
let tcpPort = 0;

function lanIPv4() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const neti of list || []) {
      if (neti.family === 'IPv4' && !neti.internal) return neti.address;
    }
  }
  return '127.0.0.1';
}

function broadcastAddresses() {
  const found = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const neti of list || []) {
      if (neti.family !== 'IPv4' || neti.internal || !neti.netmask) continue;
      const ip = neti.address.split('.').map(Number);
      const mask = neti.netmask.split('.').map(Number);
      found.push(ip.map((part, i) => (part | (~mask[i] & 255)) >>> 0).join('.'));
    }
  }
  return found;
}

function uiSend(obj) {
  const line = JSON.stringify(obj);
  for (const ws of uiClients) ws.send(line);
}

function record(ev) {
  messages.push(ev);
  while (messages.length > 500) messages.shift();
  save();
}

function publicPeers() {
  const now = Date.now();
  return [...peers.values()]
    .filter(p => p.verified && p.name)
    .map(p => ({
      id: p.id, name: p.name, host: p.host || '', port: p.port || 0,
      linked: !!(p.authed && p.socket && !p.socket.destroyed),
      online: !!(p.authed && p.socket && !p.socket.destroyed) || (p.verified && now - (p.seen || 0) < 8000),
      about: p.about || '', seen: p.seen || 0, rev: p.rev || 1,
    }))
    .sort((a, b) => Number(b.online) - Number(a.online) || b.seen - a.seen);
}

function pushState() {
  if (!tcpPort) return;
  uiSend({
    type: 'state',
    me: { id: me.id, name: me.name, about: me.about || '', host: lanIPv4(), port: tcpPort, rev: me.rev },
    peers: publicPeers(),
  });
}

function applyRev(peer, name, rev) {
  const previous = peer.name || '';
  const previousRev = peer.rev || 0;
  if (!name || rev < 1) return;
  if (previousRev && rev < previousRev) return;
  if (previousRev && rev === previousRev && previous && previous !== name) return;
  const renamed = previous && previous !== name && rev > previousRev;
  peer.name = name;
  peer.rev = rev;
  if (renamed) {
    const ev = {
      type: 'system', peerId: peer.id, id: `sys-${peer.id}-${rev}`,
      text: `${previous} is now ${name}`, ts: Date.now(), mine: false, seen: true,
    };
    if (!messages.some(item => item.id === ev.id)) {
      record(ev);
      uiSend(ev);
    }
  }
}

function rememberVerified(info, host) {
  let peer = peers.get(info.id);
  if (peer && peer.pub && peer.pub !== info.pub) {
    console.warn('[nexus] blocked impersonation of', info.id);
    return null;
  }
  if (!peer) {
    peer = { id: info.id, socket: null, write: null, authed: false };
    peers.set(info.id, peer);
  }
  const previous = peer.name;
  const previousRev = peer.rev || 0;
  peer.pub = info.pub;
  peer.verified = true;
  if (host) peer.host = host;
  if (info.port) peer.port = info.port;
  peer.seen = Date.now();
  applyRev(peer, info.name, info.rev);
  if (!peer.name) peer.name = previous || info.name;
  if (!peer.rev) peer.rev = previousRev || info.rev;
  return peer;
}

const tcp = net.createServer(socket => bindSocket(socket, String(socket.remoteAddress || '').replace('::ffff:', ''), false));
tcp.listen(0, '0.0.0.0', () => {
  const addr = tcp.address();
  tcpPort = addr && typeof addr === 'object' ? addr.port : 0;
  console.log(`[nexus] ${me.name} (${me.id}) on ${lanIPv4()}:${tcpPort}`);
  pushState();
});

function bindSocket(socket, hostHint, initiator) {
  socket.setEncoding('utf8');
  socket.setNoDelay(true);
  let buf = '';
  const link = { nonce: freshNonce(), proved: false, peer: null, helloSent: false };
  const write = (obj) => { if (!socket.destroyed) socket.write(JSON.stringify(obj) + '\n'); };
  const sendHello = () => {
    if (link.helloSent || !tcpPort) return;
    const hello = signedHello(me, tcpPort, link.nonce);
    if (me.about) hello.about = me.about;
    write(hello);
    link.helloSent = true;
  };
  if (initiator) sendHello();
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
        const hello = verifyHello(msg);
        if (!hello.ok) { socket.destroy(); return; }
        const peer = rememberVerified(hello, hostHint);
        if (!peer) { socket.destroy(); return; }
        link.peer = peer;
        if (!link.helloSent) sendHello();
        write(signedProof(me, hello.nonce));
        continue;
      }
      if (msg.type === 'proof') {
        if (!link.peer) continue;
        if (!verifyProof(link.peer.pub, link.peer.id, link.nonce, msg.sig)) {
          socket.destroy();
          return;
        }
        link.proved = true;
        if (link.peer.socket && link.peer.socket !== socket) {
          const iAmLower = me.id < link.peer.id;
          const mineShouldLive = initiator === iAmLower;
          if (!mineShouldLive) { socket.destroy(); return; }
          link.peer.socket.destroy();
        }
        link.peer.socket = socket;
        link.peer.write = write;
        link.peer.authed = true;
        link.peer.online = true;
        flush(link.peer);
        pushState();
        save();
        continue;
      }
      if (!link.proved || !link.peer) continue;
      link.peer.seen = Date.now();
      onMessage(link.peer, msg, write, socket);
    }
  });
  socket.on('close', () => {
    if (link.peer && link.peer.socket === socket) {
      link.peer.socket = null;
      link.peer.write = null;
      link.peer.authed = false;
      pushState();
    }
  });
  socket.on('error', () => socket.destroy());
}

function onMessage(peer, msg, write, socket) {
  if (msg.type === 'rename') {
    applyRev(peer, cleanName(msg.name), Number(msg.rev));
    save();
    pushState();
    return;
  }
  if (msg.type === 'profile') {
    peer.about = String(msg.about || '').slice(0, 80);
    save();
    pushState();
    return;
  }
  if (msg.type === 'typing') {
    uiSend({ type: 'typing', peerId: peer.id, on: !!msg.on, name: peer.name });
    return;
  }
  if (msg.type === 'receipt') {
    const state = msg.state === 'read' ? 'read' : 'delivered';
    const found = messages.find(item => item.id === msg.id && item.peerId === peer.id && item.mine);
    if (found) {
      const rank = { queued: 0, sent: 1, delivered: 2, read: 3 };
      if ((rank[state] ?? 0) >= (rank[found.receipt] ?? 0)) found.receipt = state;
      save();
    }
    uiSend({ type: 'receipt', peerId: peer.id, id: msg.id, state });
    return;
  }
  if (msg.type === 'react') {
    const found = messages.find(item => item.id === msg.id);
    if (found) {
      const rest = (found.reactions || []).filter(item => item.mine);
      found.reactions = msg.emoji ? [...rest, { emoji: msg.emoji, mine: false }] : rest;
      save();
    }
    uiSend({ type: 'react', peerId: peer.id, id: msg.id, emoji: msg.emoji || '', mine: false });
    return;
  }
  if (msg.type === 'delete' && msg.id) {
    const before = messages.length;
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i].id === msg.id) messages.splice(i, 1);
    if (messages.length !== before) save();
    uiSend({ type: 'delete', peerId: peer.id, id: msg.id });
    return;
  }
  if (msg.type === 'chat') {
    if (messages.some(item => item.id === msg.id)) return;
    const here = watching === peer.id;
    const ev = {
      type: 'chat', peerId: peer.id, id: msg.id, text: String(msg.text || ''),
      ts: msg.ts || Date.now(), mine: false, seen: here, name: peer.name,
    };
    record(ev);
    uiSend(ev);
    write({ type: 'receipt', id: msg.id, state: here ? 'read' : 'delivered' });
    return;
  }
  if (msg.type === 'file-begin' || msg.type === 'file-part' || msg.type === 'file-end' || msg.type === 'file-cancel') {
    takeFile(peer, msg, write, socket);
    return;
  }
  if (msg.type === 'file-offset') {
    uiSend({ type: 'file-offset', peerId: peer.id, id: msg.id, sent: Number(msg.offset) || 0 });
  }
}

function takeFile(peer, msg, write, socket) {
  if (msg.type === 'file-cancel') {
    const rec = incoming.get(msg.id);
    if (rec) {
      rec.stream.destroy();
      fs.rmSync(rec.filePath, { force: true });
      incoming.delete(msg.id);
    }
    uiSend({ type: 'file-cancelled', peerId: peer.id, id: msg.id });
    return;
  }
  if (msg.type === 'file-begin') {
    const filePath = path.join(inboxDir, String(msg.id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40));
    let have = 0;
    if (fs.existsSync(filePath) && fs.statSync(filePath).size > 0 && fs.statSync(filePath).size <= (msg.size || 0)) {
      have = fs.statSync(filePath).size;
    } else if (fs.existsSync(filePath)) fs.rmSync(filePath, { force: true });
    const stream = fs.createWriteStream(filePath, { flags: have ? 'a' : 'w' });
    incoming.set(msg.id, {
      name: msg.name || 'file', mime: msg.mime || 'application/octet-stream',
      size: msg.size || 0, ms: msg.ms || 0, filePath, stream, got: have, peerId: peer.id,
    });
    write({ type: 'file-offset', id: msg.id, offset: have });
    uiSend({ type: 'file-progress', peerId: peer.id, id: msg.id, name: msg.name || 'file', sent: have, size: msg.size || 0, mine: false });
    return;
  }
  const rec = incoming.get(msg.id);
  if (!rec) return;
  if (msg.type === 'file-part' && msg.data) {
    const buf = Buffer.from(msg.data, 'base64');
    if (!rec.stream.write(buf)) {
      socket.pause();
      rec.stream.once('drain', () => socket.resume());
    }
    rec.got += buf.length;
    uiSend({ type: 'file-progress', peerId: rec.peerId, id: msg.id, name: rec.name, sent: rec.got, size: rec.size, mine: false });
    return;
  }
  if (msg.type === 'file-end') {
    rec.stream.end(() => {
      const here = watching === peer.id;
      const ev = {
        type: 'file', peerId: rec.peerId, id: msg.id, name: rec.name, mime: rec.mime,
        size: rec.size || rec.got, ms: rec.ms || 0,
        href: `http://127.0.0.1:49721/files/${encodeURIComponent(msg.id)}`,
        ts: Date.now(), mine: false, seen: here, receipt: undefined,
      };
      if (!messages.some(item => item.id === ev.id)) record(ev);
      uiSend(ev);
      write({ type: 'receipt', id: msg.id, state: here ? 'read' : 'delivered' });
    });
    incoming.delete(msg.id);
  }
}

function flush(peer) {
  const due = [];
  for (let i = outbox.length - 1; i >= 0; i--) {
    if (outbox[i].peerId === peer.id) due.unshift(outbox.splice(i, 1)[0]);
  }
  for (const item of due) {
    try {
      peer.write(item.payload);
      const found = messages.find(msg => msg.id === item.id);
      if (found) found.receipt = 'sent';
      uiSend({ type: 'receipt', peerId: peer.id, id: item.id, state: 'sent' });
    } catch {
      outbox.push(item);
      break;
    }
  }
  save();
}

function dial(peer) {
  if (!peer || peer.authed || peer.dialing || !peer.host || !peer.port) return;
  if (me.id > peer.id) return;
  peer.dialing = true;
  const socket = net.connect({ host: peer.host, port: peer.port }, () => {
    bindSocket(socket, peer.host, true);
  });
  const stop = () => { peer.dialing = false; };
  socket.on('close', stop);
  socket.on('error', () => { stop(); socket.destroy(); });
  socket.setTimeout(4000, () => socket.destroy());
}

const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
udp.on('message', (buf, rinfo) => {
  let msg;
  try { msg = JSON.parse(buf.toString('utf8')); } catch { return; }
  const checked = verifyBeacon(msg);
  if (!checked.ok || checked.id === me.id) return;
  const peer = peers.get(checked.id);
  if (peer && peer.seq && checked.seq < peer.seq) return;
  const host = rinfo.address.replace('::ffff:', '');
  if (peer && peer.seq && checked.seq === peer.seq && peer.host && peer.host !== host && Date.now() - peer.seen < 6000) return;
  const next = rememberVerified(checked, host);
  if (!next) return;
  next.seq = checked.seq;
  pushState();
  save();
  dial(next);
});
udp.bind(DISCOVERY, () => {
  udp.setBroadcast(true);
  setInterval(() => {
    if (!tcpPort) return;
    me.seq += 1;
    seqSaves += 1;
    if (seqSaves >= 10) { seqSaves = 0; save(); }
    const packet = Buffer.from(JSON.stringify({ ...signedBeacon(me, tcpPort), beacon: true }));
    udp.send(packet, DISCOVERY, '255.255.255.255');
    for (const host of broadcastAddresses()) udp.send(packet, DISCOVERY, host);
    const now = Date.now();
    let changed = false;
    for (const peer of peers.values()) {
      const online = !!(peer.authed && peer.socket && !peer.socket.destroyed) || (peer.verified && now - (peer.seen || 0) < 8000);
      if (peer.online !== online) { peer.online = online; changed = true; }
    }
    if (changed) pushState();
  }, 2000);
});

function wsAcceptSync(key) {
  return createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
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
  const client = { send(text) { if (!socket.destroyed) socket.write(encodeFrame(text)); } };
  uiClients.add(client);
  pushState();
  client.send(JSON.stringify({ type: 'history', messages }));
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
      if (buf.length < offset + (masked ? 4 : 0) + len) return;
      let payload;
      if (masked) {
        const mask = buf.subarray(offset, offset + 4);
        offset += 4;
        payload = Buffer.from(buf.subarray(offset, offset + len));
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      } else payload = buf.subarray(offset, offset + len);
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

async function sendTo(peerId, obj) {
  const peer = peers.get(peerId);
  if (!peer || !peer.verified) throw new Error("That phone isn't on this Wi-Fi yet");
  if (!(peer.authed && peer.socket && !peer.socket.destroyed)) {
    dial(peer);
    const deadline = Date.now() + 3500;
    while (!(peer.authed && peer.write) && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 80));
    }
  }
  if (!(peer.authed && peer.write)) throw new Error('Not linked');
  peer.write(obj);
}

async function handleUi(msg) {
  if (msg.type === 'watching') {
    watching = String(msg.peerId || '');
    for (const item of messages) {
      if (item.peerId === watching && !item.mine) item.seen = true;
    }
    const peer = peers.get(watching);
    if (peer && peer.authed && peer.write) {
      for (const item of messages) {
        if (item.peerId === watching && !item.mine && item.id) peer.write({ type: 'receipt', id: item.id, state: 'read' });
      }
    }
    save();
    return;
  }
  if (msg.type === 'markSeen') return handleUi({ type: 'watching', peerId: msg.peerId });
  if (msg.type === 'profile') {
    me.about = String(msg.about || '').trim().slice(0, 80);
    save();
    const note = { type: 'profile', about: me.about, name: me.name, from: me.id };
    for (const peer of peers.values()) if (peer.authed && peer.write) peer.write(note);
    pushState();
    return;
  }
  if (msg.type === 'rename') {
    const name = cleanName(msg.name);
    if (!name) throw new Error('Use 1–24 characters');
    if (name === me.name) return;
    me.name = name;
    me.rev += 1;
    save();
    const note = { type: 'rename', name: me.name, rev: me.rev, from: me.id };
    for (const peer of peers.values()) if (peer.authed && peer.write) peer.write(note);
    pushState();
    return;
  }
  if (msg.type === 'typing' && msg.peerId) {
    const peer = peers.get(String(msg.peerId));
    if (peer && peer.authed && peer.write) peer.write({ type: 'typing', on: !!msg.on });
    return;
  }
  if (msg.type === 'receipt' && msg.peerId && msg.id) {
    await sendTo(msg.peerId, { type: 'receipt', id: msg.id, state: 'read' });
    return;
  }
  if (msg.type === 'react' && msg.peerId && msg.id) {
    await sendTo(msg.peerId, { type: 'react', id: msg.id, emoji: msg.emoji || '', from: me.id });
    const found = messages.find(item => item.id === msg.id);
    if (found) {
      const rest = (found.reactions || []).filter(item => !item.mine);
      found.reactions = msg.emoji ? [...rest, { emoji: msg.emoji, mine: true }] : rest;
      save();
    }
    uiSend({ type: 'react', peerId: msg.peerId, id: msg.id, emoji: msg.emoji || '', mine: true });
    return;
  }
  if (msg.type === 'delete' && msg.peerId && msg.id) {
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i].id === msg.id) messages.splice(i, 1);
    save();
    const peer = peers.get(String(msg.peerId));
    if (peer && peer.authed && peer.write) peer.write({ type: 'delete', id: msg.id });
    uiSend({ type: 'delete', peerId: msg.peerId, id: msg.id });
    return;
  }
  if (msg.type === 'chat' && msg.peerId && msg.text) {
    const peer = peers.get(String(msg.peerId));
    if (!peer || !peer.verified) throw new Error("That phone isn't on this Wi-Fi yet");
    const id = randomBytes(6).toString('hex');
    const ts = Date.now();
    const payload = { type: 'chat', id, text: String(msg.text), from: me.id, name: me.name, ts };
    let sent = false;
    try { await sendTo(peer.id, payload); sent = true; } catch { /* queue */ }
    if (!sent) outbox.push({ peerId: peer.id, id, payload });
    const ev = { type: 'chat', peerId: peer.id, id, text: String(msg.text), ts, mine: true, receipt: sent ? 'sent' : 'queued', seen: true };
    record(ev);
    uiSend(ev);
    return;
  }
  if (msg.type === 'file-cancel' && msg.peerId && msg.id) {
    const peer = peers.get(String(msg.peerId));
    if (peer && peer.authed && peer.write) peer.write({ type: 'file-cancel', id: msg.id });
    uiSend({ type: 'file-cancelled', peerId: msg.peerId, id: msg.id });
    return;
  }
  if ((msg.type === 'file-begin' || msg.type === 'file-part' || msg.type === 'file-end') && msg.peerId && msg.id) {
    const out = { type: msg.type, id: msg.id, from: me.id };
    if (msg.type !== 'file-part') {
      out.name = msg.name;
      out.mime = msg.mime || 'application/octet-stream';
      out.size = msg.size || 0;
      if (msg.ms) out.ms = msg.ms;
    } else out.data = msg.data;
    await sendTo(msg.peerId, out);
    if (msg.type === 'file-end') {
      const ev = {
        type: 'file', peerId: msg.peerId, id: msg.id, name: msg.name, mime: msg.mime,
        size: msg.size || 0, ms: msg.ms || 0, ts: Date.now(), mine: true, receipt: 'sent', seen: true,
      };
      if (msg.thumb && String(msg.thumb).length < 120000) ev.thumb = msg.thumb;
      if (msg.audio && String(msg.audio).length < 2000000) ev.data = msg.audio;
      record(ev);
      uiSend(ev);
    }
  }
}

const files = new Map();
http.createServer((req, res) => {
  const id = decodeURIComponent(String(req.url || '').replace(/^\/files\//, '').split('?')[0]);
  const found = messages.find(item => item.id === id && item.href);
  const filePath = path.join(inboxDir, id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40));
  if (!found || !fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end();
    return;
  }
  files.set(id, true);
  const safe = String(found.name || 'file').replace(/["\r\n]/g, '');
  res.writeHead(200, {
    'Content-Type': found.mime || 'application/octet-stream',
    'Content-Disposition': `inline; filename="${safe}"`,
    'Access-Control-Allow-Origin': '*',
  });
  fs.createReadStream(filePath).pipe(res);
}).listen(49721, '127.0.0.1');

const ui = http.createServer((req, res) => {
  res.writeHead(200, { 'Access-Control-Allow-Origin': '*' });
  res.end('nexusgo');
});
ui.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.destroy(); return; }
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: ' + wsAcceptSync(key) + '\r\n\r\n'
  );
  attachUi(socket);
});
ui.listen(UI_PORT, '127.0.0.1', () => {
  console.log(`[nexus] UI ws://127.0.0.1:${UI_PORT}`);
});
