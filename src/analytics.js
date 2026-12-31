'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const { URL } = require('node:url');
const { levelForXp } = require('./catalog');

const HEARTBEAT_TTL_MS = 85 * 1000;
const PASSIVE_API_TTL_MS = 180 * 1000;
const GEO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_GEO_CACHE = 2000;
const MAX_DAILY_RETENTION = 90;
const MAX_HOURLY_RETENTION = 48;
const MAX_RECENT_EVENTS = 80;
const MAX_RECENT_MATCHES = 50;
const MAX_TRACKED_VISITORS_ALL_TIME = 25000;
const MAX_TRACKED_VISITORS_PER_DAY = 5000;
const MAX_USER_GEO_ENTRIES = 5000;

const BOT_UA_REGEX = /(googlebot|bingbot|bingpreview|slurp|duckduckbot|baiduspider|yandex|sogou|exabot|facebot|facebookexternalhit|ia_archiver|twitterbot|discordbot|telegrambot|whatsapp|applebot|petalbot|semrushbot|ahrefsbot|mj12bot|dotbot|bytespider|gptbot|claudebot|anthropic-ai|ccbot|headlesschrome|phantomjs|playwright|puppeteer|selenium|webdriver|lighthouse|uptimerobot|pingdom|statuscake|datadog|newrelic|site24x7|check_http|kube-probe|railway-health|curl\/|wget\/|python-requests|python-urllib|httpx|aiohttp|go-http-client|java\/|okhttp|apache-httpclient|scrapy|libwww-perl|censys|shodan|zgrab|masscan|nuclei|nmap)/i;

function isBotUserAgent(uaRaw) {
  const ua = String(uaRaw || '').trim();
  if (!ua) return false;
  const lower = ua.toLowerCase();
  // Never classify legitimate Unity desktop/mobile game clients as web bots
  if (lower.includes('unityplayer') || lower.includes('unitywebrequest')) return false;
  return BOT_UA_REGEX.test(ua);
}

function extractClientIp(req) {
  if (!req) return '';
  const fwd = String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim();
  let ip = fwd || String((req.headers && req.headers['cf-connecting-ip']) || '').trim() || (req.socket && req.socket.remoteAddress) || '';
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  return ip.trim();
}

function isPublicIp(ip) {
  if (!ip || ip === '::1' || ip === 'localhost') return false;
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip)) return false;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return false;
  if (/^(fc|fd|fe80:)/i.test(ip)) return false;
  return /^[0-9a-fA-F:.]{3,45}$/.test(ip);
}

function extractHeaderGeo(req) {
  if (!req || !req.headers) return null;
  const h = req.headers;
  const rawCode = String(h['cf-ipcountry'] || h['x-vercel-ip-country'] || h['x-railway-geo-country'] || h['x-country-code'] || '').trim().toUpperCase();
  if (!rawCode || rawCode === 'XX' || rawCode === 'T1' || rawCode.length !== 2) return null;
  const city = cleanStr(h['cf-ipcity'] || h['x-vercel-ip-city'] || h['x-railway-geo-city'] || '', '', 48);
  let country = rawCode;
  try {
    if (typeof Intl !== 'undefined' && Intl.DisplayNames) {
      const dn = new Intl.DisplayNames(['en'], { type: 'region' });
      country = dn.of(rawCode) || rawCode;
    }
  } catch {
    country = rawCode;
  }
  return { country, countryCode: rawCode, city };
}

function fetchJsonTimeout(urlString, timeoutMs = 3500) {
  return new Promise((resolve, reject) => {
    const client = urlString.startsWith('https://') ? https : http;
    const req = client.get(urlString, { headers: { Accept: 'application/json', 'User-Agent': 'ApexProtocol-Ops/1.0' } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('GeoIP timeout')));
    req.on('error', reject);
  });
}

