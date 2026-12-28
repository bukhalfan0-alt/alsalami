'use strict';
// © 2025 محمد خلفان السلامي (Mohamed Khalfan Al Salami) — all rights reserved / جميع الحقوق محفوظة. Proprietary; see LICENSE.
// WebAuthn / passkeys — "Login with Face ID / fingerprint", zero dependencies.
//  - The private key never leaves the phone's secure enclave; the server stores only a public key.
//  - A passkey is registered only by an already-logged-in parent (password first), bound to the
//    device. Logging in with it then issues a normal session — it never bypasses account lockout,
//    because a failed signature simply isn't accepted and no password attempt is consumed.
//  - We verify: challenge (server-generated, single-use), origin, rpIdHash, user-presence flag,
//    and the assertion signature over (authenticatorData || sha256(clientDataJSON)).
const crypto = require('node:crypto');

const b64urlToBuf = (s) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const bufToB64url = (b) => Buffer.from(b).toString('base64url');
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest();

// ── minimal CBOR decoder (enough for attestationObject + COSE keys) ──
function cborDecode(buf) {
  let o = 0;
  function read() {
    const ib = buf[o++]; const mt = ib >> 5; const ai = ib & 0x1f;
    let len = ai;
    if (ai === 24) len = buf[o++];
    else if (ai === 25) { len = buf.readUInt16BE(o); o += 2; }
    else if (ai === 26) { len = buf.readUInt32BE(o); o += 4; }
    else if (ai === 27) { len = Number(buf.readBigUInt64BE(o)); o += 8; }
    switch (mt) {
      case 0: return len;                       // unsigned int
      case 1: return -1 - len;                  // negative int
      case 2: { const v = buf.subarray(o, o + len); o += len; return v; }      // byte string
      case 3: { const v = buf.subarray(o, o + len).toString('utf8'); o += len; return v; } // text
      case 4: { const a = []; for (let i = 0; i < len; i++) a.push(read()); return a; }     // array
      case 5: { const m = new Map(); for (let i = 0; i < len; i++) { const k = read(); m.set(k, read()); } return m; } // map
      case 7: if (ai === 20) return false; if (ai === 21) return true; if (ai === 22) return null; return undefined;
      default: throw new Error('cbor: unsupported major ' + mt);
    }
  }
  return read();
}

// authenticatorData: rpIdHash(32) | flags(1) | signCount(4) | [attestedCredentialData] | [extensions]
function parseAuthData(ad) {
  const rpIdHash = ad.subarray(0, 32);
  const flags = ad[32];
  const signCount = ad.readUInt32BE(33);
  const out = { rpIdHash, flags, up: !!(flags & 0x01), uv: !!(flags & 0x04), at: !!(flags & 0x40), signCount };
  let o = 37;
  if (out.at) {
    o += 16; // AAGUID
    const idLen = ad.readUInt16BE(o); o += 2;
    out.credId = ad.subarray(o, o + idLen); o += idLen;
    // the rest (from o) begins the COSE public key (CBOR); decode it
    out.cosePub = cborDecode(ad.subarray(o));
  }
  return out;
}

// COSE EC2 / OKP / RSA public key (Map) → Node KeyObject via JWK.
function coseToKey(cose) {
  const kty = cose.get(1);
  if (kty === 2) { // EC2
    const crvMap = { 1: 'P-256', 2: 'P-384', 3: 'P-521' };
    const crv = crvMap[cose.get(-1)];
    if (!crv) throw new Error('unsupported EC curve');
    const x = bufToB64url(cose.get(-2)); const y = bufToB64url(cose.get(-3));
    return { key: crypto.createPublicKey({ key: { kty: 'EC', crv, x, y }, format: 'jwk' }), alg: cose.get(3) };
  }
  if (kty === 3) { // RSA
    const n = bufToB64url(cose.get(-1)); const e = bufToB64url(cose.get(-2));
    return { key: crypto.createPublicKey({ key: { kty: 'RSA', n, e }, format: 'jwk' }), alg: cose.get(3) };
  }
  if (kty === 1) { // OKP (Ed25519)
    const x = bufToB64url(cose.get(-2));
    return { key: crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x }, format: 'jwk' }), alg: cose.get(3) };
  }
  throw new Error('unsupported key type');
}

function verifyClientData(clientDataJSON, expectedType, expectedChallenge, expectedOrigin) {
  const cd = JSON.parse(Buffer.from(clientDataJSON).toString('utf8'));
  if (cd.type !== expectedType) throw new Error('bad clientData type');
  if (cd.challenge !== expectedChallenge) throw new Error('challenge mismatch');
  if (expectedOrigin && cd.origin !== expectedOrigin) throw new Error('origin mismatch');
  return cd;
}

