/**
 * Two phones on one machine: discovery, signed handshake, chat both ways, rename.
 * Run with the desktop presence server already listening.
 */
import dgram from 'node:dgram';
import net from 'node:net';
import { createHash } from 'node:crypto';
import {
  createIdentity, freshNonce, signedBeacon, signedHello, signedProof,
  verifyBeacon, verifyHello, verifyProof,
} from './protocol.mjs';

const DISCOVERY = 47821;
const UI = 49720;
const me = createIdentity('Sakura');
const failures = [];
const fail = (msg) => { failures.push(msg); console.error('FAIL', msg); };

function wsAccept(key) {
  return createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
}

function uiConnect() {
  return new Promise((resolve, reject) => {
    const socket = net.connect(UI, '127.0.0.1');
    const key = Buffer.from(String(Date.now())).toString('base64');
    let buf = Buffer.alloc(0);
    const events = [];
    socket.on('connect', () => {
      socket.write(
        'GET / HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
        `Sec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`
      );
    });
    socket.on('data', data => {
      buf = Buffer.concat([buf, data]);
      if (!socket.upgraded) {
        const end = buf.indexOf('\r\n\r\n');
        if (end < 0) return;
        const head = buf.subarray(0, end).toString();
        if (!head.includes(wsAccept(key))) { reject(new Error('ui handshake')); return; }
        socket.upgraded = true;
        buf = buf.subarray(end + 4);
      }
      while (buf.length >= 2) {
        const opcode = buf[0] & 0xf;
        let len = buf[1] & 0x7f;
        let offset = 2;
        if (len === 126) {
          if (buf.length < 4) return;
          len = buf.readUInt16BE(2);
          offset = 4;
        }
        if (buf.length < offset + len) return;
        const payload = buf.subarray(offset, offset + len).toString();
        buf = buf.subarray(offset + len);
        if (opcode === 1) {
          try { events.push(JSON.parse(payload)); } catch { /* ignore */ }
        }
      }
    });
    socket.on('error', reject);
    resolve({
      events,
      send(obj) {
        const payload = Buffer.from(JSON.stringify(obj));
        const mask = Buffer.from([1, 2, 3, 4]);
        const header = Buffer.alloc(6);
        header[0] = 0x81;
        header[1] = 0x80 | payload.length;
        mask.copy(header, 2);
        const body = Buffer.from(payload);
        for (let i = 0; i < body.length; i++) body[i] ^= mask[i % 4];
        socket.write(Buffer.concat([header, body]));
      },
      close() { socket.end(); },
    });
  });
}

const peer = { id: '', name: '', pub: '', host: '', port: 0, socket: null, authed: false };
let tcpPort = 0;
const nonceBySocket = new WeakMap();

function write(socket, obj) {
  socket.write(JSON.stringify(obj) + '\n');
}

function onLine(socket, line, initiator) {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  if (msg.type === 'hello') {
    const hello = verifyHello(msg);
    if (!hello.ok || hello.id === me.id) return;
    peer.id = hello.id;
    peer.name = hello.name;
    peer.pub = hello.pub;
    const linkNonce = nonceBySocket.get(socket);
    if (!initiator) {
      const helloOut = signedHello(me, tcpPort, linkNonce);
      write(socket, helloOut);
    }
    write(socket, signedProof(me, hello.nonce));
    return;
  }
  if (msg.type === 'proof') {
    const linkNonce = nonceBySocket.get(socket);
    if (!verifyProof(peer.pub, peer.id, linkNonce, msg.sig)) {
      fail('proof did not verify');
      socket.destroy();
      return;
    }
    peer.authed = true;
    peer.socket = socket;
    console.log('linked', peer.name, peer.id);
    write(socket, { type: 'chat', id: `smoke-${me.id}`, text: 'Dinner is ready', from: me.id, name: me.name, ts: Date.now() });
    return;
  }
  if (msg.type === 'chat' && !msg.mine) console.log('got chat', msg.text);
  if (msg.type === 'rename') console.log('got rename', msg.name, msg.rev);
}

function bind(socket, initiator) {
  socket.setEncoding('utf8');
  const linkNonce = freshNonce();
  nonceBySocket.set(socket, linkNonce);
  let buf = '';
  if (initiator) write(socket, signedHello(me, tcpPort, linkNonce));
  socket.on('data', chunk => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx);
      buf = buf.slice(idx + 1);
      if (line.trim()) onLine(socket, line, initiator);
    }
  });
}

const server = net.createServer(socket => bind(socket, false));
server.listen(0, '0.0.0.0', () => { tcpPort = server.address().port; });

const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
udp.on('message', (buf, rinfo) => {
  let msg;
  try { msg = JSON.parse(buf.toString()); } catch { return; }
  const beacon = verifyBeacon(msg);
  if (!beacon.ok || beacon.id === me.id) return;
  peer.host = rinfo.address.replace('::ffff:', '');
  peer.port = beacon.port;
  peer.id = beacon.id;
  if (me.id < beacon.id && !peer.socket) {
    const socket = net.connect(beacon.port, peer.host, () => bind(socket, true));
    socket.on('error', () => socket.destroy());
  }
});
udp.bind(DISCOVERY, async () => {
  udp.setBroadcast(true);
  const ui = await uiConnect();
  const timer = setInterval(() => {
    if (!tcpPort) return;
    me.seq = (me.seq || 1) + 1;
    const packet = Buffer.from(JSON.stringify(signedBeacon(me, tcpPort)));
    udp.send(packet, DISCOVERY, '255.255.255.255');
  }, 500);

  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 200));
    const seen = ui.events.some(ev => ev.type === 'state' && (ev.peers || []).some(p => p.id === me.id && p.name === 'Sakura'));
    const chat = ui.events.some(ev => ev.type === 'chat' && ev.text === 'Dinner is ready' && ev.peerId === me.id);
    if (seen && chat && peer.authed) {
      ui.send({ type: 'chat', peerId: me.id, text: 'On my way' });
      await new Promise(r => setTimeout(r, 600));
      const reply = ui.events.some(ev => ev.type === 'chat' && ev.mine && ev.text === 'On my way');
      if (!reply) fail('outgoing chat was not echoed');
      console.log('sync ok', { seen, chat, reply, authed: peer.authed });
      clearInterval(timer);
      ui.close();
      udp.close();
      server.close();
      peer.socket?.destroy();
      process.exit(failures.length ? 1 : 0);
    }
  }
  fail('timed out waiting for discovery and chat');
  console.log('events', ui.events.map(ev => ev.type + (ev.name ? ':' + ev.name : '') + (ev.text ? ':' + ev.text : '')).slice(-20));
  process.exit(1);
});
