'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function loadConfig(overrides = {}) {
  const rootDir = path.resolve(__dirname, '..');
  const dataDir = path.resolve(overrides.dataDir || process.env.DATA_DIR || path.join(rootDir, 'data'));
  fs.mkdirSync(dataDir, { recursive: true });

  let jwtSecret = overrides.jwtSecret || process.env.JWT_SECRET || '';
  if (!jwtSecret) {
    const secretFile = path.join(dataDir, 'jwt.secret');
    if (fs.existsSync(secretFile)) {
      jwtSecret = fs.readFileSync(secretFile, 'utf8').trim();
    }
    if (!jwtSecret) {
      jwtSecret = crypto.randomBytes(48).toString('hex');
      fs.writeFileSync(secretFile, jwtSecret + '\n', { mode: 0o600 });
    }
  }

  let googleClientId = (overrides.googleClientId || process.env.GOOGLE_CLIENT_ID || '').trim();
  let googleClientSecret = (overrides.googleClientSecret || process.env.GOOGLE_CLIENT_SECRET || '').trim();
  const oauthPaths = [
    path.join(dataDir, 'google_oauth.json'),
    path.resolve(rootDir, '..', 'Assets', 'StreamingAssets', 'google_oauth.json')
  ];
  for (const p of oauthPaths) {
    if ((!googleClientId || !googleClientSecret) && fs.existsSync(p)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (!googleClientId && parsed && parsed.clientId) googleClientId = String(parsed.clientId).trim();
        if (!googleClientSecret && parsed && parsed.clientSecret) googleClientSecret = String(parsed.clientSecret).trim();
      } catch {
        // Ignore malformed optional config
      }
    }
  }

  let adminKey = (overrides.adminKey || process.env.ADMIN_KEY || process.env.ADMIN_PASSWORD || '').trim();
  let adminKeySource = adminKey ? 'env' : '';
  if (!adminKey) {
    const adminSecretFile = path.join(dataDir, 'admin.secret');
    if (fs.existsSync(adminSecretFile)) {
      adminKey = fs.readFileSync(adminSecretFile, 'utf8').trim();
      adminKeySource = 'file';
    }
    if (!adminKey) {
      adminKey = crypto.randomBytes(24).toString('base64url');
      fs.writeFileSync(adminSecretFile, adminKey + '\n', { mode: 0o600 });
      adminKeySource = 'generated';
    }
  }

  return {
    host: overrides.host || process.env.HOST || '0.0.0.0',
    port: Number(overrides.port !== undefined ? overrides.port : (process.env.PORT || 4800)),
    dataDir,
    dbFile: path.join(dataDir, 'db.json'),
    walFile: path.join(dataDir, 'db.wal.jsonl'),
    analyticsFile: path.join(dataDir, 'analytics.json'),
    jwtSecret,
    adminKey,
    adminKeySource,
    adminSessionTtlSeconds: Number(overrides.adminSessionTtlSeconds || process.env.ADMIN_SESSION_TTL_SEC || 60 * 60 * 24 * 7),
    googleClientId,
    googleClientSecret,
    tokenTtlSeconds: Number(overrides.tokenTtlSeconds || process.env.TOKEN_TTL_SEC || 60 * 60 * 24 * 30),
    starterCredits: 150,
    maxHistoryEntries: 25,
    maxLeaderboardEntries: 50,
    maxBodyBytes: 256 * 1024
  };
}

module.exports = { loadConfig };
