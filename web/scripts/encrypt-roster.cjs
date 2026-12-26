// Encrypt a roster JSON for publishing: node tools/encrypt-roster.cjs roster.json <password> > data/roster.enc.js
// AES-256-GCM, key from PBKDF2-SHA256. The password is never written to the output.
const fs = require('fs'); const { webcrypto: c } = require('crypto');
(async () => {
  const [, , file, pw] = process.argv;
  if (!file || !pw) { console.error('usage: node tools/encrypt-roster.cjs roster.json <password>'); process.exit(1); }
  const iter = 600000, salt = c.getRandomValues(new Uint8Array(16)), iv = c.getRandomValues(new Uint8Array(12));
  const base = await c.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  const key = await c.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const ct = new Uint8Array(await c.subtle.encrypt({ name: 'AES-GCM', iv }, key, fs.readFileSync(file)));
  const b64 = u => Buffer.from(u).toString('base64');
  process.stdout.write(`/* Encrypted roster (AES-256-GCM, PBKDF2-SHA256 ${iter}). Unlock in the app. */\nwindow.ENC_ROSTER = ${JSON.stringify({ v: 1, iter, salt: b64(salt), iv: b64(iv), ct: b64(ct) })};\n`);
})();
