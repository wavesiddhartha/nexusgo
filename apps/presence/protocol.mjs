/**
 * NexusGo LAN identity.
 *
 * The same byte strings are signed in Android (NexusCrypto.java).
 * A device id is the first 16 hex chars of SHA-256(SPKI DER).
 * Only the private key can rename that device or complete a TCP handshake.
 */
import {
  createHash, createPrivateKey, createPublicKey, createSign, createVerify, generateKeyPairSync, randomBytes,
} from 'node:crypto';

export const NAMES = [
  'Naruto', 'Sasuke', 'Sakura', 'Kakashi', 'Itachi', 'Hinata', 'Gaara',
  'Goku', 'Vegeta', 'Gohan', 'Piccolo', 'Bulma',
  'Luffy', 'Zoro', 'Nami', 'Sanji', 'Robin', 'Chopper', 'Ace',
  'Ichigo', 'Rukia', 'Orihime', 'Renji',
  'Levi', 'Eren', 'Mikasa', 'Armin', 'Hange', 'Erwin',
  'Deku', 'Bakugo', 'Todoroki', 'Ochaco',
  'Tanjiro', 'Nezuko', 'Zenitsu', 'Inosuke', 'Giyu', 'Rengoku',
  'Gojo', 'Yuji', 'Megumi', 'Nobara', 'Sukuna',
  'Denji', 'Power', 'Aki', 'Makima',
  'Rem', 'Emilia', 'Subaru', 'Senku', 'Kohaku', 'Rimuru', 'Shion',
];

export function cleanName(raw) {
  const s = String(raw ?? '').trim().replace(/[\u0000-\u001F\u007F]/g, '');
  return Array.from(s).slice(0, 24).join('');
}

export function randomName() {
  return NAMES[Math.floor(Math.random() * NAMES.length)];
}

export function deviceId(pubB64) {
  return createHash('sha256').update(Buffer.from(pubB64, 'base64')).digest('hex').slice(0, 16);
}

export function beaconPayload(id, name, rev, port, seq) {
  return `NEXUS2\n${id}\n${name}\n${rev}\n${port}\n${seq}`;
}

export function helloPayload(id, name, rev, port, nonce) {
  return `NEXUS2-HELLO\n${id}\n${name}\n${rev}\n${port}\n${nonce}`;
}

export function proofPayload(id, nonce) {
  return `NEXUS2-PROOF\n${id}\n${nonce}`;
}

function privateKey(privB64) {
  return createPrivateKey({ key: Buffer.from(privB64, 'base64'), format: 'der', type: 'pkcs8' });
}

function publicKey(pubB64) {
  return createPublicKey({ key: Buffer.from(pubB64, 'base64'), format: 'der', type: 'spki' });
}

export function sign(privB64, payload) {
  return createSign('SHA256').update(payload).end().sign(privateKey(privB64)).toString('base64');
}

export function verify(pubB64, payload, sigB64) {
  try {
    return createVerify('SHA256').update(payload).end().verify(publicKey(pubB64), Buffer.from(sigB64, 'base64'));
  } catch {
    return false;
  }
}

export function createIdentity(name) {
  const { publicKey: pubKey, privateKey: privKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pub = pubKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const priv = privKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
  const chosen = cleanName(name) || randomName();
  return { id: deviceId(pub), name: chosen, rev: 1, seq: 1, pub, priv, about: '' };
}

export function freshNonce() {
  return randomBytes(16).toString('hex');
}

export function signedBeacon(me, port) {
  const seq = me.seq;
  const payload = beaconPayload(me.id, me.name, me.rev, port, seq);
  return {
    v: 2, id: me.id, name: me.name, rev: me.rev, port, seq, pub: me.pub,
    sig: sign(me.priv, payload),
  };
}

export function signedHello(me, port, nonce) {
  const payload = helloPayload(me.id, me.name, me.rev, port, nonce);
  return {
    type: 'hello', v: 2, id: me.id, name: me.name, rev: me.rev, port, pub: me.pub, nonce,
    sig: sign(me.priv, payload),
  };
}

export function signedProof(me, nonce) {
  return { type: 'proof', sig: sign(me.priv, proofPayload(me.id, nonce)) };
}

/** Returns { ok, id, name, rev, port, seq } or { ok:false }. */
export function verifyBeacon(msg) {
  if (!msg || msg.v !== 2 || !msg.pub || !msg.sig) return { ok: false };
  const id = String(msg.id || '');
  const name = String(msg.name || '');
  const rev = Number(msg.rev);
  const port = Number(msg.port);
  const seq = Number(msg.seq);
  if (!/^[0-9a-f]{16}$/.test(id)) return { ok: false };
  if (deviceId(msg.pub) !== id) return { ok: false };
  if (!name || name !== cleanName(name) || !Number.isInteger(rev) || rev < 1) return { ok: false };
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { ok: false };
  if (!Number.isInteger(seq) || seq < 1) return { ok: false };
  const payload = beaconPayload(id, name, rev, port, seq);
  if (!verify(msg.pub, payload, msg.sig)) return { ok: false };
  return { ok: true, id, name, rev, port, seq, pub: String(msg.pub) };
}

export function verifyHello(msg) {
  if (!msg || msg.type !== 'hello' || msg.v !== 2 || !msg.pub || !msg.sig || !msg.nonce) return { ok: false };
  const id = String(msg.id || '');
  const name = String(msg.name || '');
  const rev = Number(msg.rev);
  const port = Number(msg.port);
  const nonce = String(msg.nonce || '');
  if (!/^[0-9a-f]{16}$/.test(id) || deviceId(msg.pub) !== id) return { ok: false };
  if (!name || name !== cleanName(name) || !Number.isInteger(rev) || rev < 1) return { ok: false };
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { ok: false };
  if (!/^[0-9a-f]{32}$/.test(nonce)) return { ok: false };
  if (!verify(msg.pub, helloPayload(id, name, rev, port, nonce), msg.sig)) return { ok: false };
  return { ok: true, id, name, rev, port, nonce, pub: String(msg.pub) };
}

export function verifyProof(pub, id, nonce, sig) {
  if (!pub || !sig || !/^[0-9a-f]{32}$/.test(String(nonce || ''))) return false;
  return verify(pub, proofPayload(id, nonce), sig);
}
