'use strict';
// Encryption at rest + password hashing, using only Node's built-in crypto.
//  - Each family has its own random data key (DEK) wrapped by the master key.
//    Deleting a family deletes its DEK, so its encrypted content becomes
//    unrecoverable even from old backups ("crypto-shredding").
//  - AES-256-GCM (authenticated encryption) for every sensitive field.
//  - scrypt for passwords and PINs.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');

let MASTER = null;

function loadMasterKey() {
  if (MASTER) return MASTER;
  if (config.masterKey) {
    MASTER = Buffer.from(config.masterKey, 'base64');
  } else {
    const file = path.join(config.dataDir, 'master.key');
    if (fs.existsSync(file)) {
      MASTER = Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'base64');
    } else {
      fs.mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
      MASTER = crypto.randomBytes(32);
      fs.writeFileSync(file, MASTER.toString('base64'), { mode: 0o600 });
    }
  }
  if (MASTER.length !== 32) throw new Error('Master key must be 32 bytes (base64)');
  return MASTER;
}

function seal(key, plaintext, aad = '') {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  if (aad) c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(Buffer.from(String(plaintext), 'utf8')), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), ct.toString('base64')].join(':');
}

function open(key, sealed, aad = '') {
  if (sealed === null || sealed === undefined) return null;
  const [v, iv, tag, ct] = String(sealed).split(':');
  if (v !== 'v1') throw new Error('unknown ciphertext version');
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  if (aad) d.setAAD(Buffer.from(aad));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8');
}

const newWrappedDek = () => seal(loadMasterKey(), crypto.randomBytes(32).toString('base64'), 'dek');
const unwrapDek = (wrapped) => Buffer.from(open(loadMasterKey(), wrapped, 'dek'), 'base64');

const SCRYPT = { N: 16384, r: 8, p: 1 };
function hashSecret(secret) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(secret), salt, 32, SCRYPT);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}
function verifySecret(secret, stored) {
  if (!stored || !String(stored).startsWith('scrypt$')) return false;
  const [, s, h] = stored.split('$');
  const expected = Buffer.from(h, 'base64');
  const got = crypto.scryptSync(String(secret), Buffer.from(s, 'base64'), expected.length, SCRYPT);
  return crypto.timingSafeEqual(expected, got);
}
// Used when a user does not exist, so login timing doesn't reveal valid accounts.
const DUMMY_HASH = hashSecret(crypto.randomBytes(8).toString('hex'));

const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// Keyed audit-chain fingerprint. The key is derived from the master key (which lives in a
// separate 0600 file, never in the DB), so an attacker who can only write DB rows cannot forge
// or recompute a valid chain — unlike a plain SHA-256, which uses only public row data.
let AUDIT_KEY = null;
function auditKey() {
  if (!AUDIT_KEY) AUDIT_KEY = crypto.hkdfSync ? Buffer.from(crypto.hkdfSync('sha256', loadMasterKey(), Buffer.alloc(0), 'aman-audit-hmac-v1', 32)) : crypto.createHmac('sha256', loadMasterKey()).update('aman-audit-hmac-v1').digest();
  return AUDIT_KEY;
}
const auditHmac = (s) => crypto.createHmac('sha256', auditKey()).update(String(s)).digest('hex');

module.exports = { loadMasterKey, seal, open, newWrappedDek, unwrapDek, hashSecret, verifySecret, DUMMY_HASH, randomToken, sha256, auditHmac };
