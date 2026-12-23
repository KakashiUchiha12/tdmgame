# FPS Arena Backend Service

Zero-dependency **Node.js v20** HTTP REST API with transactional atomic **JSON + WAL (`db.wal.jsonl` -> `db.json`)** persistence under `backend/data/`.

## Features
- **Auth**: Salted PBKDF2 (`100,000` iterations, SHA-256) password hashing + HMAC-SHA256 JWT tokens (`HS256`), plus instant guest profiles with optional guest-to-registered claim/upgrade.
- **Profile & Loadouts**: Career combat stats (`kills`, `deaths`, `assists`, `headshots`, `shotsFired`, `shotsHit`, `matchesPlayed`, `wins`, `brWins`, `brTop10`, `ctfCaptures`, `highestWave`, `bestKillstreak`), 3 loadout slots, callsign, and avatar selection.
- **Shop & 5-Tier Weapon Upgrades**:
  - **7 Weapons**: `Assault Rifle` (free), `Mark 23 Pistol` (free), `Scorpion SMG`, `Pump Shotgun`, `AK-47`, `Sniper Rifle`, `Heavy Launcher`
  - **5 Camos**: `default`, `desert_tan`, `urban_camo`, `crimson_carbon`, `gold_plated`
  - **4 Perks**: `juggernaut_vest`, `scavenger`, `marathon`, `hardline`
  - **5 Upgrade Stats (Tiers 0..5)**: `damage`, `mag`, `reload`, `recoil`, `ads`
- **Match Reporting, Daily Challenges & Leaderboards**: Bounds-validated match ingestion, authoritative XP/Credits & rank-level curve, UTC daily challenge rotation & claiming, match history (latest 25), and Top-50 global leaderboard (`?sort=kills|wins|kd`).
- **CORS**: Permissive cross-origin headers preconfigured for Unity WebGL, Standalone, and Mobile clients.

## Quick Start

```bash
cd backend
./start.sh
# Or override port/data dir:
PORT=4800 DATA_DIR=./data node src/server.js
```

## Automated Tests

```bash
cd backend
node test_api.js
```

## REST Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | No | Health check |
| `POST` | `/api/auth/register` | Optional Guest JWT | Register account (or upgrade guest) |
| `POST` | `/api/auth/login` | No | Login with username & password |
| `POST` | `/api/auth/guest` | No | Create/resume guest session |
| `POST` | `/api/auth/claim` | Bearer | Upgrade authenticated guest to registered user |
| `GET` | `/api/profile` | Bearer | Fetch profile, stats, unlocks, upgrades, challenges, history |
| `PUT` | `/api/profile` | Bearer | Update callsign / avatarId |
| `PUT` | `/api/loadouts` | Bearer | Save active loadout slot(s) |
| `GET` | `/api/shop/catalog` | No | Full catalog of weapons, skins, perks, upgrade costs |
| `POST` | `/api/shop/purchase` | Bearer | Unlock weapon, skin, or perk |
| `POST` | `/api/shop/upgrade` | Bearer | Upgrade weapon stat (`damage`, `mag`, `reload`, `recoil`, `ads`) |
| `POST` | `/api/shop/equip` | Bearer | Equip weapon, skin/camo, or perk |
| `POST` | `/api/matches/report` | Bearer | Report match stats, award XP & Credits, update challenges |
| `POST` | `/api/challenges/claim` | Bearer | Claim completed daily challenge reward |
| `GET` | `/api/leaderboard?sort=kills\|wins\|kd` | No | Top 50 leaderboard |
