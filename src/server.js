'use strict';

const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const crypto = require('node:crypto');
const path = require('node:path');
const { URL } = require('node:url');
const { loadConfig } = require('./config');
const {
  MAX_UPGRADE_TIER,
  UPGRADE_STATS,
  levelForXp,
  SHOP_LEVEL,
  UPGRADE_TIER_LEVELS,
  rankUpBonus,
  getUpgradeCost,
  getItem,
  getCatalogResponse,
  normalizeMatchMode
} = require('./catalog');
const { hashPassword, verifyPassword, signJwt, verifyJwt, newId } = require('./crypto');
const { AtomicJsonWalDb } = require('./db');
const { createWsRelay } = require('./ws_relay');
const { AnalyticsStore } = require('./analytics');
const { renderAdminDashboardHtml } = require('./admin_ui');

class HttpError extends Error {
  constructor(statusCode, message, code = 'BAD_REQUEST') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept, X-Admin-Key');
  res.setHeader('Access-Control-Max-Age', '86400');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function parseCookies(req) {
  const out = {};
  const raw = String((req && req.headers && req.headers.cookie) || '');
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function timingSafeStringEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getClientIp(req) {
  const fwd = String((req && req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim();
  return fwd || (req && req.socket && req.socket.remoteAddress) || 'unknown';
}

function sendJson(res, statusCode, payload) {
  setCorsHeaders(res);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

const STATIC_MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.data': 'application/octet-stream',
  '.json': 'application/json',
  '.css': 'text/css',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8'
};

function resolveStaticContentHeaders(filePath) {
  const lower = filePath.toLowerCase();
  let contentEncoding = null;
  let basePath = lower;

  if (lower.endsWith('.gz')) {
    contentEncoding = 'gzip';
    basePath = lower.slice(0, -3);
  } else if (lower.endsWith('.br')) {
    contentEncoding = 'br';
    basePath = lower.slice(0, -3);
  }

  let contentType = 'application/octet-stream';
  if (basePath.endsWith('.symbols.json')) {
    contentType = 'application/json';
  } else {
    const ext = path.extname(basePath);
    if (STATIC_MIME_TYPES[ext]) {
      contentType = STATIC_MIME_TYPES[ext];
    }
  }

  const cacheControl = basePath.endsWith('.html') ? 'no-store' : 'public, max-age=300';
  return { contentType, contentEncoding, cacheControl };
}

function sendWebGlUnavailablePage(res, method) {
  setCorsHeaders(res);
  res.statusCode = 503;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  const html = [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    '  <title>WebGL Build Not Ready</title>',
    '  <style>',
    '    body { font-family: system-ui, sans-serif; background: #0d1117; color: #e6edf3; display: grid; place-items: center; min-height: 100vh; margin: 0; }',
    '    .card { max-width: 560px; padding: 28px; border: 1px solid #30363d; border-radius: 10px; background: #161b22; }',
    '    code { background: #0d1117; padding: 2px 6px; border-radius: 4px; color: #79c0ff; }',
    '  </style>',
    '</head>',
    '<body>',
    '  <div class="card">',
    '    <h1>WebGL Client Not Yet Compiled</h1>',
    '    <p>The WebGL build is being compiled or has not been exported yet to <code>Builds/WebGL/</code> (missing <code>Builds/WebGL/index.html</code>).</p>',
    '    <p>In Unity Editor, run <strong>FPS Game &rarr; Build WebGL Player</strong> to generate <code>Builds/WebGL/</code>, then refresh this page.</p>',
    '  </div>',
    '</body>',
    '</html>'
  ].join('\n');
  if (method === 'HEAD') {
    res.setHeader('Content-Length', Buffer.byteLength(html, 'utf8'));
    res.end();
    return;
  }
  res.end(html);
}

async function serveWebGlStatic(req, res, rawPathname, webRoot) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(rawPathname || '/');
  } catch {
    throw new HttpError(400, 'Malformed URL path', 'INVALID_PATH');
  }
  if (decodedPath.includes('\0')) {
    throw new HttpError(400, 'Invalid null byte in URL path', 'INVALID_PATH');
  }

  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const resolved = path.resolve(webRoot, relativePath);
  if (resolved !== webRoot && !resolved.startsWith(webRoot + path.sep)) {
    throw new HttpError(403, 'Directory traversal is forbidden', 'FORBIDDEN');
  }

  let targetPath = resolved === webRoot ? path.join(webRoot, 'index.html') : resolved;
  let stat;
  try {
    stat = await fs.promises.stat(targetPath);
    if (stat.isDirectory()) {
      targetPath = path.join(targetPath, 'index.html');
      if (!targetPath.startsWith(webRoot + path.sep)) {
        throw new HttpError(403, 'Directory traversal is forbidden', 'FORBIDDEN');
      }
      stat = await fs.promises.stat(targetPath);
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) {
      if (targetPath === path.join(webRoot, 'index.html')) {
        return sendWebGlUnavailablePage(res, req.method || 'GET');
      }
      throw new HttpError(404, `Static asset not found: ${decodedPath}`, 'NOT_FOUND');
    }
    throw err;
  }

  if (!stat.isFile()) {
    throw new HttpError(404, `Static asset not found: ${decodedPath}`, 'NOT_FOUND');
  }

  const realWebRoot = await fs.promises.realpath(webRoot);
  const realTarget = await fs.promises.realpath(targetPath);
  if (realTarget !== realWebRoot && !realTarget.startsWith(realWebRoot + path.sep)) {
    throw new HttpError(403, 'Directory traversal is forbidden', 'FORBIDDEN');
  }

  const { contentType, contentEncoding, cacheControl } = resolveStaticContentHeaders(targetPath);
  setCorsHeaders(res);
  res.statusCode = 200;
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Content-Length', stat.size);
  if (contentEncoding) {
    res.setHeader('Content-Encoding', contentEncoding);
  }

  if ((req.method || 'GET') === 'HEAD') {
    res.end();
    return;
  }

  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(realTarget);
    stream.on('error', (streamErr) => {
      if (!res.headersSent) {
        reject(streamErr);
      } else {
        res.destroy(streamErr);
        resolve();
      }
    });
    res.on('close', resolve);
    res.on('finish', resolve);
    stream.pipe(res);
  });
}

function readJsonBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;

    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new HttpError(413, 'Request payload too large', 'PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new HttpError(400, 'JSON body must be an object', 'INVALID_JSON'));
          return;
        }
        resolve(parsed);
      } catch {
        reject(new HttpError(400, 'Malformed JSON body', 'INVALID_JSON'));
      }
    });

    req.on('error', (err) => {
      reject(new HttpError(400, `Request stream error: ${err.message}`, 'STREAM_ERROR'));
    });
  });
}

function extractBearerToken(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function sanitizeCallsign(input, fallback = 'Operator') {
  const cleaned = String(input || '').replace(/[\r\n\t]+/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, 24);
}

function validateUsername(raw) {
  const normalized = String(raw || '').trim().toLowerCase();
  if (!/^[a-z0-9_.-]{3,32}$/.test(normalized)) {
    throw new HttpError(400, 'Username must be 3-32 characters (letters, digits, _, ., -)', 'INVALID_USERNAME');
  }
  return normalized;
}

function validatePassword(raw) {
  if (typeof raw !== 'string' || raw.length < 6 || raw.length > 128) {
    throw new HttpError(400, 'Password must be between 6 and 128 characters', 'INVALID_PASSWORD');
  }
  return raw;
}

function validateBoundedInt(value, fieldName, min, max, fallback = 0) {
  if (value === undefined || value === null) return fallback;
  const num = Number(value);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < min || num > max) {
    throw new HttpError(400, `Field '${fieldName}' must be an integer between ${min} and ${max}`, 'INVALID_BOUNDS');
  }
  return num;
}

function statTierField(stat) {
  switch (stat) {
    case 'damage': return 'damageTier';
    case 'mag': return 'magTier';
    case 'reload': return 'reloadTier';
    case 'recoil': return 'recoilTier';
    case 'ads': return 'adsTier';
    default: return null;
  }
}

