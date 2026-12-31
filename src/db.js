'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  WEAPONS,
  SKINS,
  SIGHTS,
  RETICLES,
  getTodayDateKey,
  generateDailyChallenges,
  levelForXp
} = require('./catalog');

class AtomicJsonWalDb {
  constructor(config) {
    this.dbFile = config.dbFile;
    this.walFile = config.walFile;
    this.dataDir = config.dataDir;
    this.starterCredits = config.starterCredits;
    this.state = {
      version: 1,
      users: {},
      usernameIndex: {},
      deviceIndex: {},
      googleIndex: {}
    };
    this._writeQueue = Promise.resolve();
    this._loadAndRecover();
  }

  _loadAndRecover() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    if (fs.existsSync(this.dbFile)) {
      try {
        const raw = fs.readFileSync(this.dbFile, 'utf8');
        if (raw.trim().length > 0) {
          const parsed = JSON.parse(raw);
          this.state = {
            version: parsed.version || 1,
            users: parsed.users || {},
            usernameIndex: parsed.usernameIndex || {},
            deviceIndex: parsed.deviceIndex || {},
            googleIndex: parsed.googleIndex || {}
          };
        }
      } catch (err) {
        throw new Error(`Failed to load database snapshot ${this.dbFile}: ${err.message}`);
      }
    }