// Registration: extract and store the credential public key. attestation is "none" (we don't verify
// the authenticator's manufacturer — fine for a family app; we only need a stable public key).
function verifyRegistration({ attestationObject, clientDataJSON, expectedChallenge, expectedOrigin, rpId }) {
  verifyClientData(b64urlToBuf(clientDataJSON), 'webauthn.create', expectedChallenge, expectedOrigin);
  const att = cborDecode(b64urlToBuf(attestationObject));
  const authData = parseAuthData(att.get('authData'));
  if (!authData.at || !authData.credId) throw new Error('no credential in authData');
  if (!authData.up) throw new Error('user presence required');
  if (Buffer.compare(authData.rpIdHash, sha256(Buffer.from(rpId))) !== 0) throw new Error('rpId mismatch');
  const { alg } = coseToKey(authData.cosePub); // throws if unsupported
  return {
    credentialId: bufToB64url(authData.credId),
    publicKeyJwk: JSON.stringify(crypto.createPublicKey({ key: coseKeyJwk(authData.cosePub), format: 'jwk' }).export({ format: 'jwk' })),
    signCount: authData.signCount,
    alg,
  };
}

// helper: COSE map → plain JWK object (so we can store/reload it)
function coseKeyJwk(cose) {
  const kty = cose.get(1);
  if (kty === 2) { const crv = { 1: 'P-256', 2: 'P-384', 3: 'P-521' }[cose.get(-1)]; return { kty: 'EC', crv, x: bufToB64url(cose.get(-2)), y: bufToB64url(cose.get(-3)) }; }
  if (kty === 3) return { kty: 'RSA', n: bufToB64url(cose.get(-1)), e: bufToB64url(cose.get(-2)) };
  if (kty === 1) return { kty: 'OKP', crv: 'Ed25519', x: bufToB64url(cose.get(-2)) };
  throw new Error('unsupported key type');
}

function hashAlgFor(jwk, alg) {
  if (jwk.kty === 'OKP') return null; // Ed25519: no prehash
  if (alg === -257 || jwk.kty === 'RSA') return 'sha256'; // RS256 (we request ES256/RS256)
  return 'sha256'; // ES256 / default
}

// Login: verify the assertion signature over authenticatorData || sha256(clientDataJSON).
function verifyAssertion({ authenticatorData, clientDataJSON, signature, publicKeyJwk, expectedChallenge, expectedOrigin, rpId, prevCount }) {
  verifyClientData(b64urlToBuf(clientDataJSON), 'webauthn.get', expectedChallenge, expectedOrigin);
  const ad = b64urlToBuf(authenticatorData);
  const info = parseAuthData(ad);
  if (!info.up) throw new Error('user presence required');
  if (Buffer.compare(info.rpIdHash, sha256(Buffer.from(rpId))) !== 0) throw new Error('rpId mismatch');
  const jwk = JSON.parse(publicKeyJwk);
  const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const signed = Buffer.concat([ad, sha256(b64urlToBuf(clientDataJSON))]);
  const sig = b64urlToBuf(signature);
  let ok;
  if (jwk.kty === 'OKP') ok = crypto.verify(null, signed, key, sig);
  else ok = crypto.verify('sha256', signed, { key, dsaEncoding: 'der' }, sig);
  if (!ok) throw new Error('bad signature');
  // Clone-detection: a real authenticator's counter never decreases (0/0 means it doesn't use one).
  if (info.signCount !== 0 && prevCount !== 0 && info.signCount <= prevCount) throw new Error('counter replay');
  return { signCount: info.signCount };
}

// Registration options the browser needs. userId/userName identify the parent.
function registrationOptions({ rpId, rpName, userId, userName, challenge, excludeIds = [] }) {
  return {
    challenge,
    rp: { id: rpId, name: rpName },
    user: { id: bufToB64url(Buffer.from('u' + userId)), name: userName, displayName: userName },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], // ES256, RS256
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' }, // resident = usernameless Face ID
    timeout: 60000,
    attestation: 'none',
    excludeCredentials: excludeIds.map((id) => ({ type: 'public-key', id })),
  };
}
function loginOptions({ rpId, challenge }) {
  return { challenge, rpId, userVerification: 'required', timeout: 60000, allowCredentials: [] };
}

module.exports = { verifyRegistration, verifyAssertion, registrationOptions, loginOptions, bufToB64url, b64urlToBuf, _cborDecode: cborDecode, _parseAuthData: parseAuthData };