function findOrCreateWeaponState(user, weaponId) {
  let state = user.weaponUpgrades.find((u) => u.weaponId === weaponId);
  if (!state) {
    state = {
      weaponId,
      damageTier: 0,
      magTier: 0,
      reloadTier: 0,
      recoilTier: 0,
      adsTier: 0,
      equippedCamoId: 'default',
      equippedSightId: 'none',
      equippedReticleId: 'circle_dot',
      equippedReticleColor: 'red',
      ironSightMode: 'upright',
      equippedMuzzleId: 'none',
      equippedForegripId: 'none',
      equippedTacticalId: 'none',
      equippedMagazineId: 'none',
      equippedStockId: 'none',
      equippedCamoUpper: '',
      equippedCamoRearHg: '',
      equippedCamoFrontHg: '',
      equippedCamoStock: '',
      equippedCamoMag: '',
      equippedCamoGrip: ''
    };
    user.weaponUpgrades.push(state);
  }
  return state;
}

function computeMatchRewards({ mode, teamWon, brPlacement, kills, headshots, assists, ctfCaptures, highestWave, durationSec, lootCashCollected = 0, bonusCashEarned = 0, kioskCashSpent = 0 }) {
  const timeBonusXp = Math.min(120, Math.floor(durationSec / 5));
  let xpEarned = 40 + timeBonusXp + kills * 25 + headshots * 10 + assists * 10 + ctfCaptures * 45 + highestWave * 15;
  const maxFieldCash = Math.max(250, kills * 180 + Math.floor(durationSec * 2) + 800);
  const safeFieldCash = Math.min(maxFieldCash, Math.max(0, lootCashCollected) + Math.max(0, bonusCashEarned));
  const safeKioskSpent = Math.max(0, Math.min(20000, kioskCashSpent));

  let creditsEarned = kills * 8 + headshots * 4 + assists * 3 + ctfCaptures * 25 + highestWave * 5
    + Math.floor(Math.max(0, safeFieldCash - safeKioskSpent) / 10);

  if (teamWon) {
    xpEarned += 120;
    creditsEarned += 40;
  }

  if (mode === 'BattleRoyale' && brPlacement > 0) {
    if (brPlacement === 1) {
      xpEarned += 250;
      creditsEarned += 100;
    } else if (brPlacement <= 10) {
      xpEarned += 100;
      creditsEarned += 30;
    }
  }

  return { xpEarned, creditsEarned };
}