    if (fs.existsSync(this.walFile)) {
      const walRaw = fs.readFileSync(this.walFile, 'utf8').trim();
      if (walRaw.length > 0) {
        const lines = walRaw.split('\n');
        let replayed = 0;
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const entry = JSON.parse(line);
            if (entry && entry.op === 'put_user' && entry.user && entry.user.userId) {
              this._applyUserInMemory(entry.user);
              replayed++;
            } else if (entry && entry.op === 'delete_users' && Array.isArray(entry.userIds)) {
              for (const uid of entry.userIds) {
                delete this.state.users[uid];
              }
              this._rebuildIndexesInMemory();
              replayed++;
            }
          } catch {
            // Ignore incomplete trailing WAL line from hard crash
          }
        }
        if (replayed > 0) {
          this._flushSnapshotSync();
        }
      }
      this._truncateWalSync();
    } else if (!fs.existsSync(this.dbFile)) {
      this._flushSnapshotSync();
    }
  }

  _applyUserInMemory(user) {
    this.state.users[user.userId] = user;
    if (user.username) {
      this.state.usernameIndex[user.username] = user.userId;
    }
    if (user.deviceId) {
      this.state.deviceIndex[user.deviceId] = user.userId;
    }
    if (user.googleSub) {
      if (!this.state.googleIndex) this.state.googleIndex = {};
      this.state.googleIndex[user.googleSub] = user.userId;
    }
  }

  _appendWalSync(entry) {
    const line = JSON.stringify(entry) + '\n';
    const fd = fs.openSync(this.walFile, 'a', 0o600);
    try {
      fs.writeSync(fd, line, null, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  }

  _flushSnapshotSync() {
    const tmpFile = `${this.dbFile}.${process.pid}.tmp`;
    const serialized = JSON.stringify(this.state, null, 2);
    const fd = fs.openSync(tmpFile, 'w', 0o600);
    try {
      fs.writeSync(fd, serialized, null, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpFile, this.dbFile);
  }

  _truncateWalSync() {
    const fd = fs.openSync(this.walFile, 'w', 0o600);
    try {
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  }

  runTransaction(fn) {
    const next = this._writeQueue.then(async () => {
      const result = await fn(this);
      return result;
    });
    this._writeQueue = next.catch(() => {});
    return next;
  }

  _rebuildIndexesInMemory() {
    this.state.usernameIndex = {};
    this.state.deviceIndex = {};
    this.state.googleIndex = {};
    for (const u of Object.values(this.state.users)) {
      if (!u || !u.userId) continue;
      if (u.username) this.state.usernameIndex[u.username] = u.userId;
      if (u.deviceId) this.state.deviceIndex[u.deviceId] = u.userId;
      if (u.googleSub) this.state.googleIndex[u.googleSub] = u.userId;
    }
  }

  commitUser(user) {
    user.updatedAt = new Date().toISOString();
    this._appendWalSync({ op: 'put_user', ts: user.updatedAt, user });
    this._applyUserInMemory(user);
    this._flushSnapshotSync();
    this._truncateWalSync();
    return user;
  }

  deleteUsers(predicate) {
    const toRemove = [];
    for (const user of Object.values(this.state.users)) {
      if (user && user.userId && predicate(user)) {
        toRemove.push(user.userId);
      }
    }
    if (toRemove.length === 0) return [];
    this._appendWalSync({ op: 'delete_users', ts: new Date().toISOString(), userIds: toRemove });
    for (const uid of toRemove) {
      delete this.state.users[uid];
    }
    this._rebuildIndexesInMemory();
    this._flushSnapshotSync();
    this._truncateWalSync();
    return toRemove;
  }

  getUserById(userId) {
    return this.state.users[userId] || null;
  }

  getUserByUsername(username) {
    const normalized = String(username || '').trim().toLowerCase();
    const uid = this.state.usernameIndex[normalized];
    return uid ? this.state.users[uid] || null : null;
  }

  getUserByDeviceId(deviceId) {
    if (!deviceId) return null;
    const uid = this.state.deviceIndex[deviceId];
    return uid ? this.state.users[uid] || null : null;
  }

  getUserByGoogleSub(googleSub) {
    if (!googleSub || !this.state.googleIndex) return null;
    const uid = this.state.googleIndex[String(googleSub).trim()];
    return uid ? this.state.users[uid] || null : null;
  }

  listUsers() {
    return Object.values(this.state.users);
  }

  createDefaultUserRecord({ userId, username, passwordHash, callsign, avatarId, isGuest, deviceId, googleSub, email, authProvider }) {
    const now = new Date().toISOString();
    const todayKey = getTodayDateKey();
    const starterWeapons = WEAPONS.filter((w) => w.isStarter).map((w) => w.itemId);
    const starterSkins = SKINS.filter((s) => s.isStarter).map((s) => s.itemId);

    return {
      userId,
      username: username || '',
      passwordHash: passwordHash || '',
      deviceId: deviceId || '',
      googleSub: googleSub || '',
      email: email || '',
      authProvider: authProvider || (isGuest ? 'guest' : (googleSub ? 'google' : 'password')),
      callsign: callsign || 'Operator',
      avatarId: Number.isInteger(avatarId) ? avatarId : 0,
      isGuest: Boolean(isGuest),
      xp: 0,
      level: 1,
      credits: this.starterCredits,
      activeLoadoutIndex: 0,
      equippedOperatorId: 'op_male_01',
      equippedHeadgearId: 'hg_tact_cap',
      equippedVestId: 'vest_patrol',
      equippedClothingId: 'cloth_woodland',
      equippedBootsId: 'boots_combat',
      equippedAccessoryId: 'acc_none',
      unlockedOperatorGear: [],
      stats: {
        kills: 0,
        deaths: 0,
        assists: 0,
        headshots: 0,
        shotsFired: 0,
        shotsHit: 0,
        matchesPlayed: 0,
        wins: 0,
        brWins: 0,
        brTop10: 0,
        ctfCaptures: 0,
        highestWave: 0,
        bestKillstreak: 0,
        totalDamage: 0,
        totalScore: 0
      },
      unlockedWeapons: starterWeapons,
      unlockedSkins: starterSkins,
      unlockedPerks: [],
      unlockedSights: SIGHTS.filter((s) => s.isStarter).map((s) => s.itemId),
      unlockedReticles: RETICLES.map((r) => r.itemId),
      unlockedMuzzles: ['none'],
      unlockedForegrips: ['none'],
      unlockedTacticals: ['none'],
      unlockedMagazines: ['none'],
      unlockedStocks: ['none'],
      weaponUpgrades: starterWeapons.map((wId) => ({
        weaponId: wId,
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
        equippedStockId: 'none'
      })),
      loadouts: [
        {
          slotIndex: 0,
          slotName: 'Assault',
          primaryWeapon: 'Assault Rifle',
          secondaryWeapon: 'Mark 23 Pistol',
          primaryCamo: 'default',
          secondaryCamo: 'default',
          perkId: ''
        },
        {
          slotIndex: 1,
          slotName: 'Recon',
          primaryWeapon: 'Assault Rifle',
          secondaryWeapon: 'Mark 23 Pistol',
          primaryCamo: 'default',
          secondaryCamo: 'default',
          perkId: ''
        },
        {
          slotIndex: 2,
          slotName: 'Heavy',
          primaryWeapon: 'Assault Rifle',
          secondaryWeapon: 'Mark 23 Pistol',
          primaryCamo: 'default',
          secondaryCamo: 'default',
          perkId: ''
        }
      ],
      dailyChallenges: generateDailyChallenges(todayKey),
      matchHistory: [],
      challengesDate: todayKey,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now
    };
  }

  ensureDailyChallengesFresh(user) {
    const todayKey = getTodayDateKey();
    if (user.challengesDate !== todayKey || !Array.isArray(user.dailyChallenges) || user.dailyChallenges.length === 0) {
      user.challengesDate = todayKey;
      user.dailyChallenges = generateDailyChallenges(todayKey);
      return true;
    }
    return false;
  }

  toPublicProfile(user) {
    this.ensureDailyChallengesFresh(user);
    return {
      userId: user.userId,
      username: user.username || '',
      email: user.email || '',
      authProvider: user.authProvider || (user.isGuest ? 'guest' : (user.googleSub ? 'google' : 'password')),
      callsign: user.callsign,
      avatarId: user.avatarId || 0,
      isGuest: Boolean(user.isGuest),
      xp: user.xp,
      level: levelForXp(user.xp),
      credits: user.credits,
      activeLoadoutIndex: user.activeLoadoutIndex || 0,
      equippedOperatorId: user.equippedOperatorId || 'op_male_01',
      equippedHeadgearId: user.equippedHeadgearId || 'hg_tact_cap',
      equippedVestId: user.equippedVestId || 'vest_patrol',
      equippedClothingId: user.equippedClothingId || 'cloth_woodland',
      equippedBootsId: user.equippedBootsId || 'boots_combat',
      equippedAccessoryId: user.equippedAccessoryId || 'acc_none',
      unlockedOperatorGear: Array.isArray(user.unlockedOperatorGear) ? [...user.unlockedOperatorGear] : [],
      stats: { ...user.stats },
      unlockedWeapons: [...user.unlockedWeapons],
      unlockedSkins: [...user.unlockedSkins],
      unlockedPerks: [...user.unlockedPerks],
      unlockedSights: Array.from(new Set([...SIGHTS.filter((s) => s.isStarter).map((s) => s.itemId), ...(Array.isArray(user.unlockedSights) ? user.unlockedSights : [])])),
      unlockedReticles: Array.from(new Set([...RETICLES.map((r) => r.itemId), ...(Array.isArray(user.unlockedReticles) ? user.unlockedReticles : [])])),
      unlockedMuzzles: Array.from(new Set(['none', ...(Array.isArray(user.unlockedMuzzles) ? user.unlockedMuzzles : [])])),
      unlockedForegrips: Array.from(new Set(['none', ...(Array.isArray(user.unlockedForegrips) ? user.unlockedForegrips : [])])),
      unlockedTacticals: Array.from(new Set(['none', ...(Array.isArray(user.unlockedTacticals) ? user.unlockedTacticals : [])])),
      unlockedMagazines: Array.from(new Set(['none', ...(Array.isArray(user.unlockedMagazines) ? user.unlockedMagazines : [])])),
      unlockedStocks: Array.from(new Set(['none', ...(Array.isArray(user.unlockedStocks) ? user.unlockedStocks : [])])),
      weaponUpgrades: user.weaponUpgrades.map((u) => ({
        equippedSightId: 'none',
        equippedReticleId: 'circle_dot',
        equippedReticleColor: 'red',
        ironSightMode: 'upright',
        equippedMuzzleId: 'none',
        equippedForegripId: 'none',
        equippedTacticalId: 'none',
        equippedMagazineId: 'none',
        equippedStockId: 'none',
        ...u
      })),
      loadouts: user.loadouts.map((l) => ({ ...l })),
      dailyChallenges: user.dailyChallenges.map((c) => ({ ...c })),
      matchHistory: user.matchHistory.map((m) => ({ ...m })),
      challengesDate: user.challengesDate,
      updatedAt: user.updatedAt
    };
  }
}

module.exports = { AtomicJsonWalDb };