async function defaultResolveGeoIp(ip) {
  try {
    const d = await fetchJsonTimeout(`https://ipwho.is/${encodeURIComponent(ip)}`, 3500);
    if (d && d.success !== false && d.country_code) {
      return {
        country: cleanStr(d.country, d.country_code, 48),
        countryCode: cleanStr(d.country_code, '', 4).toUpperCase(),
        city: cleanStr(d.city || d.region, '', 48)
      };
    }
  } catch {
    // Fallback to ip-api.com
  }
  try {
    const d2 = await fetchJsonTimeout(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,countryCode,city`, 3500);
    if (d2 && d2.status === 'success' && d2.countryCode) {
      return {
        country: cleanStr(d2.country, d2.countryCode, 48),
        countryCode: cleanStr(d2.countryCode, '', 4).toUpperCase(),
        city: cleanStr(d2.city, '', 48)
      };
    }
  } catch {
    // Ignore transient geo lookup error
  }
  return null;
}

function utcDayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function utcHourKey(date = new Date()) {
  return date.toISOString().slice(0, 13);
}

function cleanStr(raw, fallback = '', maxLen = 64) {
  const s = String(raw ?? '').replace(/[\r\n\t]+/g, ' ').trim();
  return s ? s.slice(0, maxLen) : fallback;
}

function parseUserAgent(uaRaw) {
  const ua = String(uaRaw || '');
  const lower = ua.toLowerCase();

  let device = 'Desktop';
  if (/ipad|tablet|playbook|silk/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) {
    device = 'Tablet';
  } else if (/mobi|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)) {
    device = 'Mobile';
  } else if (lower.includes('unityplayer') || lower.includes('unitywebrequest')) {
    device = 'Desktop';
  } else if (!ua) {
    device = 'Unknown';
  }

  let browser = 'Other';
  if (lower.includes('unityplayer') || lower.includes('unitywebrequest')) browser = 'Unity Client';
  else if (lower.includes('edg/')) browser = 'Edge';
  else if (lower.includes('opr/') || lower.includes('opera')) browser = 'Opera';
  else if (lower.includes('firefox/')) browser = 'Firefox';
  else if (lower.includes('chrome/') || lower.includes('chromium') || lower.includes('crios')) browser = 'Chrome';
  else if (lower.includes('safari/')) browser = 'Safari';

  let osPlatform = 'Unknown';
  if (lower.includes('android')) osPlatform = 'Android';
  else if (lower.includes('iphone') || lower.includes('ipad') || lower.includes('ios')) osPlatform = 'iOS';
  else if (lower.includes('windows') || lower.includes('win64') || lower.includes('win32')) osPlatform = 'Windows';
  else if (lower.includes('mac os') || lower.includes('macintosh') || lower.includes('darwin')) osPlatform = 'macOS';
  else if (lower.includes('linux') || lower.includes('x11')) osPlatform = 'Linux';

  return { device, browser, osPlatform };
}

function normalizePlatform(rawPlatform, uaRaw) {
  const p = String(rawPlatform || '').trim().toLowerCase();
  if (p.includes('webgl') || p === 'web' || p === 'browser') return 'WebGL';
  if (p.includes('win')) return 'Windows';
  if (p.includes('linux')) return 'Linux';
  if (p.includes('mac') || p.includes('osx')) return 'macOS';
  if (p.includes('android')) return 'Android';
  if (p.includes('ios')) return 'iOS';

  const ua = String(uaRaw || '').toLowerCase();
  if (ua.includes('unityplayer') || ua.includes('unitywebrequest')) {
    if (ua.includes('windows')) return 'Windows';
    if (ua.includes('linux')) return 'Linux';
    if (ua.includes('mac') || ua.includes('osx')) return 'macOS';
    return 'Desktop';
  }
  if (ua.includes('mozilla/')) return 'WebGL';
  return 'Unknown';
}

function extractReferrerHost(rawReferrer) {
  const ref = String(rawReferrer || '').trim();
  if (!ref) return 'Direct';
  try {
    const parsed = new URL(ref);
    return (parsed.hostname || 'Direct').toLowerCase().slice(0, 64);
  } catch {
    return ref.slice(0, 64) || 'Direct';
  }
}

function normalizeMapName(rawMap) {
  const m = cleanStr(rawMap, 'Unknown', 48);
  const lower = m.toLowerCase();
  if (lower.includes('echopeak')) return 'Echo Peak';
  if (lower.includes('monsoon')) return 'Monsoon City';
  if (lower.includes('fairmont')) return 'Fairmont City';
  if (lower.includes('blackwater')) return 'Blackwater';
  if (lower.includes('irondistrict')) return 'Iron District';
  if (lower.includes('saffron')) return 'Saffron Bazaar';
  if (lower.includes('zarya')) return 'Zarya Dead Zone';
  if (lower.includes('pacific')) return 'Pacific Straits';
  if (lower.includes('wasteland') || lower.includes('i95')) return 'Wasteland I-95';
  if (lower.includes('hongkong')) return 'Hong Kong';
  if (lower.includes('island4x4')) return 'Island 4x4';
  if (lower.includes('warehouse')) return 'Warehouse';
  if (lower.includes('maze')) return 'Maze TDM';
  if (lower.includes('citysurvival')) return 'City Survival';
  if (lower.includes('gymsurvival')) return 'Gym Survival';
  if (lower.includes('fpsgamescene') || lower === 'arena') return 'Tactical Arena';
  return m.replace(/Scene$/i, '');
}

class AnalyticsStore {
  constructor(config, options = {}) {
    this.filePath = config.analyticsFile;
    this.dataDir = config.dataDir;
    this.salt = config.jwtSecret || 'apex-analytics-salt';
    this.geoResolver = typeof options.geoResolver === 'function' ? options.geoResolver : defaultResolveGeoIp;
    this.apiRequestsTotal = 0;
    this._dirty = false;
    this._flushTimer = null;

    // Real-time in-memory presence map: sessionKey -> session info
    this.activeSessions = new Map();
    // In-memory privacy-safe GeoIP cache (raw IPs are never written to disk)
    this._geoCache = new Map(); // ip -> { country, countryCode, city, resolvedAt }
    this._geoInFlight = new Map(); // ip -> Promise

    // Runtime Sets mirrored from persisted arrays for O(1) unique visitor checks
    this._allVisitorsSet = new Set();
    this._dailyVisitorSets = new Map();

    this.state = this._createEmptyState();
    this._load();

    this._pruneInterval = setInterval(() => {
      this._pruneStaleSessions();
    }, 15000);
    this._pruneInterval.unref();
  }

  _createEmptyState() {
    return {
      version: 1,
      totals: {
        pageVisits: 0,
        uniqueVisitors: 0,
        botsFiltered: 0,
        webglLoads: 0,
        webglErrors: 0,
        matchesStarted: 0,
        matchesCompleted: 0,
        registrations: 0,
        guestCreations: 0,
        logins: 0,
        roomsCreated: 0,
        peakConcurrent: 0,
        peakConcurrentAt: ''
      },
      allVisitors: [],
      daily: {},
      hourly: {},
      breakdowns: {
        platforms: {},
        devices: {},
        browsers: {},
        referrers: {},
        maps: {},
        modes: {},
        pages: {},
        countries: {},
        cities: {}
      },
      userGeo: {},
      recentEvents: [],
      recentMatches: []
    };
  }

  _load() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    if (!fs.existsSync(this.filePath)) {
      this.flushSync();
      return;
    }
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8').trim();
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const empty = this._createEmptyState();
      this.state = {
        ...empty,
        ...parsed,
        totals: { ...empty.totals, ...(parsed.totals || {}) },
        breakdowns: {
          platforms: { ...(parsed.breakdowns && parsed.breakdowns.platforms) },
          devices: { ...(parsed.breakdowns && parsed.breakdowns.devices) },
          browsers: { ...(parsed.breakdowns && parsed.breakdowns.browsers) },
          referrers: { ...(parsed.breakdowns && parsed.breakdowns.referrers) },
          maps: { ...(parsed.breakdowns && parsed.breakdowns.maps) },
          modes: { ...(parsed.breakdowns && parsed.breakdowns.modes) },
          pages: { ...(parsed.breakdowns && parsed.breakdowns.pages) },
          countries: { ...(parsed.breakdowns && parsed.breakdowns.countries) },
          cities: { ...(parsed.breakdowns && parsed.breakdowns.cities) }
        },
        userGeo: (parsed.userGeo && typeof parsed.userGeo === 'object') ? parsed.userGeo : {},
        daily: parsed.daily || {},
        hourly: parsed.hourly || {},
        allVisitors: Array.isArray(parsed.allVisitors) ? parsed.allVisitors : [],
        recentEvents: Array.isArray(parsed.recentEvents) ? parsed.recentEvents : [],
        recentMatches: Array.isArray(parsed.recentMatches) ? parsed.recentMatches : []
      };
      this._allVisitorsSet = new Set(this.state.allVisitors);
      for (const [day, bucket] of Object.entries(this.state.daily)) {
        const list = Array.isArray(bucket.visitorIds) ? bucket.visitorIds : [];
        this._dailyVisitorSets.set(day, new Set(list));
      }
    } catch (err) {
      console.error(`[fps-analytics] Could not load ${this.filePath}, starting fresh:`, err.message);
      this.state = this._createEmptyState();
    }
  }

  _scheduleFlush() {
    this._dirty = true;
    if (this._flushTimer) return;
    this._flushTimer = setTimeout(() => {
      this._flushTimer = null;
      this.flushSync();
    }, 2000);
    this._flushTimer.unref();
  }

  flushSync() {
    if (this._flushTimer) {
      clearTimeout(this._flushTimer);
      this._flushTimer = null;
    }
    this._pruneBuckets();
    const tmpFile = `${this.filePath}.${process.pid}.tmp`;
    const payload = JSON.stringify(this.state);
    try {
      const fd = fs.openSync(tmpFile, 'w', 0o600);
      try {
        fs.writeSync(fd, payload, null, 'utf8');
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      fs.renameSync(tmpFile, this.filePath);
      this._dirty = false;
    } catch (err) {
      console.error('[fps-analytics] Flush failed:', err.message);
    }
  }

  close() {
    clearInterval(this._pruneInterval);
    if (this._dirty) this.flushSync();
  }

  _ensureDay(dayKey = utcDayKey()) {
    if (!this.state.daily[dayKey]) {
      this.state.daily[dayKey] = {
        pageVisits: 0,
        uniqueVisitors: 0,
        botsFiltered: 0,
        visitorIds: [],
        webglLoads: 0,
        webglErrors: 0,
        matchesStarted: 0,
        matchesCompleted: 0,
        registrations: 0,
        logins: 0,
        peakConcurrent: 0
      };
    }
    if (!this._dailyVisitorSets.has(dayKey)) {
      this._dailyVisitorSets.set(dayKey, new Set(this.state.daily[dayKey].visitorIds || []));
    }
    return this.state.daily[dayKey];
  }

  _ensureHour(hourKey = utcHourKey()) {
    if (!this.state.hourly[hourKey]) {
      this.state.hourly[hourKey] = {
        pageVisits: 0,
        webglLoads: 0,
        matchesStarted: 0,
        matchesCompleted: 0,
        activePeak: 0
      };
    }
    return this.state.hourly[hourKey];
  }

  _pruneBuckets() {
    const dayKeys = Object.keys(this.state.daily).sort();
    if (dayKeys.length > MAX_DAILY_RETENTION) {
      for (const oldKey of dayKeys.slice(0, dayKeys.length - MAX_DAILY_RETENTION)) {
        delete this.state.daily[oldKey];
        this._dailyVisitorSets.delete(oldKey);
      }
    }
    const hourKeys = Object.keys(this.state.hourly).sort();
    if (hourKeys.length > MAX_HOURLY_RETENTION) {
      for (const oldKey of hourKeys.slice(0, hourKeys.length - MAX_HOURLY_RETENTION)) {
        delete this.state.hourly[oldKey];
      }
    }
  }

  _incBreakdown(bucketName, key, delta = 1) {
    const bucket = this.state.breakdowns[bucketName];
    if (!bucket) return;
    const safeKey = cleanStr(key, 'Unknown', 64);
    bucket[safeKey] = (bucket[safeKey] || 0) + delta;
  }

  _incMapMode(kind, name, field) {
    const bucket = this.state.breakdowns[kind];
    if (!bucket) return;
    const safeKey = cleanStr(name, 'Unknown', 48);
    if (!bucket[safeKey]) bucket[safeKey] = { starts: 0, completions: 0 };
    bucket[safeKey][field] = (bucket[safeKey][field] || 0) + 1;
  }

  _pushEvent(type, label, detail = '', meta = {}) {
    this.state.recentEvents.unshift({
      ts: new Date().toISOString(),
      type,
      label: cleanStr(label, type, 48),
      detail: cleanStr(detail, '', 140),
      platform: cleanStr(meta.platform || '', '', 24),
      userId: cleanStr(meta.userId || '', '', 40),
      callsign: cleanStr(meta.callsign || '', '', 32)
    });
    if (this.state.recentEvents.length > MAX_RECENT_EVENTS) {
      this.state.recentEvents.length = MAX_RECENT_EVENTS;
    }
  }

  _hashVisitor(visitorIdRaw, req) {
    const raw = cleanStr(visitorIdRaw, '', 96);
    if (raw) {
      return crypto.createHash('sha256').update(`v:${raw}:${this.salt}`).digest('hex').slice(0, 16);
    }
    const fwd = String((req && req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim();
    const ip = fwd || (req && req.socket && req.socket.remoteAddress) || 'unknown';
    const ua = String((req && req.headers && req.headers['user-agent']) || '');
    return crypto.createHash('sha256').update(`ip:${ip}|ua:${ua}|${this.salt}`).digest('hex').slice(0, 16);
  }

  _trackVisitor(visitorHash) {
    const dayKey = utcDayKey();
    const dayBucket = this._ensureDay(dayKey);
    const daySet = this._dailyVisitorSets.get(dayKey);

    if (!daySet.has(visitorHash)) {
      daySet.add(visitorHash);
      dayBucket.uniqueVisitors += 1;
      if (dayBucket.visitorIds.length < MAX_TRACKED_VISITORS_PER_DAY) {
        dayBucket.visitorIds.push(visitorHash);
      }
    }

    if (!this._allVisitorsSet.has(visitorHash)) {
      this._allVisitorsSet.add(visitorHash);
      this.state.totals.uniqueVisitors += 1;
      if (this.state.allVisitors.length < MAX_TRACKED_VISITORS_ALL_TIME) {
        this.state.allVisitors.push(visitorHash);
      }
    }
  }

  _pruneStaleSessions() {
    const now = Date.now();
    for (const [key, sess] of this.activeSessions.entries()) {
      const ttl = sess.source === 'passive' ? PASSIVE_API_TTL_MS : HEARTBEAT_TTL_MS;
      if (now - sess.lastSeenAt > ttl) {
        this.activeSessions.delete(key);
      }
    }
  }

  _recordConcurrency(count) {
    if (count <= 0) return;
    let changed = false;
    if (count > (this.state.totals.peakConcurrent || 0)) {
      this.state.totals.peakConcurrent = count;
      this.state.totals.peakConcurrentAt = new Date().toISOString();
      changed = true;
    }
    const day = this._ensureDay();
    if (count > (day.peakConcurrent || 0)) {
      day.peakConcurrent = count;
      changed = true;
    }
    const hour = this._ensureHour();
    if (count > (hour.activePeak || 0)) {
      hour.activePeak = count;
      changed = true;
    }
    if (changed) this._scheduleFlush();
  }

  recordApiRequest() {
    this.apiRequestsTotal += 1;
  }

  _recordFilteredBot() {
    const day = this._ensureDay();
    this.state.totals.botsFiltered = (this.state.totals.botsFiltered || 0) + 1;
    day.botsFiltered = (day.botsFiltered || 0) + 1;
    this._scheduleFlush();
  }

  _applyGeoToTargets(geo, { sessionKey = '', userId = '', countMetric = false } = {}) {
    if (!geo || !geo.countryCode) return;
    const countryLabel = `${geo.country} (${geo.countryCode})`;
    if (countMetric) {
      this._incBreakdown('countries', countryLabel);
      if (geo.city) {
        this._incBreakdown('cities', `${geo.city}, ${geo.countryCode}`);
      }
      this._scheduleFlush();
    }
    if (sessionKey && this.activeSessions.has(sessionKey)) {
      const s = this.activeSessions.get(sessionKey);
      s.country = geo.country;
      s.countryCode = geo.countryCode;
      s.city = geo.city || s.city || '';
    }
    if (userId) {
      if (!this.state.userGeo) this.state.userGeo = {};
      const keys = Object.keys(this.state.userGeo);
      if (keys.length >= MAX_USER_GEO_ENTRIES && !this.state.userGeo[userId]) {
        delete this.state.userGeo[keys[0]];
      }
      const prev = this.state.userGeo[userId];
      if (!prev || prev.countryCode !== geo.countryCode || prev.city !== (geo.city || '')) {
        this.state.userGeo[userId] = {
          country: geo.country,
          countryCode: geo.countryCode,
          city: geo.city || ''
        };
        this._scheduleFlush();
      }
    }
  }

  _resolveGeoAsync(req, opts = {}) {
    const headerGeo = extractHeaderGeo(req);
    if (headerGeo) {
      this._applyGeoToTargets(headerGeo, opts);
      return;
    }

    const ip = extractClientIp(req);
    if (!isPublicIp(ip)) return;

    const now = Date.now();
    const cached = this._geoCache.get(ip);
    if (cached && now - cached.resolvedAt < GEO_CACHE_TTL_MS) {
      if (cached.countryCode) {
        this._applyGeoToTargets(cached, opts);
      }
      return;
    }

    let pending = this._geoInFlight.get(ip);
    if (!pending) {
      pending = Promise.resolve()
        .then(() => this.geoResolver(ip))
        .then((res) => {
          const entry = res && res.countryCode
            ? { country: res.country, countryCode: res.countryCode, city: res.city || '', resolvedAt: Date.now() }
            : { country: '', countryCode: '', city: '', resolvedAt: Date.now() };
          if (this._geoCache.size >= MAX_GEO_CACHE) {
            const firstKey = this._geoCache.keys().next().value;
            if (firstKey) this._geoCache.delete(firstKey);
          }
          this._geoCache.set(ip, entry);
          return entry;
        })
        .catch(() => null)
        .finally(() => {
          this._geoInFlight.delete(ip);
        });
      this._geoInFlight.set(ip, pending);
    }

    pending.then((entry) => {
      if (entry && entry.countryCode) {
        this._applyGeoToTargets(entry, opts);
      }
    });
  }

  recordPageVisit(payload = {}, req = null) {
    const ua = String((req && req.headers && req.headers['user-agent']) || payload.userAgent || '');
    if (isBotUserAgent(ua)) {
      this._recordFilteredBot();
      return { filtered: true };
    }
    const { device, browser } = parseUserAgent(ua);
    const platform = normalizePlatform(payload.platform || 'WebGL', ua);
    const referrerHost = extractReferrerHost(payload.referrer || (req && req.headers && req.headers.referer));
    const pagePath = cleanStr(payload.path || payload.page || '/', '/', 80);
    const visitorHash = this._hashVisitor(payload.visitorId, req);

    const day = this._ensureDay();
    const hour = this._ensureHour();
    this.state.totals.pageVisits += 1;
    day.pageVisits += 1;
    hour.pageVisits += 1;

    this._trackVisitor(visitorHash);
    this._incBreakdown('platforms', platform);
    this._incBreakdown('devices', device);
    this._incBreakdown('browsers', browser);
    this._incBreakdown('referrers', referrerHost);
    this._incBreakdown('pages', pagePath);

    const sessionId = cleanStr(payload.sessionId, `vis_${visitorHash}`, 64);
    this.upsertSession(sessionId, {
      visitorHash,
      platform,
      device,
      browser,
      state: cleanStr(payload.state, 'loading', 24),
      version: cleanStr(payload.version, '', 24),
      source: 'web'
    });

    this._resolveGeoAsync(req, { sessionKey: sessionId, countMetric: true });
    this._pushEvent('visit', 'Page Visit', `${referrerHost} • ${device}/${browser}`, { platform });
    this._scheduleFlush();
    return { filtered: false };
  }

  recordHeartbeat(payload = {}, authUser = null, req = null) {
    const ua = String((req && req.headers && req.headers['user-agent']) || payload.userAgent || '');
    if (isBotUserAgent(ua)) {
      this._recordFilteredBot();
      return { filtered: true };
    }
    const { device, browser } = parseUserAgent(ua);
    const platform = normalizePlatform(payload.platform, ua);
    const visitorHash = this._hashVisitor(payload.visitorId, req);

    const userId = (authUser && authUser.userId) || cleanStr(payload.userId, '', 48);
    const sessionKey = userId ? `u:${userId}` : `s:${cleanStr(payload.sessionId, visitorHash, 64)}`;

    // If an anonymous web session just signed in, clean up its duplicate anonymous entry
    const anonKey = payload.sessionId ? `s:${cleanStr(payload.sessionId, '', 64)}` : '';
    if (userId && anonKey && anonKey !== sessionKey) {
      this.activeSessions.delete(anonKey);
    }

    const rawState = cleanStr(payload.state, 'menu', 24).toLowerCase();
    const state = ['in_match', 'match', 'playing'].includes(rawState)
      ? 'in_match'
      : (rawState === 'loading' ? 'loading' : (rawState === 'lobby' ? 'lobby' : 'menu'));

    const isNewSession = !this.activeSessions.has(sessionKey);
    this.upsertSession(sessionKey, {
      userId,
      callsign: (authUser && authUser.callsign) || cleanStr(payload.callsign, userId ? 'Operator' : 'Web Visitor', 32),
      isGuest: authUser ? Boolean(authUser.isGuest) : !userId,
      visitorHash,
      platform,
      device,
      browser,
      state,
      mapId: payload.mapId ? normalizeMapName(payload.mapId) : '',
      mode: cleanStr(payload.mode, '', 32),
      version: cleanStr(payload.version, '', 24),
      source: 'heartbeat'
    });
    this._resolveGeoAsync(req, { sessionKey, userId, countMetric: isNewSession && platform !== 'WebGL' });
    return { filtered: false };
  }

  recordApiActivity(authUser, req = null, hintState = 'menu') {
    if (!authUser || !authUser.userId) return;
    const ua = String((req && req.headers && req.headers['user-agent']) || '');
    if (isBotUserAgent(ua)) return;
    const { device, browser } = parseUserAgent(ua);
    const platform = normalizePlatform('', ua);
    const sessionKey = `u:${authUser.userId}`;
    const existing = this.activeSessions.get(sessionKey);

    this.upsertSession(sessionKey, {
      userId: authUser.userId,
      callsign: authUser.callsign || 'Operator',
      isGuest: Boolean(authUser.isGuest),
      platform: (existing && existing.platform && existing.platform !== 'Unknown') ? existing.platform : platform,
      device: (existing && existing.device) || device,
      browser: (existing && existing.browser) || browser,
      state: (existing && existing.source === 'heartbeat') ? existing.state : hintState,
      mapId: (existing && existing.mapId) || '',
      mode: (existing && existing.mode) || '',
      version: (existing && existing.version) || '',
      source: (existing && existing.source === 'heartbeat') ? 'heartbeat' : 'passive'
    });
    this._resolveGeoAsync(req, { sessionKey, userId: authUser.userId, countMetric: false });
  }

  upsertSession(sessionKey, patch) {
    const now = Date.now();
    const prev = this.activeSessions.get(sessionKey);
    const userGeo = patch.userId && this.state.userGeo ? this.state.userGeo[patch.userId] : null;
    const next = {
      sessionKey,
      startedAt: prev ? prev.startedAt : now,
      lastSeenAt: now,
      userId: patch.userId || (prev && prev.userId) || '',
      callsign: patch.callsign || (prev && prev.callsign) || 'Visitor',
      isGuest: patch.isGuest !== undefined ? Boolean(patch.isGuest) : (prev ? prev.isGuest : true),
      visitorHash: patch.visitorHash || (prev && prev.visitorHash) || '',
      platform: (patch.platform && patch.platform !== 'Unknown') ? patch.platform : ((prev && prev.platform) || 'Unknown'),
      device: patch.device || (prev && prev.device) || 'Desktop',
      browser: patch.browser || (prev && prev.browser) || 'Other',
      country: patch.country || (prev && prev.country) || (userGeo && userGeo.country) || '',
      countryCode: patch.countryCode || (prev && prev.countryCode) || (userGeo && userGeo.countryCode) || '',
      city: patch.city || (prev && prev.city) || (userGeo && userGeo.city) || '',
      state: patch.state || (prev && prev.state) || 'menu',
      mapId: patch.mapId !== undefined ? patch.mapId : ((prev && prev.mapId) || ''),
      mode: patch.mode !== undefined ? patch.mode : ((prev && prev.mode) || ''),
      version: patch.version || (prev && prev.version) || '',
      source: patch.source || (prev && prev.source) || 'heartbeat'
    };
    this.activeSessions.set(sessionKey, next);
    this._pruneStaleSessions();
    this._recordConcurrency(this.activeSessions.size);
  }

  recordClientEvent(payload = {}, authUser = null, req = null) {
    const ua = String((req && req.headers && req.headers['user-agent']) || payload.userAgent || '');
    if (isBotUserAgent(ua)) {
      this._recordFilteredBot();
      return { filtered: true };
    }
    const eventName = cleanStr(payload.event || payload.type, '', 40).toLowerCase();
    const platform = normalizePlatform(payload.platform, ua);
    const day = this._ensureDay();
    const hour = this._ensureHour();
    const callsign = (authUser && authUser.callsign) || cleanStr(payload.callsign, '', 32);
    const userId = (authUser && authUser.userId) || cleanStr(payload.userId, '', 48);

    if (eventName === 'webgl_loaded') {
      this.state.totals.webglLoads += 1;
      day.webglLoads += 1;
      hour.webglLoads += 1;
      this.recordHeartbeat({ ...payload, platform: 'WebGL', state: 'menu' }, authUser, req);
      this._pushEvent('webgl_loaded', 'WebGL Loaded', cleanStr(payload.version || 'Engine ready', 'Engine ready', 80), { platform: 'WebGL', userId, callsign });
      this._scheduleFlush();
      return { filtered: false };
    }

    if (eventName === 'webgl_error') {
      this.state.totals.webglErrors += 1;
      day.webglErrors += 1;
      this._pushEvent('webgl_error', 'WebGL Error', cleanStr(payload.error || payload.detail, 'Load failure', 120), { platform: 'WebGL', userId, callsign });
      this._scheduleFlush();
      return { filtered: false };
    }

    if (eventName === 'match_started') {
      const mapName = normalizeMapName(payload.mapId || payload.mapScene);
      const modeName = cleanStr(payload.mode, 'TeamDeathmatch', 32);
      this.state.totals.matchesStarted += 1;
      day.matchesStarted += 1;
      hour.matchesStarted += 1;
      this._incMapMode('maps', mapName, 'starts');
      this._incMapMode('modes', modeName, 'starts');
      if (platform !== 'Unknown') this._incBreakdown('platforms', platform);
      this.recordHeartbeat({ ...payload, platform, state: 'in_match', mapId: mapName, mode: modeName }, authUser, req);
      this._pushEvent('match_started', 'Match Started', `${modeName} on ${mapName}`, { platform, userId, callsign });
      this._scheduleFlush();
      return { filtered: false };
    }

    if (eventName === 'match_ended') {
      this.recordHeartbeat({ ...payload, platform, state: 'menu', mapId: '', mode: '' }, authUser, req);
    }
    return { filtered: false };
  }

  recordAdminPurge(purgedCount) {
    this._pushEvent('admin', 'Admin Cleanup', `Purged ${purgedCount} empty 0-match guest account(s)`, {});
    this._scheduleFlush();
  }

  recordAuthEvent(kind, user, req = null) {
    const ua = String((req && req.headers && req.headers['user-agent']) || '');
    const platform = normalizePlatform('', ua);
    const day = this._ensureDay();
    if (kind === 'register' || kind === 'google_register' || kind === 'claim') {
      this.state.totals.registrations += 1;
      day.registrations += 1;
      this._pushEvent('register', 'New User Registered', `${user.callsign} (${user.authProvider || 'password'})`, {
        platform,
        userId: user.userId,
        callsign: user.callsign
      });
    } else if (kind === 'guest_created') {
      this.state.totals.guestCreations += 1;
      this._pushEvent('guest', 'New Guest Session', user.callsign, {
        platform,
        userId: user.userId,
        callsign: user.callsign
      });
    } else if (kind === 'login') {
      this.state.totals.logins += 1;
      day.logins += 1;
      this._pushEvent('login', 'User Sign-In', `${user.callsign} (${user.authProvider || 'password'})`, {
        platform,
        userId: user.userId,
        callsign: user.callsign
      });
    }
    this.recordApiActivity(user, req, 'menu');
    this._resolveGeoAsync(req, { sessionKey: `u:${user.userId}`, userId: user.userId, countMetric: kind === 'register' || kind === 'google_register' });
    this._scheduleFlush();
  }

  recordMatchCompleted(user, matchEntry, req = null) {
    const ua = String((req && req.headers && req.headers['user-agent']) || '');
    const platform = normalizePlatform('', ua);
    const mapName = normalizeMapName(matchEntry.mapId);
    const modeName = cleanStr(matchEntry.mode, 'TeamDeathmatch', 32);
    const day = this._ensureDay();
    const hour = this._ensureHour();

    this.state.totals.matchesCompleted += 1;
    day.matchesCompleted += 1;
    hour.matchesCompleted += 1;
    this._incMapMode('maps', mapName, 'completions');
    this._incMapMode('modes', modeName, 'completions');

    this.state.recentMatches.unshift({
      ts: matchEntry.timestamp || new Date().toISOString(),
      matchId: matchEntry.matchId || '',
      userId: user.userId,
      callsign: user.callsign || 'Operator',
      mode: modeName,
      mapId: mapName,
      kills: matchEntry.kills || 0,
      deaths: matchEntry.deaths || 0,
      assists: matchEntry.assists || 0,
      headshots: matchEntry.headshots || 0,
      score: matchEntry.score || 0,
      won: Boolean(matchEntry.won),
      durationSec: matchEntry.durationSec || 0,
      platform
    });
    if (this.state.recentMatches.length > MAX_RECENT_MATCHES) {
      this.state.recentMatches.length = MAX_RECENT_MATCHES;
    }

    this._pushEvent(
      'match_completed',
      'Match Completed',
      `${user.callsign}: ${modeName} (${mapName}) • ${matchEntry.kills}/${matchEntry.deaths} ${matchEntry.won ? 'WIN' : 'LOSS'}`,
      { platform, userId: user.userId, callsign: user.callsign }
    );
    this.recordApiActivity(user, req, 'menu');
    this._resolveGeoAsync(req, { sessionKey: `u:${user.userId}`, userId: user.userId, countMetric: true });
    this._scheduleFlush();
  }

  recordRelayEvent(evt) {
    if (!evt || !evt.type) return;
    if (evt.type === 'room_created') {
      this.state.totals.roomsCreated += 1;
      this._pushEvent('room_created', 'Multiplayer Room', `${evt.callsign} created ${evt.roomCode} (${evt.mode})`, {
        callsign: evt.callsign
      });
      this._scheduleFlush();
    } else if (evt.type === 'mp_match_started') {
      const mapName = normalizeMapName(evt.mapScene);
      const day = this._ensureDay();
      const hour = this._ensureHour();
      this.state.totals.matchesStarted += 1;
      day.matchesStarted += 1;
      hour.matchesStarted += 1;
      this._incMapMode('maps', mapName, 'starts');
      this._incMapMode('modes', evt.mode || 'TeamDeathmatch', 'starts');
      this._pushEvent('mp_match', 'MP Match Launched', `Room ${evt.roomCode} (${evt.playerCount}p) • ${evt.mode} on ${mapName}`, {
        callsign: evt.callsign
      });
      this._scheduleFlush();
    }
  }

  getActivePresence(wsRelay) {
    this._pruneStaleSessions();
    const now = Date.now();
    const merged = [];
    const seenCallsigns = new Set();

    for (const sess of this.activeSessions.values()) {
      merged.push({
        id: sess.sessionKey,
        userId: sess.userId,
        callsign: sess.callsign,
        isGuest: sess.isGuest,
        platform: sess.platform,
        device: sess.device,
        browser: sess.browser,
        country: sess.country || '',
        countryCode: sess.countryCode || '',
        city: sess.city || '',
        state: sess.state,
        mapId: sess.mapId,
        mode: sess.mode,
        roomCode: '',
        version: sess.version,
        source: sess.source,
        lastSeenSecAgo: Math.max(0, Math.round((now - sess.lastSeenAt) / 1000))
      });
      if (sess.callsign) seenCallsigns.add(sess.callsign.toLowerCase());
    }

    const livePeers = wsRelay && typeof wsRelay.listLivePeers === 'function' ? wsRelay.listLivePeers() : [];
    for (const p of livePeers) {
      const match = merged.find((m) => m.callsign && p.callsign && m.callsign.toLowerCase() === p.callsign.toLowerCase());
      if (match) {
        match.roomCode = p.roomCode || match.roomCode;
        if (p.inMatch) match.state = 'in_match';
        else if (p.roomCode && match.state === 'menu') match.state = 'lobby';
        if (p.mapScene && !match.mapId) match.mapId = normalizeMapName(p.mapScene);
        if (p.mode && !match.mode) match.mode = p.mode;
        match.source = match.source === 'heartbeat' ? 'heartbeat+ws' : 'ws';
      } else {
        merged.push({
          id: `ws:${p.peerId}`,
          userId: '',
          callsign: p.callsign || 'MP Operator',
          isGuest: false,
          platform: 'Multiplayer',
          device: 'Desktop',
          browser: 'WebSocket',
          state: p.inMatch ? 'in_match' : (p.roomCode ? 'lobby' : 'menu'),
          mapId: p.mapScene ? normalizeMapName(p.mapScene) : '',
          mode: p.mode || '',
          roomCode: p.roomCode || '',
          version: '',
          source: 'ws',
          lastSeenSecAgo: Math.max(0, Math.round((now - p.lastActivityAt) / 1000))
        });
      }
    }

    this._recordConcurrency(merged.length);

    let inMatchCount = 0;
    let inLobbyCount = 0;
    let loadingCount = 0;
    const byPlatform = {};
    for (const s of merged) {
      if (s.state === 'in_match') inMatchCount++;
      else if (s.state === 'loading') loadingCount++;
      else inLobbyCount++;
      byPlatform[s.platform] = (byPlatform[s.platform] || 0) + 1;
    }

    merged.sort((a, b) => {
      const rank = (st) => (st === 'in_match' ? 0 : st === 'lobby' ? 1 : st === 'menu' ? 2 : 3);
      return rank(a.state) - rank(b.state) || a.lastSeenSecAgo - b.lastSeenSecAgo;
    });

    const wsStats = wsRelay && typeof wsRelay.getStats === 'function'
      ? wsRelay.getStats()
      : { peerCount: 0, roomCount: 0 };

    return {
      totalOnline: merged.length,
      inMatchCount,
      inLobbyCount,
      loadingCount,
      wsPeerCount: wsStats.peerCount || 0,
      activeRoomCount: wsStats.roomCount || 0,
      byPlatform,
      sessions: merged
    };
  }

  buildDashboardSnapshot({ db, wsRelay, startedAt, config }) {
    const now = new Date();
    const nowMs = now.getTime();
    const todayKey = utcDayKey(now);
    const msDay = 24 * 60 * 60 * 1000;

    const users = db.listUsers();
    let registeredUsers = 0;
    let guestUsers = 0;
    let playedAccounts = 0;
    let zeroMatchGuests = 0;
    let googleUsers = 0;
    let passwordUsers = 0;
    let newRegToday = 0;
    let newReg7d = 0;
    let newReg30d = 0;
    let dau = 0;
    let wau = 0;
    let mau = 0;

    let dbTotalMatches = 0;
    let totalKills = 0;
    let totalDeaths = 0;
    let totalHeadshots = 0;
    let totalShotsFired = 0;
    let totalShotsHit = 0;
    let totalCredits = 0;
    let totalDurationSec = 0;

    const regByDay = {};
    const guestByDay = {};
    const retroMatchesByDay = {};
    const retroMaps = {};
    const retroModes = {};
    const retroMatches = [];

    for (const u of users) {
      const isGuest = Boolean(u.isGuest);
      if (isGuest) {
        guestUsers++;
      } else {
        registeredUsers++;
        if (u.googleSub || u.authProvider === 'google') googleUsers++;
        else passwordUsers++;
      }

      const createdMs = Date.parse(u.createdAt || '');
      if (Number.isFinite(createdMs)) {
        const ageMs = nowMs - createdMs;
        const cDay = utcDayKey(new Date(createdMs));
        if (!isGuest) {
          regByDay[cDay] = (regByDay[cDay] || 0) + 1;
          if (cDay === todayKey) newRegToday++;
          if (ageMs <= 7 * msDay) newReg7d++;
          if (ageMs <= 30 * msDay) newReg30d++;
        } else {
          guestByDay[cDay] = (guestByDay[cDay] || 0) + 1;
        }
      }

      const lastMs = Math.max(
        Date.parse(u.lastLoginAt || '') || 0,
        Date.parse(u.updatedAt || '') || 0
      );
      if (lastMs > 0) {
        const activeAge = nowMs - lastMs;
        if (activeAge <= msDay) dau++;
        if (activeAge <= 7 * msDay) wau++;
        if (activeAge <= 30 * msDay) mau++;
      }

      const st = u.stats || {};
      const userMatches = Number(st.matchesPlayed || 0);
      if (userMatches > 0) playedAccounts++;
      if (isGuest && userMatches === 0 && Number(st.kills || 0) === 0 && Number(u.xp || 0) === 0 && !u.username && !u.googleSub && !u.email) {
        zeroMatchGuests++;
      }
      dbTotalMatches += userMatches;
      totalKills += Number(st.kills || 0);
      totalDeaths += Number(st.deaths || 0);
      totalHeadshots += Number(st.headshots || 0);
      totalShotsFired += Number(st.shotsFired || 0);
      totalShotsHit += Number(st.shotsHit || 0);
      totalCredits += Number(u.credits || 0);

      if (Array.isArray(u.matchHistory)) {
        for (const m of u.matchHistory) {
          totalDurationSec += Number(m.durationSec || 0);
          const mMap = normalizeMapName(m.mapId);
          const mMode = cleanStr(m.mode, 'TeamDeathmatch', 32);
          const mTs = Date.parse(m.timestamp || '');
          if (Number.isFinite(mTs)) {
            const mDay = utcDayKey(new Date(mTs));
            retroMatchesByDay[mDay] = (retroMatchesByDay[mDay] || 0) + 1;
          }
          retroMaps[mMap] = (retroMaps[mMap] || 0) + 1;
          retroModes[mMode] = (retroModes[mMode] || 0) + 1;
          retroMatches.push({
            ts: m.timestamp || u.updatedAt || '',
            matchId: m.matchId || '',
            userId: u.userId,
            callsign: u.callsign || 'Operator',
            mode: mMode,
            mapId: mMap,
            kills: m.kills || 0,
            deaths: m.deaths || 0,
            assists: m.assists || 0,
            headshots: m.headshots || 0,
            score: m.score || 0,
            won: Boolean(m.won),
            durationSec: m.durationSec || 0,
            platform: ''
          });
        }
      }
    }

    const presence = this.getActivePresence(wsRelay);
    const rooms = wsRelay && typeof wsRelay.listRooms === 'function' ? wsRelay.listRooms() : [];

    // Build last 14 days time series
    const dailySeries = [];
    let visitsToday = 0;
    let visits7d = 0;
    let uniqueToday = 0;
    let playsToday = 0;
    let plays7d = 0;
    let webglLoadsToday = 0;
    let botsFilteredToday = 0;

    for (let i = 13; i >= 0; i--) {
      const d = new Date(nowMs - i * msDay);
      const key = utcDayKey(d);
      const b = this.state.daily[key] || {};
      const visits = Number(b.pageVisits || 0);
      const unique = Number(b.uniqueVisitors || 0);
      const botsDay = Number(b.botsFiltered || 0);
      const loads = Number(b.webglLoads || 0);
      const starts = Number(b.matchesStarted || 0);
      const completions = Math.max(Number(b.matchesCompleted || 0), retroMatchesByDay[key] || 0);
      const plays = Math.max(starts, completions);
      const regs = Math.max(Number(b.registrations || 0), regByDay[key] || 0);
      const newAccounts = regs + (guestByDay[key] || 0);

      if (i === 0) {
        visitsToday = visits;
        uniqueToday = unique;
        playsToday = plays;
        webglLoadsToday = loads;
        botsFilteredToday = botsDay;
      }
      if (i < 7) {
        visits7d += visits;
        plays7d += plays;
      }

      dailySeries.push({
        date: key,
        label: key.slice(5),
        pageVisits: visits,
        uniqueVisitors: unique,
        webglLoads: loads,
        matchesStarted: starts,
        matchesCompleted: completions,
        plays,
        registrations: regs,
        newAccounts,
        peakConcurrent: Number(b.peakConcurrent || 0)
      });
    }

    // Build last 24 hours series
    const hourlySeries = [];
    for (let i = 23; i >= 0; i--) {
      const d = new Date(nowMs - i * 60 * 60 * 1000);
      const key = utcHourKey(d);
      const b = this.state.hourly[key] || {};
      hourlySeries.push({
        hour: key,
        label: key.slice(11) + ':00',
        pageVisits: Number(b.pageVisits || 0),
        webglLoads: Number(b.webglLoads || 0),
        plays: Math.max(Number(b.matchesStarted || 0), Number(b.matchesCompleted || 0)),
        activePeak: Number(b.activePeak || 0)
      });
    }

    // Merge map & mode breakdowns (live telemetry + historical db matchHistory)
    const mapStats = {};
    for (const [k, v] of Object.entries(retroMaps)) {
      mapStats[k] = { name: k, plays: v, starts: 0, completions: v };
    }
    for (const [k, v] of Object.entries(this.state.breakdowns.maps || {})) {
      const cur = mapStats[k] || { name: k, plays: 0, starts: 0, completions: 0 };
      cur.starts = Math.max(cur.starts, v.starts || 0);
      cur.completions = Math.max(cur.completions, v.completions || 0);
      cur.plays = Math.max(cur.plays, cur.starts, cur.completions);
      mapStats[k] = cur;
    }

    const modeStats = {};
    for (const [k, v] of Object.entries(retroModes)) {
      modeStats[k] = { name: k, plays: v, starts: 0, completions: v };
    }
    for (const [k, v] of Object.entries(this.state.breakdowns.modes || {})) {
      const cur = modeStats[k] || { name: k, plays: 0, starts: 0, completions: 0 };
      cur.starts = Math.max(cur.starts, v.starts || 0);
      cur.completions = Math.max(cur.completions, v.completions || 0);
      cur.plays = Math.max(cur.plays, cur.starts, cur.completions);
      modeStats[k] = cur;
    }

    // Merge recent matches (live + historical deduped by matchId)
    const seenMatchIds = new Set();
    const recentMatches = [];
    for (const m of [...this.state.recentMatches, ...retroMatches]) {
      const dedupeKey = m.matchId || `${m.userId}:${m.ts}`;
      if (seenMatchIds.has(dedupeKey)) continue;
      seenMatchIds.add(dedupeKey);
      recentMatches.push(m);
    }
    recentMatches.sort((a, b) => Date.parse(b.ts || '') - Date.parse(a.ts || ''));

    const totalCompletedPlays = Math.max(dbTotalMatches, this.state.totals.matchesCompleted || 0);
    const totalGamePlays = Math.max(totalCompletedPlays, this.state.totals.matchesStarted || 0);

    const safeFileSize = (p) => {
      try { return fs.statSync(p).size; } catch { return 0; }
    };
    const mem = process.memoryUsage();

    return {
      generatedAt: now.toISOString(),
      kpis: {
        totalAccounts: users.length,
        registeredUsers,
        guestUsers,
        playedAccounts,
        zeroMatchGuests,
        googleUsers,
        passwordUsers,
        newRegToday,
        newReg7d,
        newReg30d,
        dau,
        wau,
        mau,
        activelyPlaying: presence.totalOnline,
        inMatchNow: presence.inMatchCount,
        inLobbyNow: presence.inLobbyCount,
        loadingWebglNow: presence.loadingCount,
        peakConcurrent: Math.max(this.state.totals.peakConcurrent || 0, presence.totalOnline),
        peakConcurrentAt: this.state.totals.peakConcurrentAt || '',
        pageVisitsTotal: this.state.totals.pageVisits || 0,
        pageVisitsToday: visitsToday,
        pageVisits7d: visits7d,
        uniqueVisitorsTotal: this.state.totals.uniqueVisitors || 0,
        uniqueVisitorsToday: uniqueToday,
        botsFilteredTotal: this.state.totals.botsFiltered || 0,
        botsFilteredToday,
        webglLoadsTotal: this.state.totals.webglLoads || 0,
        webglLoadsToday,
        webglErrorsTotal: this.state.totals.webglErrors || 0,
        gamePlaysTotal: totalGamePlays,
        matchesCompletedTotal: totalCompletedPlays,
        matchesStartedTotal: Math.max(this.state.totals.matchesStarted || 0, totalCompletedPlays),
        playsToday,
        plays7d,
        roomsCreatedTotal: this.state.totals.roomsCreated || 0,
        activeRoomsNow: presence.activeRoomCount,
        wsPeersNow: presence.wsPeerCount
      },
      combat: {
        totalKills,
        totalDeaths,
        totalHeadshots,
        headshotRatePct: totalKills > 0 ? Number(((totalHeadshots / totalKills) * 100).toFixed(1)) : 0,
        accuracyPct: totalShotsFired > 0 ? Number(((totalShotsHit / totalShotsFired) * 100).toFixed(1)) : 0,
        totalShotsFired,
        totalCreditsInEconomy: totalCredits,
        totalPlaytimeHours: Number((totalDurationSec / 3600).toFixed(1))
      },
      presence,
      rooms,
      dailySeries,
      hourlySeries,
      breakdowns: {
        maps: Object.values(mapStats).sort((a, b) => b.plays - a.plays).slice(0, 14),
        modes: Object.values(modeStats).sort((a, b) => b.plays - a.plays),
        platforms: Object.entries(this.state.breakdowns.platforms || {})
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count),
        devices: Object.entries(this.state.breakdowns.devices || {})
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count),
        browsers: Object.entries(this.state.breakdowns.browsers || {})
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count),
        referrers: Object.entries(this.state.breakdowns.referrers || {})
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 15),
        countries: Object.entries(this.state.breakdowns.countries || {})
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 20),
        cities: Object.entries(this.state.breakdowns.cities || {})
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 15)
      },
      recentMatches: recentMatches.slice(0, 30),
      recentEvents: this.state.recentEvents.slice(0, 50),
      serverHealth: {
        uptimeSec: Math.floor((nowMs - startedAt) / 1000),
        memoryRssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
        memoryHeapMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
        nodeVersion: process.version,
        dbBytes: safeFileSize(config.dbFile),
        analyticsBytes: safeFileSize(config.analyticsFile),
        apiRequestsSinceBoot: this.apiRequestsTotal
      }
    };
  }

  buildUsersList(db, { search = '', filter = 'all', sort = 'lastActive', limit = 100 } = {}) {
    const q = String(search || '').trim().toLowerCase();
    const activeByUid = new Map();
    this._pruneStaleSessions();
    for (const s of this.activeSessions.values()) {
      if (s.userId) activeByUid.set(s.userId, s);
    }

    let list = db.listUsers().map((u) => {
      const st = u.stats || {};
      const kills = Number(st.kills || 0);
      const deaths = Number(st.deaths || 0);
      const kd = deaths > 0 ? Number((kills / deaths).toFixed(2)) : kills;
      const live = activeByUid.get(u.userId);
      const geo = (live && live.countryCode)
        ? { country: live.country, countryCode: live.countryCode, city: live.city || '' }
        : ((this.state.userGeo && this.state.userGeo[u.userId]) || null);
      const lastActiveAt = live
        ? new Date(live.lastSeenAt).toISOString()
        : (u.lastLoginAt || u.updatedAt || u.createdAt || '');

      return {
        userId: u.userId,
        callsign: u.callsign || 'Operator',
        username: u.username || '',
        email: u.email || '',
        authProvider: u.authProvider || (u.isGuest ? 'guest' : (u.googleSub ? 'google' : 'password')),
        isGuest: Boolean(u.isGuest),
        level: levelForXp(u.xp || 0),
        xp: Number(u.xp || 0),
        credits: Number(u.credits || 0),
        matchesPlayed: Number(st.matchesPlayed || 0),
        wins: Number(st.wins || 0),
        kills,
        deaths,
        headshots: Number(st.headshots || 0),
        kd,
        unlockedWeaponsCount: Array.isArray(u.unlockedWeapons) ? u.unlockedWeapons.length : 0,
        online: Boolean(live),
        onlineState: live ? live.state : '',
        onlinePlatform: live ? live.platform : '',
        country: geo ? geo.country : '',
        countryCode: geo ? geo.countryCode : '',
        city: geo ? geo.city : '',
        createdAt: u.createdAt || '',
        lastActiveAt
      };
    });

    if (filter === 'registered') list = list.filter((u) => !u.isGuest);
    else if (filter === 'played') list = list.filter((u) => u.matchesPlayed > 0);
    else if (filter === 'zero_match_guests') list = list.filter((u) => u.isGuest && u.matchesPlayed === 0);
    else if (filter === 'google') list = list.filter((u) => !u.isGuest && u.authProvider === 'google');
    else if (filter === 'password') list = list.filter((u) => !u.isGuest && u.authProvider === 'password');
    else if (filter === 'guests') list = list.filter((u) => u.isGuest);
    else if (filter === 'online') list = list.filter((u) => u.online);

    if (q) {
      list = list.filter((u) =>
        u.callsign.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.userId.toLowerCase().includes(q) ||
        u.country.toLowerCase().includes(q) ||
        u.city.toLowerCase().includes(q)
      );
    }

    list.sort((a, b) => {
      if (sort === 'level') return b.level - a.level || b.xp - a.xp;
      if (sort === 'matches') return b.matchesPlayed - a.matchesPlayed || b.kills - a.kills;
      if (sort === 'kills') return b.kills - a.kills || b.kd - a.kd;
      if (sort === 'credits') return b.credits - a.credits;
      if (sort === 'newest') return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
      // default: online first, then most recently active
      if (a.online !== b.online) return a.online ? -1 : 1;
      return (Date.parse(b.lastActiveAt) || 0) - (Date.parse(a.lastActiveAt) || 0);
    });

    const totalMatched = list.length;
    const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
    return {
      totalMatched,
      users: list.slice(0, safeLimit)
    };
  }
}

module.exports = { AnalyticsStore, normalizeMapName, normalizePlatform, parseUserAgent, isBotUserAgent };
