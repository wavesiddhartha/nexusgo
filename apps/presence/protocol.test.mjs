import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  beaconPayload, cleanName, createIdentity, deviceId, helloPayload, proofPayload,
  sign, verify, verifyBeacon, verifyHello, verifyProof,
} from './protocol.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const cryptoJava = path.resolve(here, '../web/android/app/src/main/java/me/nexusgo/app/NexusCrypto.java');

test('device id is stable for a stored key', () => {
  const me = createIdentity('Hinata');
  assert.equal(me.id, deviceId(me.pub));
  assert.equal(me.name, 'Hinata');
  const again = deviceId(me.pub);
  assert.equal(again, me.id);
});

test('a different key cannot wear this name on this id', () => {
  const me = createIdentity('Gojo');
  const other = createIdentity('Gojo');
  const payload = beaconPayload(me.id, me.name, me.rev, 47821, 3);
  const forged = sign(other.priv, payload);
  assert.equal(verify(me.pub, payload, forged), false);
  const beacon = {
    v: 2, id: me.id, name: 'Gojo', rev: 1, port: 4000, seq: 2, pub: other.pub,
    sig: sign(other.priv, beaconPayload(me.id, 'Gojo', 1, 4000, 2)),
  };
  assert.equal(verifyBeacon(beacon).ok, false);
});

test('tampered name fails verification', () => {
  const me = createIdentity('Levi');
  const beacon = {
    v: 2, id: me.id, name: 'Eren', rev: me.rev, port: 9, seq: 4, pub: me.pub,
    sig: sign(me.priv, beaconPayload(me.id, me.name, me.rev, 9, 4)),
  };
  assert.equal(verifyBeacon(beacon).ok, false);
});

test('honest beacon, hello, and proof verify', () => {
  const me = createIdentity('  Tanjiro  ');
  assert.equal(me.name, 'Tanjiro');
  const beacon = {
    v: 2, id: me.id, name: me.name, rev: 2, port: 5234, seq: 8, pub: me.pub,
    sig: sign(me.priv, beaconPayload(me.id, me.name, 2, 5234, 8)),
  };
  const checked = verifyBeacon(beacon);
  assert.equal(checked.ok, true);
  assert.equal(checked.name, 'Tanjiro');
  const nonce = 'ab'.repeat(16);
  const hello = {
    type: 'hello', v: 2, id: me.id, name: me.name, rev: 2, port: 5234, nonce, pub: me.pub,
    sig: sign(me.priv, helloPayload(me.id, me.name, 2, 5234, nonce)),
  };
  assert.equal(verifyHello(hello).ok, true);
  const proof = sign(me.priv, proofPayload(me.id, nonce));
  assert.equal(verifyProof(me.pub, me.id, nonce, proof), true);
  assert.equal(verifyProof(me.pub, me.id, 'cd'.repeat(16), proof), false);
});

test('names are trimmed and capped at 24 characters', () => {
  assert.equal(cleanName('  Nezuko\n'), 'Nezuko');
  assert.equal(Array.from(cleanName('あ'.repeat(40))).length, 24);
});

test('Java SHA256withECDSA accepts a Node signature and the reverse', () => {
  const outDir = '/tmp/nexus-crypto-classes';
  fs.mkdirSync(outDir, { recursive: true });
  const compiled = spawnSync('javac', ['-d', outDir, cryptoJava], { encoding: 'utf8' });
  assert.equal(compiled.status, 0, compiled.stderr);

  const me = createIdentity('Mikasa');
  const payload = beaconPayload(me.id, me.name, 3, 4242, 11);
  const sig = sign(me.priv, payload);
  const file = '/tmp/nexus-crypto-case.txt';
  fs.writeFileSync(file, [me.pub, me.priv, Buffer.from(payload).toString('base64'), sig, me.id].join('\n') + '\n');
  const checked = spawnSync('java', ['-cp', outDir, 'me.nexusgo.app.NexusCrypto', 'check', file], { encoding: 'utf8' });
  assert.equal(checked.status, 0, checked.stderr + checked.stdout);
  assert.match(checked.stdout, /ok/);

  const replyPayload = proofPayload(me.id, '11'.repeat(16));
  fs.writeFileSync(file, [me.priv, Buffer.from(replyPayload).toString('base64')].join('\n') + '\n');
  const signed = spawnSync('java', ['-cp', outDir, 'me.nexusgo.app.NexusCrypto', 'sign', file], { encoding: 'utf8' });
  assert.equal(signed.status, 0, signed.stderr);
  const javaSig = signed.stdout.trim();
  assert.equal(verify(me.pub, replyPayload, javaSig), true);
});
