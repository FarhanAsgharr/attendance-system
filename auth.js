'use strict';

// Authentication helpers built entirely on Node's built-in crypto — no external
// dependencies. Passwords are hashed with scrypt; sessions are stateless signed
// cookies (HMAC-SHA256).
const crypto = require('crypto');

// --- password hashing --------------------------------------------------------

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(password, salt, 64);
  const known = Buffer.from(hash, 'hex');
  return test.length === known.length && crypto.timingSafeEqual(test, known);
}

// --- session secret ----------------------------------------------------------
// Use the SESSION_SECRET env var. In serverless (Vercel) this MUST be set, so
// that every instance signs sessions with the same key. For local dev without
// the env var, fall back to a per-process random secret (sessions won't survive
// a restart, which is fine locally).
const FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
function getSecret() {
  return process.env.SESSION_SECRET || FALLBACK_SECRET;
}

// --- signed tokens -----------------------------------------------------------

function sign(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verify(token, secret) {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

module.exports = { hashPassword, verifyPassword, getSecret, sign, verify };