function httpsJsonRequest(urlString, { method = 'GET', headers = {}, body = null, timeoutMs = 8000 } = {}) {
  return new Promise((resolve, reject) => {
    const req = https.request(urlString, { method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let parsed = null;
        try {
          parsed = raw ? JSON.parse(raw) : {};
        } catch {
          parsed = { raw };
        }
        resolve({ statusCode: res.statusCode || 500, data: parsed });
      });
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('Google OAuth request timed out'));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function defaultVerifyGoogleAuth(payload, config) {
  let idToken = typeof payload.idToken === 'string' ? payload.idToken.trim() : '';
  const code = typeof payload.code === 'string' ? payload.code.trim() : '';
  const redirectUri = typeof payload.redirectUri === 'string' ? payload.redirectUri.trim() : '';
  const codeVerifier = typeof payload.codeVerifier === 'string' ? payload.codeVerifier.trim() : '';
  const clientId = String(payload.clientId || config.googleClientId || '').trim();

  if (!idToken && code) {
    if (!clientId || !redirectUri || !codeVerifier) {
      throw new HttpError(400, 'Google authorization code exchange requires clientId, redirectUri, and codeVerifier', 'GOOGLE_OAUTH_PARAMS_MISSING');
    }
    const form = new URLSearchParams({
      code,
      client_id: clientId,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
      grant_type: 'authorization_code'
    });
    if (config.googleClientSecret) {
      form.set('client_secret', config.googleClientSecret);
    }
    const tokenRes = await httpsJsonRequest('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString()
    });
    if (tokenRes.statusCode >= 400 || !tokenRes.data || !tokenRes.data.id_token) {
      const msg = (tokenRes.data && (tokenRes.data.error_description || tokenRes.data.error)) || 'Failed to exchange Google auth code';
      throw new HttpError(401, msg, 'GOOGLE_CODE_EXCHANGE_FAILED');
    }
    idToken = String(tokenRes.data.id_token).trim();
  }

  if (!idToken) {
    throw new HttpError(400, 'Google ID token or OAuth code is required', 'MISSING_GOOGLE_CREDENTIAL');
  }

  const infoUrl = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
  const infoRes = await httpsJsonRequest(infoUrl, { method: 'GET' });
  const claims = infoRes.data || {};
  if (infoRes.statusCode >= 400 || !claims.sub || !claims.email) {
    throw new HttpError(401, claims.error_description || 'Invalid or expired Google ID token', 'INVALID_GOOGLE_TOKEN');
  }
  const iss = String(claims.iss || '');
  if (iss && iss !== 'https://accounts.google.com' && iss !== 'accounts.google.com') {
    throw new HttpError(401, 'Unexpected Google token issuer', 'INVALID_GOOGLE_ISSUER');
  }
  const expectedAud = config.googleClientId || clientId;
  if (expectedAud && claims.aud && claims.aud !== expectedAud) {
    throw new HttpError(401, 'Google token audience mismatch', 'GOOGLE_AUDIENCE_MISMATCH');
  }
  if (claims.email_verified !== true && claims.email_verified !== 'true') {
    throw new HttpError(401, 'Google account email must be verified', 'GOOGLE_EMAIL_UNVERIFIED');
  }
  return {
    sub: String(claims.sub).trim(),
    email: String(claims.email).trim().toLowerCase(),
    name: String(claims.given_name || claims.name || claims.email.split('@')[0] || 'Operator').trim()
  };
}

function createAppServer(configOverrides = {}) {
  const config = loadConfig(configOverrides);
  const webRoot = path.resolve(
    configOverrides.webRoot || process.env.WEB_ROOT || path.resolve(__dirname, '../../Builds/WebGL')
  );
  const db = new AtomicJsonWalDb(config);
  const analytics = new AnalyticsStore(config, { geoResolver: configOverrides.geoResolver });
  const wsRelay = createWsRelay({
    onEvent: (evt) => analytics.recordRelayEvent(evt)
  });
  const startedAt = Date.now();
  const adminLoginFailures = new Map(); // ip -> { count, resetAt }
  const ADMIN_COOKIE_NAME = 'apex_admin_session';
  const verifyGoogleAuth = typeof configOverrides.googleVerifier === 'function'
    ? configOverrides.googleVerifier
    : defaultVerifyGoogleAuth;

  function issueAdminToken() {
    return signJwt({ role: 'admin', sub: 'admin' }, config.jwtSecret, config.adminSessionTtlSeconds);
  }

  function isAdminAuthorized(req) {
    const headerKey = String((req && req.headers && req.headers['x-admin-key']) || '').trim();
    if (headerKey && timingSafeStringEqual(headerKey, config.adminKey)) {
      return true;
    }
    const bearer = extractBearerToken(req);
    if (bearer) {
      if (timingSafeStringEqual(bearer, config.adminKey)) return true;
      const claims = verifyJwt(bearer, config.jwtSecret);
      if (claims && claims.role === 'admin') return true;
    }
    const cookies = parseCookies(req);
    const cookieToken = cookies[ADMIN_COOKIE_NAME];
    if (cookieToken) {
      const claims = verifyJwt(cookieToken, config.jwtSecret);
      if (claims && claims.role === 'admin') return true;
    }
    return false;
  }

  function requireAdmin(req) {
    if (!isAdminAuthorized(req)) {
      throw new HttpError(401, 'Admin authentication required', 'ADMIN_UNAUTHORIZED');
    }
  }

  function isHttpsRequest(req) {
    const proto = String((req && req.headers && req.headers['x-forwarded-proto']) || '').toLowerCase();
    return proto === 'https' || Boolean(req && req.socket && req.socket.encrypted);
  }

  function issueToken(user) {
    return signJwt(
      {
        sub: user.userId,
        callsign: user.callsign,
        isGuest: Boolean(user.isGuest)
      },
      config.jwtSecret,
      config.tokenTtlSeconds
    );
  }

  function requireAuthUser(req) {
    const token = extractBearerToken(req);
    if (!token) {
      throw new HttpError(401, 'Missing Bearer authorization token', 'UNAUTHORIZED');
    }
    const claims = verifyJwt(token, config.jwtSecret);
    if (!claims || !claims.sub) {
      throw new HttpError(401, 'Invalid or expired authorization token', 'UNAUTHORIZED');
    }
    const user = db.getUserById(claims.sub);
    if (!user) {
      throw new HttpError(401, 'Account not found for token', 'UNAUTHORIZED');
    }
    analytics.recordApiActivity(user, req);
    return user;
  }

  function optionalAuthUser(req, bodyToken) {
    const token = extractBearerToken(req) || (typeof bodyToken === 'string' ? bodyToken.trim() : '');
    if (!token) return null;
    const claims = verifyJwt(token, config.jwtSecret);
    if (!claims || !claims.sub) return null;
    return db.getUserById(claims.sub);
  }

  async function handleRequest(req, res) {
    if (req.method === 'OPTIONS') {
      setCorsHeaders(res);
      res.statusCode = 204;
      res.end();
      return;
    }

    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const pathname = reqUrl.pathname;
    const method = req.method || 'GET';
    if (pathname.startsWith('/api/')) {
      analytics.recordApiRequest();
    }

    // ---- Admin Dashboard UI & Protected Admin API ----
    if ((method === 'GET' || method === 'HEAD') && (pathname === '/admin' || pathname === '/admin/')) {
      const html = renderAdminDashboardHtml();
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Content-Length', Buffer.byteLength(html, 'utf8'));
      if (method === 'HEAD') {
        res.end();
        return;
      }
      res.end(html);
      return;
    }

    if (method === 'GET' && pathname === '/api/admin/session') {
      return sendJson(res, 200, {
        ok: true,
        authenticated: isAdminAuthorized(req)
      });
    }

    if (method === 'POST' && pathname === '/api/admin/login') {
      const ip = getClientIp(req);
      const now = Date.now();
      const rec = adminLoginFailures.get(ip);
      if (rec && rec.resetAt > now && rec.count >= 10) {
        const retrySec = Math.ceil((rec.resetAt - now) / 1000);
        throw new HttpError(429, `Too many failed attempts. Retry in ${retrySec}s.`, 'RATE_LIMITED');
      }

      const body = await readJsonBody(req, 8 * 1024);
      const submittedKey = String(body.key || body.password || '').trim();
      if (!submittedKey || !timingSafeStringEqual(submittedKey, config.adminKey)) {
        const nextCount = (rec && rec.resetAt > now ? rec.count : 0) + 1;
        adminLoginFailures.set(ip, { count: nextCount, resetAt: now + 15 * 60 * 1000 });
        throw new HttpError(401, 'Invalid admin access key', 'INVALID_ADMIN_KEY');
      }

      adminLoginFailures.delete(ip);
      const adminToken = issueAdminToken();
      const secureFlag = isHttpsRequest(req) ? '; Secure' : '';
      res.setHeader(
        'Set-Cookie',
        `${ADMIN_COOKIE_NAME}=${encodeURIComponent(adminToken)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${config.adminSessionTtlSeconds}${secureFlag}`
      );
      return sendJson(res, 200, { ok: true, authenticated: true, token: adminToken });
    }

    if (method === 'POST' && pathname === '/api/admin/logout') {
      const secureFlag = isHttpsRequest(req) ? '; Secure' : '';
      res.setHeader(
        'Set-Cookie',
        `${ADMIN_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secureFlag}`
      );
      return sendJson(res, 200, { ok: true, authenticated: false });
    }

    if (method === 'GET' && pathname === '/api/admin/overview') {
      requireAdmin(req);
      const snapshot = analytics.buildDashboardSnapshot({ db, wsRelay, startedAt, config });
      return sendJson(res, 200, { ok: true, ...snapshot });
    }

    if (method === 'GET' && pathname === '/api/admin/users') {
      requireAdmin(req);
      const search = reqUrl.searchParams.get('search') || '';
      const filter = reqUrl.searchParams.get('filter') || 'all';
      const sort = reqUrl.searchParams.get('sort') || 'lastActive';
      const limit = Number(reqUrl.searchParams.get('limit') || 100);
      const data = analytics.buildUsersList(db, { search, filter, sort, limit });
      return sendJson(res, 200, { ok: true, ...data });
    }

    if (method === 'POST' && pathname === '/api/admin/users/purge-zero-match-guests') {
      requireAdmin(req);
      const body = await readJsonBody(req, 8 * 1024);
      const dryRun = Boolean(body && body.dryRun);
      const isEmptyTestGuest = (u) => {
        const st = u.stats || {};
        return Boolean(u.isGuest)
          && !u.username
          && !u.googleSub
          && !u.email
          && Number(st.matchesPlayed || 0) === 0
          && Number(st.kills || 0) === 0
          && Number(u.xp || 0) === 0;
      };

      if (dryRun) {
        const matchCount = db.listUsers().filter(isEmptyTestGuest).length;
        return sendJson(res, 200, {
          ok: true,
          dryRun: true,
          wouldPurgeCount: matchCount,
          totalAccounts: db.listUsers().length
        });
      }

      const removedIds = await db.runTransaction(() => db.deleteUsers(isEmptyTestGuest));
      if (removedIds.length > 0) {
        analytics.recordAdminPurge(removedIds.length);
      }
      return sendJson(res, 200, {
        ok: true,
        dryRun: false,
        purgedCount: removedIds.length,
        remainingAccounts: db.listUsers().length
      });
    }

    if (method === 'GET' && pathname === '/api/admin/export') {
      requireAdmin(req);
      const snapshot = analytics.buildDashboardSnapshot({ db, wsRelay, startedAt, config });
      const users = analytics.buildUsersList(db, { limit: 500 });
      setCorsHeaders(res);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="apex-ops-${new Date().toISOString().slice(0, 10)}.json"`);
      res.end(JSON.stringify({ exportedAt: new Date().toISOString(), overview: snapshot, users: users.users }, null, 2));
      return;
    }

    // ---- Lightweight Public Game & WebGL Telemetry Endpoints ----
    if (method === 'POST' && pathname === '/api/telemetry/visit') {
      const body = await readJsonBody(req, 16 * 1024);
      const r = analytics.recordPageVisit(body, req);
      return sendJson(res, 200, { ok: true, filtered: Boolean(r && r.filtered) });
    }

    if (method === 'POST' && pathname === '/api/telemetry/heartbeat') {
      const body = await readJsonBody(req, 16 * 1024);
      const authUser = optionalAuthUser(req, body.token);
      const r = analytics.recordHeartbeat(body, authUser, req);
      return sendJson(res, 200, { ok: true, filtered: Boolean(r && r.filtered) });
    }

    if (method === 'POST' && pathname === '/api/telemetry/event') {
      const body = await readJsonBody(req, 16 * 1024);
      const authUser = optionalAuthUser(req, body.token);
      const r = analytics.recordClientEvent(body, authUser, req);
      return sendJson(res, 200, { ok: true, filtered: Boolean(r && r.filtered) });
    }

    if (method === 'GET' && (pathname === '/health' || pathname === '/api/health')) {
      return sendJson(res, 200, {
        ok: true,
        status: 'healthy',
        uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
        storage: 'atomic-json-wal',
        version: '1.0.0'
      });
    }

    if (method === 'GET' && pathname === '/api/shop/catalog') {
      return sendJson(res, 200, getCatalogResponse());
    }

    if (method === 'GET' && pathname === '/api/lan/rooms') {
      return sendJson(res, 200, {
        ok: true,
        rooms: wsRelay.listRooms()
      });
    }

    if (method === 'GET' && pathname === '/api/leaderboard') {
      const sortParam = String(reqUrl.searchParams.get('sort') || 'kills').toLowerCase();
      const sort = ['kills', 'wins', 'kd'].includes(sortParam) ? sortParam : 'kills';
      const limitRaw = Number(reqUrl.searchParams.get('limit') || config.maxLeaderboardEntries);
      const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(config.maxLeaderboardEntries, Math.floor(limitRaw))) : config.maxLeaderboardEntries;

      const entries = db.listUsers()
        .map((u) => {
          const kills = u.stats.kills || 0;
          const deaths = u.stats.deaths || 0;
          const kdRatio = deaths > 0 ? Number((kills / deaths).toFixed(2)) : kills;
          return {
            rank: 0,
            userId: u.userId,
            callsign: u.callsign,
            avatarId: u.avatarId || 0,
            level: levelForXp(u.xp),
            kills,
            deaths,
            wins: u.stats.wins || 0,
            kdRatio,
            matchesPlayed: u.stats.matchesPlayed || 0,
            bestKillstreak: u.stats.bestKillstreak || 0
          };
        })
        .sort((a, b) => {
          if (sort === 'wins') {
            return b.wins - a.wins || b.kills - a.kills || b.kdRatio - a.kdRatio;
          }
          if (sort === 'kd') {
            return b.kdRatio - a.kdRatio || b.kills - a.kills || b.wins - a.wins;
          }
          return b.kills - a.kills || b.wins - a.wins || b.kdRatio - a.kdRatio;
        })
        .slice(0, limit)
        .map((entry, idx) => ({ ...entry, rank: idx + 1 }));

      return sendJson(res, 200, { ok: true, sort, entries });
    }

    if (method === 'GET' && pathname === '/api/auth/google/config') {
      return sendJson(res, 200, {
        ok: true,
        configured: Boolean(config.googleClientId),
        clientId: config.googleClientId || ''
      });
    }

    if (method === 'POST' && pathname === '/api/auth/google') {
      const body = await readJsonBody(req, config.maxBodyBytes);
      const googleUser = await verifyGoogleAuth(body, config);
      if (!googleUser || !googleUser.sub) {
        throw new HttpError(401, 'Unable to verify Google identity', 'INVALID_GOOGLE_IDENTITY');
      }

      const result = await db.runTransaction(() => {
        let user = db.getUserByGoogleSub(googleUser.sub);
        if (user) {
          if (googleUser.email) user.email = googleUser.email;
          user.authProvider = 'google';
          user.isGuest = false;
          user.lastLoginAt = new Date().toISOString();
          db.ensureDailyChallengesFresh(user);
          db.commitUser(user);
          return { status: 200, user };
        }

        const guestUser = optionalAuthUser(req, body.guestToken);
        if (guestUser && guestUser.isGuest && !guestUser.googleSub && !guestUser.username &&
            Number(guestUser.credits || 0) <= 600 && (guestUser.unlockedWeapons || []).length <= 3) {
          guestUser.googleSub = googleUser.sub;
          guestUser.email = googleUser.email || '';
          guestUser.username = googleUser.email || `g_${googleUser.sub.slice(-10)}`;
          guestUser.authProvider = 'google';
          guestUser.isGuest = false;
          guestUser.callsign = sanitizeCallsign(body.callsign || googleUser.name, guestUser.callsign);
          guestUser.lastLoginAt = new Date().toISOString();
          db.commitUser(guestUser);
          return { status: 200, user: guestUser };
        }

        const userId = newId('usr');
        const callsign = sanitizeCallsign(body.callsign || googleUser.name, 'Operator');
        user = db.createDefaultUserRecord({
          userId,
          username: googleUser.email || `g_${googleUser.sub.slice(-10)}`,
          passwordHash: '',
          googleSub: googleUser.sub,
          email: googleUser.email || '',
          authProvider: 'google',
          callsign,
          avatarId: validateBoundedInt(body.avatarId, 'avatarId', 0, 32, 0),
          isGuest: false
        });
        db.commitUser(user);
        return { status: 201, user };
      });

      const token = issueToken(result.user);
      analytics.recordAuthEvent(result.status === 201 ? 'google_register' : 'login', result.user, req);
      return sendJson(res, result.status, {
        ok: true,
        token,
        profile: db.toPublicProfile(result.user)
      });
    }

    if (method === 'POST' && pathname === '/api/auth/register') {
      const body = await readJsonBody(req, config.maxBodyBytes);
      const username = validateUsername(body.username);
      const password = validatePassword(body.password);
      const avatarId = validateBoundedInt(body.avatarId, 'avatarId', 0, 32, 0);

      const result = await db.runTransaction(() => {
        const existing = db.getUserByUsername(username);
        if (existing) {
          throw new HttpError(409, 'Username is already registered', 'USERNAME_EXISTS');
        }

        const guestUser = optionalAuthUser(req, body.guestToken);
        const passwordHash = hashPassword(password);

        if (guestUser && guestUser.isGuest && !guestUser.username) {
          guestUser.username = username;
          guestUser.passwordHash = passwordHash;
          guestUser.isGuest = false;
          if (body.callsign) {
            guestUser.callsign = sanitizeCallsign(body.callsign, guestUser.callsign);
          }
          if (body.avatarId !== undefined) {
            guestUser.avatarId = avatarId;
          }
          guestUser.lastLoginAt = new Date().toISOString();
          db.commitUser(guestUser);
          return { status: 200, user: guestUser };
        }

        const userId = newId('usr');
        const callsign = sanitizeCallsign(body.callsign || body.username, 'Operator');
        const user = db.createDefaultUserRecord({
          userId,
          username,
          passwordHash,
          callsign,
          avatarId,
          isGuest: false
        });
        db.commitUser(user);
        return { status: 201, user };
      });

      const token = issueToken(result.user);
      analytics.recordAuthEvent('register', result.user, req);
      return sendJson(res, result.status, {
        ok: true,
        token,
        profile: db.toPublicProfile(result.user)
      });
    }

    if (method === 'POST' && pathname === '/api/auth/login') {
      const body = await readJsonBody(req, config.maxBodyBytes);
      const username = String(body.username || '').trim().toLowerCase();
      const password = typeof body.password === 'string' ? body.password : '';
      if (!username || !password) {
        throw new HttpError(400, 'Username and password are required', 'MISSING_CREDENTIALS');
      }

      const user = await db.runTransaction(() => {
        const found = db.getUserByUsername(username);
        if (!found || !found.passwordHash || !verifyPassword(password, found.passwordHash)) {
          throw new HttpError(401, 'Invalid username or password', 'INVALID_CREDENTIALS');
        }
        found.lastLoginAt = new Date().toISOString();
        db.ensureDailyChallengesFresh(found);
        db.commitUser(found);
        return found;
      });

      const token = issueToken(user);
      analytics.recordAuthEvent('login', user, req);
      return sendJson(res, 200, {
        ok: true,
        token,
        profile: db.toPublicProfile(user)
      });
    }

    if (method === 'POST' && pathname === '/api/auth/guest') {
      const body = await readJsonBody(req, config.maxBodyBytes);
      const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim().slice(0, 64) : '';
      const avatarId = validateBoundedInt(body.avatarId, 'avatarId', 0, 32, 0);

      const result = await db.runTransaction(() => {
        if (deviceId) {
          const existingGuest = db.getUserByDeviceId(deviceId);
          if (existingGuest) {
            existingGuest.lastLoginAt = new Date().toISOString();
            db.ensureDailyChallengesFresh(existingGuest);
            db.commitUser(existingGuest);
            return { status: 200, user: existingGuest };
          }
        }

        const userId = newId('gst');
        const suffix = userId.slice(-4).toUpperCase();
        const callsign = sanitizeCallsign(body.callsign, `Ghost-${suffix}`);
        const user = db.createDefaultUserRecord({
          userId,
          username: '',
          passwordHash: '',
          callsign,
          avatarId,
          isGuest: true,
          deviceId
        });
        db.commitUser(user);
        return { status: 201, user };
      });

      const token = issueToken(result.user);
      analytics.recordAuthEvent(result.status === 201 ? 'guest_created' : 'login', result.user, req);
      return sendJson(res, result.status, {
        ok: true,
        token,
        profile: db.toPublicProfile(result.user)
      });
    }

    if (method === 'POST' && pathname === '/api/auth/claim') {
      const authUser = requireAuthUser(req);
      const body = await readJsonBody(req, config.maxBodyBytes);
      const username = validateUsername(body.username);
      const password = validatePassword(body.password);

      const updated = await db.runTransaction(() => {
        const user = db.getUserById(authUser.userId);
        if (!user.isGuest) {
          throw new HttpError(400, 'Account is already registered', 'ALREADY_REGISTERED');
        }
        const conflict = db.getUserByUsername(username);
        if (conflict && conflict.userId !== user.userId) {
          throw new HttpError(409, 'Username is already taken', 'USERNAME_EXISTS');
        }
        user.username = username;
        user.passwordHash = hashPassword(password);
        user.isGuest = false;
        if (body.callsign) {
          user.callsign = sanitizeCallsign(body.callsign, user.callsign);
        }
        db.commitUser(user);
        return user;
      });

      analytics.recordAuthEvent('claim', updated, req);
      return sendJson(res, 200, {
        ok: true,
        token: issueToken(updated),
        profile: db.toPublicProfile(updated)
      });
    }

    if (method === 'GET' && pathname === '/api/profile') {
      const authUser = requireAuthUser(req);
      const user = await db.runTransaction(() => {
        const current = db.getUserById(authUser.userId);
        if (db.ensureDailyChallengesFresh(current)) {
          db.commitUser(current);
        }
        return current;
      });
      return sendJson(res, 200, {
        ok: true,
        profile: db.toPublicProfile(user)
      });
    }

    if (method === 'PUT' && pathname === '/api/profile') {
      const authUser = requireAuthUser(req);
      const body = await readJsonBody(req, config.maxBodyBytes);

      const updated = await db.runTransaction(() => {
        const user = db.getUserById(authUser.userId);
        if (body.callsign !== undefined) {
          user.callsign = sanitizeCallsign(body.callsign, user.callsign);
        }
        if (body.avatarId !== undefined) {
          user.avatarId = validateBoundedInt(body.avatarId, 'avatarId', 0, 32, user.avatarId);
        }
        db.commitUser(user);
        return user;
      });

      return sendJson(res, 200, {
        ok: true,
        profile: db.toPublicProfile(updated)
      });
    }

    if (method === 'PUT' && pathname === '/api/loadouts') {
      const authUser = requireAuthUser(req);
      const body = await readJsonBody(req, config.maxBodyBytes);

      const updated = await db.runTransaction(() => {
        const user = db.getUserById(authUser.userId);

        const validateAndBuildSlot = (rawSlot, fallbackIndex) => {
          const idx = validateBoundedInt(rawSlot.slotIndex, 'slotIndex', 0, 2, fallbackIndex);
          const existingSlot = user.loadouts[idx] || user.loadouts[0];
          const primaryWeapon = String(rawSlot.primaryWeapon || existingSlot.primaryWeapon);
          const secondaryWeapon = String(rawSlot.secondaryWeapon || existingSlot.secondaryWeapon);
          const primaryCamo = String(rawSlot.primaryCamo || existingSlot.primaryCamo || 'default');
          const secondaryCamo = String(rawSlot.secondaryCamo || existingSlot.secondaryCamo || 'default');
          const perkId = rawSlot.perkId !== undefined ? String(rawSlot.perkId || '') : existingSlot.perkId;

          if (!user.unlockedWeapons.includes(primaryWeapon)) {
            throw new HttpError(400, `Primary weapon '${primaryWeapon}' is not unlocked`, 'ITEM_LOCKED');
          }
          if (!user.unlockedWeapons.includes(secondaryWeapon)) {
            throw new HttpError(400, `Secondary weapon '${secondaryWeapon}' is not unlocked`, 'ITEM_LOCKED');
          }
          if (!user.unlockedSkins.includes(primaryCamo)) {
            throw new HttpError(400, `Camo '${primaryCamo}' is not unlocked`, 'ITEM_LOCKED');
          }
          if (!user.unlockedSkins.includes(secondaryCamo)) {
            throw new HttpError(400, `Camo '${secondaryCamo}' is not unlocked`, 'ITEM_LOCKED');
          }
          if (perkId && !user.unlockedPerks.includes(perkId)) {
            throw new HttpError(400, `Perk '${perkId}' is not unlocked`, 'ITEM_LOCKED');
          }

          return {
            slotIndex: idx,
            slotName: sanitizeCallsign(rawSlot.slotName || existingSlot.slotName, `Slot ${idx + 1}`),
            primaryWeapon,
            secondaryWeapon,
            primaryCamo,
            secondaryCamo,
            perkId
          };
        };

        if (Array.isArray(body.loadouts)) {
          if (body.loadouts.length < 1 || body.loadouts.length > 3) {
            throw new HttpError(400, 'Loadouts array must contain 1 to 3 slots', 'INVALID_LOADOUT');
          }
          const nextSlots = body.loadouts.map((slot, i) => validateAndBuildSlot(slot, i));
          for (const slot of nextSlots) {
            user.loadouts[slot.slotIndex] = slot;
          }
        } else if (body.primaryWeapon || body.secondaryWeapon || body.slotIndex !== undefined) {
          const idx = validateBoundedInt(body.slotIndex, 'slotIndex', 0, 2, user.activeLoadoutIndex || 0);
          user.loadouts[idx] = validateAndBuildSlot(body, idx);
        }

        if (body.activeLoadoutIndex !== undefined) {
          user.activeLoadoutIndex = validateBoundedInt(
            body.activeLoadoutIndex,
            'activeLoadoutIndex',
            0,
            user.loadouts.length - 1,
            user.activeLoadoutIndex
          );
        }

        if (body.callsign !== undefined) {
          user.callsign = sanitizeCallsign(body.callsign, user.callsign);
        }
        if (body.avatarId !== undefined) {
          user.avatarId = validateBoundedInt(body.avatarId, 'avatarId', 0, 32, user.avatarId);
        }

        db.commitUser(user);
        return user;
      });

      return sendJson(res, 200, {
        ok: true,
        profile: db.toPublicProfile(updated)
      });
    }

    if (method === 'POST' && pathname === '/api/shop/purchase') {
      const authUser = requireAuthUser(req);
      const body = await readJsonBody(req, config.maxBodyBytes);
      const itemId = String(body.itemId || '').trim();
      const requestedType = body.itemType ? String(body.itemType).trim().toLowerCase() : '';
      if (!itemId) {
        throw new HttpError(400, 'itemId is required', 'MISSING_ITEM_ID');
      }

      const item = getItem(requestedType, itemId);
      if (!item) {
        throw new HttpError(404, `Unknown shop item '${itemId}'`, 'ITEM_NOT_FOUND');
      }

      const updated = await db.runTransaction(() => {
        const user = db.getUserById(authUser.userId);
        if (!Array.isArray(user.unlockedSights)) user.unlockedSights = ['none', 'flip_irons'];
        if (!Array.isArray(user.unlockedReticles)) user.unlockedReticles = ['dot', 'circle_dot', 'valdai'];
        if (!Array.isArray(user.unlockedMuzzles)) user.unlockedMuzzles = ['none'];
        if (!Array.isArray(user.unlockedForegrips)) user.unlockedForegrips = ['none'];
        if (!Array.isArray(user.unlockedTacticals)) user.unlockedTacticals = ['none'];
        if (!Array.isArray(user.unlockedMagazines)) user.unlockedMagazines = ['none'];
        if (!Array.isArray(user.unlockedStocks)) user.unlockedStocks = ['none'];
        if (!Array.isArray(user.unlockedOperatorGear)) user.unlockedOperatorGear = [];
        const isOpGear = ['operator', 'op_headgear', 'op_vest', 'op_clothing', 'op_boots', 'op_accessory'].includes(item.itemType);
        const list = item.itemType === 'weapon'
          ? user.unlockedWeapons
          : item.itemType === 'skin'
            ? user.unlockedSkins
            : item.itemType === 'sight'
              ? user.unlockedSights
              : item.itemType === 'reticle'
                ? user.unlockedReticles
                : item.itemType === 'muzzle'
                  ? user.unlockedMuzzles
                  : item.itemType === 'foregrip'
                    ? user.unlockedForegrips
                    : item.itemType === 'tactical'
                    ? user.unlockedTacticals
                    : item.itemType === 'magazine'
                      ? user.unlockedMagazines
                      : item.itemType === 'stock'
                        ? user.unlockedStocks
                        : isOpGear
                          ? user.unlockedOperatorGear
                          : user.unlockedPerks;

        if (list.includes(item.itemId)) {
          throw new HttpError(409, `Item '${item.itemId}' is already unlocked`, 'ALREADY_UNLOCKED');
        }
        const neededLevel = Math.max(SHOP_LEVEL, item.requiredLevel || 1);
        if (levelForXp(user.xp) < neededLevel) {
          throw new HttpError(403, `Requires level ${neededLevel}`, 'RANK_LOCKED');
        }
        if (user.credits < item.price) {
          throw new HttpError(400, `Insufficient credits (need ${item.price}, have ${user.credits})`, 'INSUFFICIENT_CREDITS');
        }

        user.credits -= item.price;
        list.push(item.itemId);
        if (item.itemType === 'weapon') {
          findOrCreateWeaponState(user, item.itemId);
        }

        db.commitUser(user);
        return user;
      });

      return sendJson(res, 200, {
        ok: true,
        item,
        profile: db.toPublicProfile(updated)
      });
    }

    if (method === 'POST' && pathname === '/api/shop/upgrade') {
      const authUser = requireAuthUser(req);
      const body = await readJsonBody(req, config.maxBodyBytes);
      const weaponId = String(body.weaponId || '').trim();
      const stat = String(body.stat || '').trim().toLowerCase();
      const tierField = statTierField(stat);

      if (!weaponId || !UPGRADE_STATS.includes(stat) || !tierField) {
        throw new HttpError(400, `weaponId and valid stat (${UPGRADE_STATS.join(', ')}) are required`, 'INVALID_UPGRADE');
      }

      const weaponDef = getItem('weapon', weaponId);
      if (!weaponDef) {
        throw new HttpError(404, `Unknown weapon '${weaponId}'`, 'WEAPON_NOT_FOUND');
      }

      const result = await db.runTransaction(() => {
        const user = db.getUserById(authUser.userId);
        if (!user.unlockedWeapons.includes(weaponId)) {
          throw new HttpError(400, `Weapon '${weaponId}' must be unlocked before upgrading`, 'WEAPON_LOCKED');
        }

        const state = findOrCreateWeaponState(user, weaponId);
        const currentTier = state[tierField] || 0;
        if (currentTier >= MAX_UPGRADE_TIER) {
          throw new HttpError(400, `Weapon '${weaponId}' stat '${stat}' is already at max tier ${MAX_UPGRADE_TIER}`, 'MAX_TIER_REACHED');
        }

        const neededLevel = UPGRADE_TIER_LEVELS[currentTier];
        if (levelForXp(user.xp) < neededLevel) {
          throw new HttpError(403, `Requires level ${neededLevel}`, 'RANK_LOCKED');
        }
        const cost = getUpgradeCost(currentTier);
        if (user.credits < cost) {
          throw new HttpError(400, `Insufficient credits for tier ${currentTier + 1} upgrade (need ${cost}, have ${user.credits})`, 'INSUFFICIENT_CREDITS');
        }

        user.credits -= cost;
        state[tierField] = currentTier + 1;
        db.commitUser(user);
        return { user, newTier: state[tierField], cost };
      });

      return sendJson(res, 200, {
        ok: true,
        weaponId,
        stat,
        newTier: result.newTier,
        cost: result.cost,
        profile: db.toPublicProfile(result.user)
      });
    }

    if (method === 'POST' && pathname === '/api/shop/equip') {
      const authUser = requireAuthUser(req);
      const body = await readJsonBody(req, config.maxBodyBytes);
      const itemType = String(body.itemType || '').trim().toLowerCase();
      const itemId = String(body.itemId || '').trim();
      const slotRole = body.slotRole ? String(body.slotRole).trim().toLowerCase() : '';
      const targetWeaponId = body.weaponId ? String(body.weaponId).trim() : '';
      const skinZone = body.zone ? String(body.zone).trim().toLowerCase() : 'full';

      if (!['weapon', 'skin', 'perk', 'sight', 'reticle', 'reticle_color', 'iron_mode', 'muzzle', 'foregrip', 'tactical', 'magazine', 'stock',
        'operator', 'op_headgear', 'op_vest', 'op_clothing', 'op_boots', 'op_accessory'].includes(itemType)) {
        throw new HttpError(400, 'Unsupported itemType for equip', 'INVALID_ITEM_TYPE');
      }

      const updated = await db.runTransaction(() => {
        const user = db.getUserById(authUser.userId);
        const slotIndex = validateBoundedInt(body.slotIndex, 'slotIndex', 0, user.loadouts.length - 1, user.activeLoadoutIndex || 0);
        const slot = user.loadouts[slotIndex];

        if (itemType === 'weapon') {
          const item = getItem('weapon', itemId);
          if (!item) throw new HttpError(404, `Unknown weapon '${itemId}'`, 'ITEM_NOT_FOUND');
          if (!user.unlockedWeapons.includes(itemId)) {
            throw new HttpError(400, `Weapon '${itemId}' is not unlocked`, 'ITEM_LOCKED');
          }
          const role = slotRole || item.slotRole || 'primary';
          if (role === 'secondary') {
            slot.secondaryWeapon = itemId;
          } else {
            slot.primaryWeapon = itemId;
          }
        } else if (itemType === 'skin') {
          const item = getItem('skin', itemId);
          if (!item) throw new HttpError(404, `Unknown skin '${itemId}'`, 'ITEM_NOT_FOUND');
          if (!user.unlockedSkins.includes(itemId)) {
            throw new HttpError(400, `Skin '${itemId}' is not unlocked`, 'ITEM_LOCKED');
          }
          const wTarget = targetWeaponId || slot.primaryWeapon;
          if (targetWeaponId && !user.unlockedWeapons.includes(targetWeaponId)) {
            throw new HttpError(400, `Weapon '${targetWeaponId}' is not unlocked`, 'ITEM_LOCKED');
          }
          const state = findOrCreateWeaponState(user, wTarget);
          if (skinZone === 'upper') state.equippedCamoUpper = itemId;
          else if (skinZone === 'rear_hg') state.equippedCamoRearHg = itemId;
          else if (skinZone === 'front_hg') state.equippedCamoFrontHg = itemId;
          else if (skinZone === 'stock') state.equippedCamoStock = itemId;
          else if (skinZone === 'mag') state.equippedCamoMag = itemId;
          else if (skinZone === 'grip') state.equippedCamoGrip = itemId;
          else {
            state.equippedCamoId = itemId;
            state.equippedCamoUpper = '';
            state.equippedCamoRearHg = '';
            state.equippedCamoFrontHg = '';
            state.equippedCamoStock = '';
            state.equippedCamoMag = '';
            state.equippedCamoGrip = '';
            if (slot.primaryWeapon === wTarget) slot.primaryCamo = itemId;
            if (slot.secondaryWeapon === wTarget) slot.secondaryCamo = itemId;
          }
        } else if (itemType === 'perk') {
          if (!itemId || itemId === 'none') {
            slot.perkId = '';
          } else {
            const item = getItem('perk', itemId);
            if (!item) throw new HttpError(404, `Unknown perk '${itemId}'`, 'ITEM_NOT_FOUND');
            if (!user.unlockedPerks.includes(itemId)) {
              throw new HttpError(400, `Perk '${itemId}' is not unlocked`, 'ITEM_LOCKED');
            }
            slot.perkId = itemId;
          }
        } else if (itemType === 'sight') {
          if (!Array.isArray(user.unlockedSights)) user.unlockedSights = ['none', 'flip_irons'];
          const item = getItem('sight', itemId);
          if (!item) throw new HttpError(404, `Unknown sight '${itemId}'`, 'ITEM_NOT_FOUND');
          if (!user.unlockedSights.includes(item.itemId) && !item.isStarter) {
            throw new HttpError(400, `Sight '${item.itemId}' is not unlocked`, 'ITEM_LOCKED');
          }
          const wTarget = targetWeaponId || slot.primaryWeapon;
          const state = findOrCreateWeaponState(user, wTarget);
          state.equippedSightId = item.itemId;
        } else if (itemType === 'reticle') {
          if (!Array.isArray(user.unlockedReticles)) user.unlockedReticles = ['dot', 'circle_dot', 'valdai'];
          const item = getItem('reticle', itemId);
          if (!item) throw new HttpError(404, `Unknown reticle '${itemId}'`, 'ITEM_NOT_FOUND');
          if (!user.unlockedReticles.includes(item.itemId) && !item.isStarter) {
            throw new HttpError(400, `Reticle '${item.itemId}' is not unlocked`, 'ITEM_LOCKED');
          }
          const wTarget = targetWeaponId || slot.primaryWeapon;
          const state = findOrCreateWeaponState(user, wTarget);
          state.equippedReticleId = item.itemId;
        } else if (itemType === 'reticle_color') {
          const validColors = ['red', 'green', 'cyan', 'amber'];
          const c = validColors.includes(itemId.toLowerCase()) ? itemId.toLowerCase() : 'red';
          const wTarget = targetWeaponId || slot.primaryWeapon;
          const state = findOrCreateWeaponState(user, wTarget);
          state.equippedReticleColor = c;
        } else if (itemType === 'iron_mode') {
          const validModes = ['upright', 'collapsed', 'removed'];
          const m = validModes.includes(itemId.toLowerCase()) ? itemId.toLowerCase() : 'upright';
          const wTarget = targetWeaponId || slot.primaryWeapon;
          const state = findOrCreateWeaponState(user, wTarget);
          state.ironSightMode = m;
        } else if (itemType === 'muzzle') {
          if (!Array.isArray(user.unlockedMuzzles)) user.unlockedMuzzles = ['none'];
          const item = getItem('muzzle', itemId);
          if (!item) throw new HttpError(404, `Unknown muzzle '${itemId}'`, 'ITEM_NOT_FOUND');
          if (!user.unlockedMuzzles.includes(item.itemId) && !item.isStarter) {
            throw new HttpError(400, `Muzzle '${item.itemId}' is not unlocked`, 'ITEM_LOCKED');
          }
          const wTarget = targetWeaponId || slot.primaryWeapon;
          const state = findOrCreateWeaponState(user, wTarget);
          state.equippedMuzzleId = item.itemId;
        } else if (itemType === 'tactical') {
          if (!Array.isArray(user.unlockedTacticals)) user.unlockedTacticals = ['none'];
          const item = getItem('tactical', itemId);
          if (!item) throw new HttpError(404, `Unknown tactical '${itemId}'`, 'ITEM_NOT_FOUND');
          if (!user.unlockedTacticals.includes(item.itemId) && !item.isStarter) {
            throw new HttpError(400, `Tactical '${item.itemId}' is not unlocked`, 'ITEM_LOCKED');
          }
          const wTarget = targetWeaponId || slot.primaryWeapon;
          const state = findOrCreateWeaponState(user, wTarget);
          state.equippedTacticalId = item.itemId;
        } else if (itemType === 'magazine') {
          if (!Array.isArray(user.unlockedMagazines)) user.unlockedMagazines = ['none'];
          const item = getItem('magazine', itemId);
          if (!item) throw new HttpError(404, `Unknown magazine '${itemId}'`, 'ITEM_NOT_FOUND');
          if (!user.unlockedMagazines.includes(item.itemId) && !item.isStarter) {
            throw new HttpError(400, `Magazine '${item.itemId}' is not unlocked`, 'ITEM_LOCKED');
          }
          const wTarget = targetWeaponId || slot.primaryWeapon;
          const state = findOrCreateWeaponState(user, wTarget);
          state.equippedMagazineId = item.itemId;
        } else if (itemType === 'stock') {
          if (!Array.isArray(user.unlockedStocks)) user.unlockedStocks = ['none'];
          const item = getItem('stock', itemId);
          if (!item) throw new HttpError(404, `Unknown stock '${itemId}'`, 'ITEM_NOT_FOUND');
          if (!user.unlockedStocks.includes(item.itemId) && !item.isStarter) {
            throw new HttpError(400, `Stock '${item.itemId}' is not unlocked`, 'ITEM_LOCKED');
          }
          const wTarget = targetWeaponId || slot.primaryWeapon;
          const state = findOrCreateWeaponState(user, wTarget);
          state.equippedStockId = item.itemId;
        } else if (itemType === 'foregrip') {
          if (!Array.isArray(user.unlockedForegrips)) user.unlockedForegrips = ['none'];
          const item = getItem('foregrip', itemId);
          if (!item) throw new HttpError(404, `Unknown foregrip '${itemId}'`, 'ITEM_NOT_FOUND');
          if (!user.unlockedForegrips.includes(item.itemId) && !item.isStarter) {
            throw new HttpError(400, `Foregrip '${item.itemId}' is not unlocked`, 'ITEM_LOCKED');
          }
          const wTarget = targetWeaponId || slot.primaryWeapon;
          const state = findOrCreateWeaponState(user, wTarget);
          state.equippedForegripId = item.itemId;
        } else if (['operator', 'op_headgear', 'op_vest', 'op_clothing', 'op_boots', 'op_accessory'].includes(itemType)) {
          if (!Array.isArray(user.unlockedOperatorGear)) user.unlockedOperatorGear = [];
          const item = getItem(itemType, itemId);
          if (!item) throw new HttpError(404, `Unknown gear item '${itemId}'`, 'ITEM_NOT_FOUND');
          const unlocked = item.isStarter || (item.price || 0) <= 0 || user.unlockedOperatorGear.includes(item.itemId);
          if (!unlocked) {
            throw new HttpError(400, `Gear '${item.itemId}' is not unlocked`, 'ITEM_LOCKED');
          }
          if (itemType === 'operator') user.equippedOperatorId = item.itemId;
          else if (itemType === 'op_headgear') user.equippedHeadgearId = item.itemId;
          else if (itemType === 'op_vest') user.equippedVestId = item.itemId;
          else if (itemType === 'op_clothing') user.equippedClothingId = item.itemId;
          else if (itemType === 'op_boots') user.equippedBootsId = item.itemId;
          else if (itemType === 'op_accessory') user.equippedAccessoryId = item.itemId;
        }

        user.activeLoadoutIndex = slotIndex;
        db.commitUser(user);
        return user;
      });

      return sendJson(res, 200, {
        ok: true,
        profile: db.toPublicProfile(updated)
      });
    }

    if (method === 'POST' && pathname === '/api/matches/report') {
      const authUser = requireAuthUser(req);
      const body = await readJsonBody(req, config.maxBodyBytes);

      const mode = normalizeMatchMode(body.mode);
      if (!mode) {
        throw new HttpError(400, 'Valid match mode is required', 'INVALID_MODE');
      }

      const mapId = sanitizeCallsign(body.mapId || 'arena', 'arena');
      const teamWon = Boolean(body.teamWon);
      const brPlacement = validateBoundedInt(body.brPlacement, 'brPlacement', 0, 100, 0);
      const brTotalPlayers = validateBoundedInt(body.brTotalPlayers, 'brTotalPlayers', 0, 100, 0);
      const kills = validateBoundedInt(body.kills, 'kills', 0, 200, 0);
      const deaths = validateBoundedInt(body.deaths, 'deaths', 0, 200, 0);
      const assists = validateBoundedInt(body.assists, 'assists', 0, 200, 0);
      const headshots = validateBoundedInt(body.headshots, 'headshots', 0, 200, 0);
      if (headshots > kills) {
        throw new HttpError(400, 'headshots cannot exceed kills', 'INVALID_BOUNDS');
      }
      const shotsFired = validateBoundedInt(body.shotsFired, 'shotsFired', 0, 20000, 0);
      const shotsHit = validateBoundedInt(body.shotsHit, 'shotsHit', 0, 20000, 0);
      if (shotsHit > Math.max(shotsFired * 12, shotsFired)) {
        throw new HttpError(400, 'shotsHit exceeds plausible bounds relative to shotsFired', 'INVALID_BOUNDS');
      }
      const ctfCaptures = validateBoundedInt(body.ctfCaptures, 'ctfCaptures', 0, 50, 0);
      const highestWave = validateBoundedInt(body.highestWave, 'highestWave', 0, 500, 0);
      const bestKillstreak = validateBoundedInt(body.bestKillstreak, 'bestKillstreak', 0, 200, 0);
      const score = validateBoundedInt(body.score, 'score', 0, 500000, 0);
      const lootCashCollected = validateBoundedInt(body.lootCashCollected, 'lootCashCollected', 0, 50000, 0);
      const bonusCashEarned = validateBoundedInt(body.bonusCashEarned, 'bonusCashEarned', 0, 50000, 0);
      const kioskCashSpent = validateBoundedInt(body.kioskCashSpent, 'kioskCashSpent', 0, 50000, 0);
      const durationSec = validateBoundedInt(body.durationSec, 'durationSec', 0, 7200, 60);

      const won = mode === 'BattleRoyale' ? (teamWon || brPlacement === 1) : teamWon;

      const result = await db.runTransaction(() => {
        const user = db.getUserById(authUser.userId);
        db.ensureDailyChallengesFresh(user);

        const { xpEarned, creditsEarned } = computeMatchRewards({
          mode,
          teamWon: won,
          brPlacement,
          kills,
          headshots,
          assists,
          ctfCaptures,
          highestWave,
          durationSec,
          lootCashCollected,
          bonusCashEarned,
          kioskCashSpent
        });

        const previousLevel = levelForXp(user.xp);
        user.xp += xpEarned;
        user.level = levelForXp(user.xp);
        const earnedWithRank = creditsEarned + rankUpBonus(previousLevel, user.level);
        user.credits += earnedWithRank;

        user.stats.kills += kills;
        user.stats.deaths += deaths;
        user.stats.assists += assists;
        user.stats.headshots += headshots;
        user.stats.shotsFired += shotsFired;
        user.stats.shotsHit += shotsHit;
        user.stats.matchesPlayed += 1;
        if (won) user.stats.wins += 1;
        if (mode === 'BattleRoyale') {
          if (brPlacement === 1 || won) user.stats.brWins += 1;
          if (brPlacement >= 1 && brPlacement <= 10) user.stats.brTop10 += 1;
        }
        user.stats.ctfCaptures += ctfCaptures;
        user.stats.highestWave = Math.max(user.stats.highestWave, highestWave);
        user.stats.bestKillstreak = Math.max(user.stats.bestKillstreak, bestKillstreak);
        user.stats.totalScore = (user.stats.totalScore || 0) + score;

        for (const ch of user.dailyChallenges) {
          if (ch.completed) continue;
          let delta = 0;
          if (ch.metric === 'kills') delta = kills;
          else if (ch.metric === 'headshots') delta = headshots;
          else if (ch.metric === 'wins') delta = won ? 1 : 0;
          else if (ch.metric === 'matches') delta = 1;
          else if (ch.metric === 'ctfCaptures') delta = ctfCaptures;

          if (delta > 0) {
            ch.progress = Math.min(ch.target, ch.progress + delta);
            if (ch.progress >= ch.target) {
              ch.completed = true;
            }
          }
        }

        const matchEntry = {
          matchId: newId('m'),
          timestamp: new Date().toISOString(),
          mode,
          mapId,
          won,
          placement: mode === 'BattleRoyale' ? (brPlacement || brTotalPlayers || 1) : (won ? 1 : 2),
          kills,
          deaths,
          assists,
          headshots,
          score,
          xpEarned,
          creditsEarned: earnedWithRank,
          durationSec
        };

        user.matchHistory.unshift(matchEntry);
        if (user.matchHistory.length > config.maxHistoryEntries) {
          user.matchHistory = user.matchHistory.slice(0, config.maxHistoryEntries);
        }

        db.commitUser(user);
        return {
          user,
          matchEntry,
          reward: {
            xpEarned,
            creditsEarned: earnedWithRank,
            previousLevel,
            newLevel: user.level,
            leveledUp: user.level > previousLevel
          }
        };
      });

      analytics.recordMatchCompleted(result.user, result.matchEntry, req);
      return sendJson(res, 200, {
        ok: true,
        reward: result.reward,
        matchEntry: result.matchEntry,
        profile: db.toPublicProfile(result.user)
      });
    }

    if (method === 'POST' && pathname === '/api/challenges/claim') {
      const authUser = requireAuthUser(req);
      const body = await readJsonBody(req, config.maxBodyBytes);
      const challengeId = String(body.challengeId || '').trim();
      if (!challengeId) {
        throw new HttpError(400, 'challengeId is required', 'MISSING_CHALLENGE_ID');
      }

      const result = await db.runTransaction(() => {
        const user = db.getUserById(authUser.userId);
        db.ensureDailyChallengesFresh(user);
        const challenge = user.dailyChallenges.find((c) => c.challengeId === challengeId);
        if (!challenge) {
          throw new HttpError(404, `Daily challenge '${challengeId}' not found`, 'CHALLENGE_NOT_FOUND');
        }
        if (!challenge.completed) {
          throw new HttpError(400, 'Challenge is not yet completed', 'CHALLENGE_INCOMPLETE');
        }
        if (challenge.claimed) {
          throw new HttpError(409, 'Challenge reward already claimed', 'CHALLENGE_ALREADY_CLAIMED');
        }

        challenge.claimed = true;
        user.xp += challenge.rewardXp;
        user.level = levelForXp(user.xp);
        user.credits += challenge.rewardCredits;

        db.commitUser(user);
        return { user, challenge };
      });

      return sendJson(res, 200, {
        ok: true,
        claimedChallenge: result.challenge,
        xpEarned: result.challenge.rewardXp,
        creditsEarned: result.challenge.rewardCredits,
        profile: db.toPublicProfile(result.user)
      });
    }

    if ((method === 'GET' || method === 'HEAD') && !pathname.startsWith('/api/') && pathname !== '/ws') {
      const rawUrlPath = (req.url || '/').startsWith('/') ? (req.url || '/').split('?')[0] : pathname;
      if (method === 'GET' && (rawUrlPath === '/' || rawUrlPath === '/index.html')) {
        analytics.recordPageVisit({ path: rawUrlPath, platform: 'WebGL' }, req);
      }
      return serveWebGlStatic(req, res, rawUrlPath, webRoot);
    }

    throw new HttpError(404, `Route not found: ${method} ${pathname}`, 'NOT_FOUND');
  }

  const server = http.createServer((req, res) => {
    // Avoid emitting HTTP/1.1 Keep-Alive header that breaks strict HTTP/2 proxies like Pinggy
    res.shouldKeepAlive = false;
    handleRequest(req, res).catch((err) => {
      if (err instanceof HttpError) {
        sendJson(res, err.statusCode, { ok: false, error: err.message, code: err.code });
        return;
      }
      console.error('[fps-backend] Unhandled error:', err);
      sendJson(res, 500, { ok: false, error: 'Internal server error', code: 'INTERNAL_ERROR' });
    });
  });

  // Allow slow remote WebGL clients to download large (~480 MB) bundles without Node 20's 5m default timeout aborting.
  server.requestTimeout = 0;
  server.keepAliveTimeout = 65000;

  server.on('upgrade', (req, socket, head) => {
    wsRelay.handleUpgrade(req, socket, head);
  });

  const originalClose = server.close.bind(server);
  server.close = (cb) => {
    analytics.close();
    wsRelay.closeAll(true);
    return originalClose(cb);
  };

  return { server, config, db, analytics, wsRelay, webRoot };
}

if (require.main === module) {
  const { server, config, webRoot } = createAppServer();
  server.listen(config.port, config.host, () => {
    console.log(`[fps-backend] Listening on http://${config.host}:${config.port} and ws://${config.host}:${config.port}/ws (dataDir=${config.dataDir}, webRoot=${webRoot})`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createAppServer };
