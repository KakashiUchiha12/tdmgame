'use strict';

function renderAdminDashboardHtml() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>APEX PROTOCOL // Ops Command Center</title>
<style>
  :root {
    --bg: #080b0e;
    --bg-2: #0e1318;
    --panel: #12181f;
    --panel-2: #172029;
    --border: #24303b;
    --border-bright: #364757;
    --text: #e8e6de;
    --muted: #8b97a3;
    --dim: #5d6a76;
    --amber: #d89b3c;
    --amber-soft: rgba(216, 155, 60, 0.16);
    --red: #d94b43;
    --red-soft: rgba(217, 75, 67, 0.16);
    --green: #34c77b;
    --green-soft: rgba(52, 199, 123, 0.16);
    --cyan: #48a9c8;
    --cyan-soft: rgba(72, 169, 200, 0.16);
    --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    --sans: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: radial-gradient(circle at 18% 0%, #131c24 0%, var(--bg) 52%);
    color: var(--text);
    font-family: var(--sans);
    min-height: 100vh;
    -webkit-font-smoothing: antialiased;
  }
  a { color: var(--cyan); text-decoration: none; }
  .mono { font-family: var(--mono); font-variant-numeric: tabular-nums; }
  .hidden { display: none !important; }

  /* Login Overlay */
  #login-view {
    min-height: 100vh;
    display: grid;
    place-items: center;
    padding: 24px;
  }
  .login-card {
    width: min(420px, 100%);
    background: linear-gradient(180deg, #141b23 0%, #0f141a 100%);
    border: 1px solid var(--border-bright);
    border-top: 3px solid var(--amber);
    padding: 32px 28px;
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
  }
  .brand-kicker {
    font-family: var(--mono);
    font-size: 11px;
    letter-spacing: 2.2px;
    color: var(--amber);
    text-transform: uppercase;
    margin-bottom: 6px;
  }
  .login-card h1 {
    margin: 0 0 8px 0;
    font-size: 22px;
    letter-spacing: 1px;
    text-transform: uppercase;
  }
  .login-card p {
    margin: 0 0 22px 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
  }
  .field-label {
    display: block;
    font-family: var(--mono);
    font-size: 11px;
    letter-spacing: 1.2px;
    text-transform: uppercase;
    color: var(--muted);
    margin-bottom: 6px;
  }
  .input-wrap {
    display: flex;
    gap: 6px;
    margin-bottom: 14px;
  }
  input[type="password"], input[type="text"], select {
    background: var(--bg);
    border: 1px solid var(--border);
    color: var(--text);
    padding: 10px 12px;
    font-size: 14px;
    outline: none;
    transition: border-color 0.15s;
  }
  input:focus, select:focus { border-color: var(--amber); }
  .input-wrap input { flex: 1; font-family: var(--mono); }
  .btn {
    cursor: pointer;
    border: 1px solid var(--border-bright);
    background: var(--panel-2);
    color: var(--text);
    padding: 9px 14px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 1px;
    text-transform: uppercase;
    font-family: var(--mono);
    transition: background 0.15s, border-color 0.15s, color 0.15s;
  }
  .btn:hover { background: #1f2a35; border-color: var(--amber); }
  .btn-primary {
    background: var(--amber);
    border-color: var(--amber);
    color: #0b0e12;
  }
  .btn-primary:hover { background: #e6ac4f; border-color: #e6ac4f; }
  .btn-danger { border-color: rgba(217, 75, 67, 0.5); color: #f08a84; }
  .btn-danger:hover { background: var(--red-soft); border-color: var(--red); }
  .btn-sm { padding: 6px 10px; font-size: 11px; }
  .btn-full { width: 100%; padding: 12px; }
  .login-error {
    margin-top: 12px;
    padding: 10px 12px;
    background: var(--red-soft);
    border-left: 3px solid var(--red);
    color: #ffb8b3;
    font-size: 12.5px;
  }

  /* App Shell */
  #app-view {
    max-width: 1560px;
    margin: 0 auto;
    padding: 18px 20px 44px 20px;
  }
  .topbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 14px 18px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-top: 2px solid var(--amber);
    margin-bottom: 18px;
  }
  .topbar-left { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
  .topbar-title {
    font-size: 17px;
    font-weight: 800;
    letter-spacing: 1.8px;
    text-transform: uppercase;
  }
  .topbar-title span { color: var(--amber); }
  .live-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 4px 10px;
    background: var(--green-soft);
    border: 1px solid rgba(52, 199, 123, 0.45);
    color: var(--green);
    font-family: var(--mono);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 1px;
  }
  .live-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--green);
    box-shadow: 0 0 10px var(--green);
    animation: pulse 1.8s infinite;
  }
  @keyframes pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.45; transform: scale(0.82); }
  }
  .topbar-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .updated-stamp {
    font-family: var(--mono);
    font-size: 11px;
    color: var(--muted);
    margin-right: 4px;
  }

  /* KPI Grid */
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 12px;
    margin-bottom: 18px;
  }
  @media (max-width: 1320px) { .kpi-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
  @media (max-width: 720px) { .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .kpi-card {
    background: var(--panel);
    border: 1px solid var(--border);
    padding: 15px 16px;
    position: relative;
  }
  .kpi-card::before {
    content: "";
    position: absolute;
    left: 0; top: 0; bottom: 0;
    width: 3px;
    background: var(--accent, var(--amber));
  }
  .kpi-label {
    font-family: var(--mono);
    font-size: 10.5px;
    letter-spacing: 1.3px;
    text-transform: uppercase;
    color: var(--muted);
    margin-bottom: 6px;
  }
  .kpi-value {
    font-family: var(--mono);
    font-size: 28px;
    font-weight: 800;
    line-height: 1.1;
    color: var(--text);
  }
  .kpi-sub {
    margin-top: 7px;
    font-size: 11.5px;
    color: var(--muted);
    line-height: 1.45;
  }
  .kpi-sub b { color: var(--text); font-weight: 600; }

  /* Sections & Panels */
  .grid-2 {
    display: grid;
    grid-template-columns: 1.45fr 1fr;
    gap: 14px;
    margin-bottom: 16px;
  }
  .grid-2-eq {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
    margin-bottom: 16px;
  }
  .grid-4 {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 14px;
    margin-bottom: 16px;
  }
  @media (max-width: 1180px) {
    .grid-2, .grid-2-eq { grid-template-columns: 1fr; }
    .grid-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 640px) {
    .grid-4 { grid-template-columns: 1fr; }
  }
  .panel {
    background: var(--panel);
    border: 1px solid var(--border);
    padding: 16px 18px;
    margin-bottom: 16px;
  }
  .grid-2 > .panel, .grid-2-eq > .panel, .grid-4 > .panel { margin-bottom: 0; }
  .panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    margin-bottom: 14px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--border);
  }
  .panel-title {
    font-family: var(--mono);
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 1.5px;
    text-transform: uppercase;
    color: var(--text);
  }
  .panel-meta {
    font-family: var(--mono);
    font-size: 11px;
    color: var(--muted);
  }

  /* Chart Tabs & SVG */
  .tabs { display: flex; gap: 6px; flex-wrap: wrap; }
  .tab {
    cursor: pointer;
    border: 1px solid var(--border);
    background: var(--bg-2);
    color: var(--muted);
    padding: 5px 10px;
    font-family: var(--mono);
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.8px;
  }
  .tab.active {
    background: var(--amber-soft);
    border-color: var(--amber);
    color: var(--amber);
    font-weight: 700;
  }
  .chart-box {
    width: 100%;
    height: 220px;
    position: relative;
  }
  .chart-box svg { width: 100%; height: 100%; display: block; }
  .chart-legend {
    display: flex;
    gap: 14px;
    margin-top: 8px;
    font-family: var(--mono);
    font-size: 11px;
    color: var(--muted);
  }
  .leg-dot {
    display: inline-block;
    width: 9px;
    height: 9px;
    margin-right: 5px;
    vertical-align: middle;
  }

  /* Funnel Strip */
  .funnel-row {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
    margin-bottom: 16px;
  }
  @media (max-width: 820px) { .funnel-row { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .funnel-step {
    background: var(--bg-2);
    border: 1px solid var(--border);
    padding: 12px 14px;
  }
  .funnel-step .step-k {
    font-family: var(--mono);
    font-size: 10px;
    letter-spacing: 1.2px;
    color: var(--muted);
    text-transform: uppercase;
  }
  .funnel-step .step-v {
    font-family: var(--mono);
    font-size: 21px;
    font-weight: 800;
    margin: 4px 0 2px;
  }
  .funnel-step .step-p {
    font-size: 11px;
    color: var(--cyan);
    font-family: var(--mono);
  }

  /* Bar Breakdowns */
  .bar-list { display: flex; flex-direction: column; gap: 9px; }
  .bar-row { display: flex; flex-direction: column; gap: 3px; }
  .bar-top {
    display: flex;
    justify-content: space-between;
    font-size: 12px;
    gap: 8px;
  }
  .bar-name { color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bar-count { font-family: var(--mono); color: var(--muted); flex-shrink: 0; }
  .bar-track {
    height: 6px;
    background: var(--bg);
    border: 1px solid #1c252e;
    overflow: hidden;
  }
  .bar-fill {
    height: 100%;
    background: linear-gradient(90deg, var(--amber), #f0bc68);
  }
  .bar-fill.cyan { background: linear-gradient(90deg, #2d7d99, var(--cyan)); }
  .bar-fill.green { background: linear-gradient(90deg, #1f8f54, var(--green)); }
  .bar-fill.red { background: linear-gradient(90deg, #a6322b, var(--red)); }

  /* Tables */
  .table-wrap { overflow-x: auto; }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12.5px;
  }
  th {
    text-align: left;
    font-family: var(--mono);
    font-size: 10.5px;
    letter-spacing: 1px;
    text-transform: uppercase;
    color: var(--muted);
    padding: 8px 10px;
    border-bottom: 1px solid var(--border);
    white-space: nowrap;
  }
  td {
    padding: 8px 10px;
    border-bottom: 1px solid rgba(36, 48, 59, 0.55);
    vertical-align: middle;
    white-space: nowrap;
  }
  tr:hover td { background: rgba(255, 255, 255, 0.02); }
  .empty-state {
    padding: 20px 10px;
    text-align: center;
    color: var(--dim);
    font-family: var(--mono);
    font-size: 12px;
  }

  /* Badges */
  .badge {
    display: inline-block;
    padding: 2px 7px;
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.8px;
    text-transform: uppercase;
    border: 1px solid var(--border);
    background: var(--bg-2);
    color: var(--muted);
  }
  .badge.green { background: var(--green-soft); border-color: rgba(52, 199, 123, 0.45); color: var(--green); }
  .badge.amber { background: var(--amber-soft); border-color: rgba(216, 155, 60, 0.45); color: var(--amber); }
  .badge.cyan { background: var(--cyan-soft); border-color: rgba(72, 169, 200, 0.45); color: var(--cyan); }
  .badge.red { background: var(--red-soft); border-color: rgba(217, 75, 67, 0.45); color: #f08a84; }

  /* Event Feed */
  .event-feed {
    max-height: 310px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .event-item {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    padding: 7px 10px;
    background: var(--bg-2);
    border-left: 2px solid var(--border-bright);
    font-size: 12px;
  }
  .event-item.register { border-left-color: var(--green); }
  .event-item.match_started, .event-item.mp_match { border-left-color: var(--amber); }
  .event-item.match_completed { border-left-color: var(--cyan); }
  .event-item.webgl_error { border-left-color: var(--red); }
  .event-main { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .event-time { font-family: var(--mono); font-size: 10.5px; color: var(--dim); flex-shrink: 0; }

  /* User Directory Controls */
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
  }
  .toolbar input[type="text"] {
    min-width: 220px;
    flex: 1;
    padding: 7px 11px;
    font-size: 13px;
  }
  .toolbar select { padding: 7px 10px; font-size: 12px; font-family: var(--mono); }

  /* Health Footer */
  .health-strip {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    padding: 12px 16px;
    background: var(--bg-2);
    border: 1px solid var(--border);
    font-family: var(--mono);
    font-size: 11.5px;
    color: var(--muted);
  }
  .health-strip b { color: var(--text); }
</style>
</head>
<body>

<div id="login-view" class="hidden">
  <form class="login-card" id="login-form">
    <div class="brand-kicker">Apex Protocol // Tactical Telemetry</div>
    <h1>Admin Command Center</h1>
    <p>Enter your Admin Access Key to monitor live active players, registered operators, page visits, game plays, and server health.</p>
    <label class="field-label" for="admin-key-input">Admin Access Key</label>
    <div class="input-wrap">
      <input id="admin-key-input" type="password" autocomplete="current-password" placeholder="Enter admin key..." required>
      <button type="button" class="btn btn-sm" id="toggle-key-btn">Show</button>
    </div>
    <button type="submit" class="btn btn-primary btn-full" id="login-submit">Authenticate</button>
    <div id="login-error" class="login-error hidden"></div>
  </form>
</div>

<div id="app-view" class="hidden">
  <header class="topbar">
    <div class="topbar-left">
      <div class="topbar-title">APEX PROTOCOL <span>// OPS</span></div>
      <div class="live-pill"><span class="live-dot"></span><span id="live-pill-text">0 ONLINE</span></div>
    </div>
    <div class="topbar-right">
      <span class="updated-stamp" id="updated-stamp">Syncing...</span>
      <button class="btn btn-sm" id="auto-refresh-btn">Auto: ON (10s)</button>
      <button class="btn btn-sm" id="refresh-btn">Refresh</button>
      <a class="btn btn-sm" href="/api/admin/export" target="_blank" rel="noopener">Export JSON</a>
      <button class="btn btn-sm btn-danger" id="logout-btn">Sign Out</button>
    </div>
  </header>

  <section class="kpi-grid" id="kpi-grid"></section>

  <section class="funnel-row" id="funnel-row"></section>

  <section class="grid-2">
    <div class="panel">
      <div class="panel-head">
        <div class="panel-title">14-Day Trend</div>
        <div class="tabs" id="trend-tabs">
          <button class="tab active" data-metric="visits">Visits</button>
          <button class="tab" data-metric="plays">Game Plays</button>
          <button class="tab" data-metric="registrations">Registrations</button>
          <button class="tab" data-metric="peak">Peak Online</button>
        </div>
      </div>
      <div class="chart-box" id="daily-chart"></div>
      <div class="chart-legend" id="daily-legend"></div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div class="panel-title">Last 24 Hours (UTC)</div>
        <div class="panel-meta">Hourly Visits vs Plays</div>
      </div>
      <div class="chart-box" id="hourly-chart"></div>
      <div class="chart-legend">
        <span><span class="leg-dot" style="background:var(--cyan)"></span>Page Visits</span>
        <span><span class="leg-dot" style="background:var(--amber)"></span>Game Plays</span>
      </div>
    </div>
  </section>

  <section class="grid-2">
    <div class="panel">
      <div class="panel-head">
        <div class="panel-title">Actively Playing Right Now</div>
        <div class="panel-meta" id="live-sessions-meta">0 active</div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Operator</th>
              <th>Status</th>
              <th>Country</th>
              <th>Platform</th>
              <th>Map / Mode</th>
              <th>Room</th>
              <th>Seen</th>
            </tr>
          </thead>
          <tbody id="live-sessions-body"></tbody>
        </table>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div class="panel-title">Live Event Feed</div>
        <div class="panel-meta" id="rooms-meta">0 MP rooms</div>
      </div>
      <div id="mp-rooms-strip" style="margin-bottom:10px;"></div>
      <div class="event-feed" id="event-feed"></div>
    </div>
  </section>

  <section class="grid-2-eq">
    <div class="panel">
      <div class="panel-head">
        <div class="panel-title">Top Countries</div>
        <div class="panel-meta">Live GeoIP (no raw IPs stored)</div>
      </div>
      <div class="bar-list" id="countries-bars"></div>
    </div>
    <div class="panel">
      <div class="panel-head">
        <div class="panel-title">Top Cities</div>
        <div class="panel-meta">Real human traffic</div>
      </div>
      <div class="bar-list" id="cities-bars"></div>
    </div>
  </section>

  <section class="grid-4">
    <div class="panel">
      <div class="panel-head"><div class="panel-title">Top Maps</div></div>
      <div class="bar-list" id="maps-bars"></div>
    </div>
    <div class="panel">
      <div class="panel-head"><div class="panel-title">Game Modes</div></div>
      <div class="bar-list" id="modes-bars"></div>
    </div>
    <div class="panel">
      <div class="panel-head"><div class="panel-title">Platforms &amp; Browsers</div></div>
      <div class="bar-list" id="platforms-bars"></div>
    </div>
    <div class="panel">
      <div class="panel-head"><div class="panel-title">Traffic Referrers</div></div>
      <div class="bar-list" id="referrers-bars"></div>
    </div>
  </section>

  <section class="panel">
    <div class="panel-head">
      <div class="panel-title">Registered &amp; Guest Players Directory</div>
      <div class="panel-meta" id="users-count-meta">0 players</div>
    </div>
    <div class="toolbar">
      <div class="tabs" id="user-filter-tabs">
        <button class="tab active" data-filter="all">All</button>
        <button class="tab" data-filter="played">Played (1+)</button>
        <button class="tab" data-filter="registered">Registered</button>
        <button class="tab" data-filter="google">Google</button>
        <button class="tab" data-filter="password">Password</button>
        <button class="tab" data-filter="guests">Guests</button>
        <button class="tab" data-filter="zero_match_guests">0-Match Guests</button>
        <button class="tab" data-filter="online">Online Now</button>
      </div>
      <input type="text" id="user-search" placeholder="Search callsign, email, country, city...">
      <select id="user-sort">
        <option value="lastActive">Sort: Recently Active</option>
        <option value="newest">Sort: Newest Registered</option>
        <option value="level">Sort: Highest Level</option>
        <option value="matches">Sort: Most Matches</option>
        <option value="kills">Sort: Most Kills</option>
        <option value="credits">Sort: Most Credits</option>
      </select>
      <button class="btn btn-sm btn-danger" id="purge-guests-btn" title="Delete empty 0-match, 0-XP, 0-kill auto-generated guest accounts">Purge 0-Match Guests</button>
    </div>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Operator</th>
            <th>Account / Email</th>
            <th>Location</th>
            <th>Auth</th>
            <th>Lvl</th>
            <th>Matches</th>
            <th>Wins</th>
            <th>K / D</th>
            <th>Credits</th>
            <th>Registered</th>
            <th>Last Active</th>
          </tr>
        </thead>
        <tbody id="users-body"></tbody>
      </table>
    </div>
  </section>

  <section class="panel">
    <div class="panel-head">
      <div class="panel-title">Recent Matches</div>
      <div class="panel-meta" id="recent-matches-meta">Latest 30</div>
    </div>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Time</th>
            <th>Operator</th>
            <th>Mode</th>
            <th>Map</th>
            <th>Result</th>
            <th>K / D / A</th>
            <th>HS</th>
            <th>Score</th>
            <th>Duration</th>
          </tr>
        </thead>
        <tbody id="matches-body"></tbody>
      </table>
    </div>
  </section>

  <footer class="health-strip" id="health-strip"></footer>
</div>

<script>
(function () {
  var state = {
    overview: null,
    trendMetric: 'visits',
    userFilter: 'all',
    userSearch: '',
    userSort: 'lastActive',
    autoRefresh: true,
    timer: null,
    searchDebounce: null
  };

  function $(id) { return document.getElementById(id); }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function countryFlag(code) {
    var c = String(code || '').trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(c)) return '';
    try {
      return String.fromCodePoint(0x1F1E6 + (c.charCodeAt(0) - 65), 0x1F1E6 + (c.charCodeAt(1) - 65));
    } catch (e) { return c; }
  }

  function fmtLoc(country, code, city) {
    if (!code && !country) return '—';
    var flag = countryFlag(code);
    if (city && code) return (flag ? flag + ' ' : '') + city + ', ' + code;
    if (country && code) return (flag ? flag + ' ' : '') + country;
    return (flag ? flag + ' ' : '') + (country || code);
  }

  function fmtNum(n) {
    return Number(n || 0).toLocaleString('en-US');
  }

  function fmtDuration(sec) {
    sec = Math.max(0, Math.round(Number(sec || 0)));
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    if (h > 0) return h + 'h ' + m + 'm';
    if (m > 0) return m + 'm ' + s + 's';
    return s + 's';
  }

  function fmtAgo(iso) {
    if (!iso) return '—';
    var ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return '—';
    var diff = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diff < 60) return diff + 's ago';
    if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
    if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
    return Math.floor(diff / 86400) + 'd ago';
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toISOString().slice(0, 10);
  }

  async function api(url, opts) {
    var res = await fetch(url, Object.assign({ credentials: 'same-origin' }, opts || {}));
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) {
      var err = new Error(data.error || ('HTTP ' + res.status));
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function showLogin(msg) {
    stopAutoRefresh();
    $('app-view').classList.add('hidden');
    $('login-view').classList.remove('hidden');
    if (msg) {
      $('login-error').textContent = msg;
      $('login-error').classList.remove('hidden');
    } else {
      $('login-error').classList.add('hidden');
    }
    setTimeout(function () { $('admin-key-input').focus(); }, 50);
  }

  function showApp() {
    $('login-view').classList.add('hidden');
    $('app-view').classList.remove('hidden');
    refreshAll();
    startAutoRefresh();
  }

  function startAutoRefresh() {
    stopAutoRefresh();
    if (!state.autoRefresh) return;
    state.timer = setInterval(refreshAll, 10000);
  }

  function stopAutoRefresh() {
    if (state.timer) { clearInterval(state.timer); state.timer = null; }
  }

  async function refreshAll() {
    try {
      var ov = await api('/api/admin/overview');
      state.overview = ov;
      renderOverview(ov);
      await loadUsers();
      $('updated-stamp').textContent = 'Updated ' + new Date().toLocaleTimeString();
    } catch (err) {
      if (err && err.status === 401) {
        showLogin('Session expired. Please sign in again.');
      } else {
        $('updated-stamp').textContent = 'Sync error: ' + (err.message || 'failed');
      }
    }
  }

  async function loadUsers() {
    var q = new URLSearchParams({
      search: state.userSearch,
      filter: state.userFilter,
      sort: state.userSort,
      limit: '120'
    });
    var data = await api('/api/admin/users?' + q.toString());
    renderUsers(data);
  }

  function renderOverview(ov) {
    var k = ov.kpis || {};
    var c = ov.combat || {};
    $('live-pill-text').textContent = fmtNum(k.activelyPlaying) + ' ONLINE';

    var loadRate = k.pageVisitsTotal > 0 ? Math.min(100, Math.round((k.webglLoadsTotal / k.pageVisitsTotal) * 100)) : 0;
    var cards = [
      {
        accent: 'var(--green)',
        label: 'Actively Playing',
        value: fmtNum(k.activelyPlaying),
        sub: '<b>' + fmtNum(k.inMatchNow) + '</b> in match · <b>' + fmtNum(k.inLobbyNow) + '</b> menu · Peak <b>' + fmtNum(k.peakConcurrent) + '</b>'
      },
      {
        accent: 'var(--amber)',
        label: 'Registered Users',
        value: fmtNum(k.registeredUsers),
        sub: '<b>' + fmtNum(k.googleUsers) + '</b> Google · <b>' + fmtNum(k.passwordUsers) + '</b> Password · +' + fmtNum(k.newRegToday) + ' today'
      },
      {
        accent: 'var(--cyan)',
        label: 'Page Visits',
        value: fmtNum(k.pageVisitsTotal),
        sub: '<b>' + fmtNum(k.pageVisitsToday) + '</b> today · <b>' + fmtNum(k.uniqueVisitorsTotal) + '</b> unique · ' + fmtNum(k.botsFilteredTotal) + ' bots blocked'
      },
      {
        accent: '#e07a3b',
        label: 'Total Game Plays',
        value: fmtNum(k.gamePlaysTotal),
        sub: '<b>' + fmtNum(k.playsToday) + '</b> today · <b>' + fmtNum(k.matchesCompletedTotal) + '</b> completed · ' + c.totalPlaytimeHours + 'h'
      },
      {
        accent: '#7c8ce6',
        label: 'Real Players (1+ Match)',
        value: fmtNum(k.playedAccounts),
        sub: 'of <b>' + fmtNum(k.totalAccounts) + '</b> accounts · <b>' + fmtNum(k.zeroMatchGuests) + '</b> empty guests · WAU <b>' + fmtNum(k.wau) + '</b>'
      },
      {
        accent: 'var(--red)',
        label: 'Global Combat',
        value: fmtNum(c.totalKills),
        sub: 'Kills · <b>' + (c.headshotRatePct || 0) + '%</b> HS · <b>' + (c.accuracyPct || 0) + '%</b> Acc · WebGL load <b>' + loadRate + '%</b>'
      }
    ];
    $('kpi-grid').innerHTML = cards.map(function (card) {
      return '<div class="kpi-card" style="--accent:' + card.accent + '">' +
        '<div class="kpi-label">' + esc(card.label) + '</div>' +
        '<div class="kpi-value">' + card.value + '</div>' +
        '<div class="kpi-sub">' + card.sub + '</div>' +
      '</div>';
    }).join('');

    var funnelSteps = [
      { k: '1. Page Visits', v: fmtNum(k.pageVisitsTotal), p: fmtNum(k.uniqueVisitorsTotal) + ' unique visitors' },
      { k: '2. WebGL Booted', v: fmtNum(k.webglLoadsTotal), p: loadRate + '% load rate' + (k.webglErrorsTotal > 0 ? ' · ' + k.webglErrorsTotal + ' errors' : '') },
      { k: '3. Matches Started', v: fmtNum(k.matchesStartedTotal), p: fmtNum(k.plays7d) + ' plays last 7d' },
      { k: '4. Matches Completed', v: fmtNum(k.matchesCompletedTotal), p: fmtNum(k.roomsCreatedTotal) + ' MP rooms created' }
    ];
    $('funnel-row').innerHTML = funnelSteps.map(function (s) {
      return '<div class="funnel-step">' +
        '<div class="step-k">' + esc(s.k) + '</div>' +
        '<div class="step-v">' + s.v + '</div>' +
        '<div class="step-p">' + esc(s.p) + '</div>' +
      '</div>';
    }).join('');

    renderDailyChart(ov.dailySeries || []);
    renderHourlyChart(ov.hourlySeries || []);
    renderLivePresence(ov.presence || {}, ov.rooms || []);
    renderEventFeed(ov.recentEvents || []);
    renderBars('countries-bars', (ov.breakdowns && ov.breakdowns.countries) || [], 'count', 'green');
    renderBars('cities-bars', (ov.breakdowns && ov.breakdowns.cities) || [], 'count', 'cyan');
    renderBars('maps-bars', (ov.breakdowns && ov.breakdowns.maps) || [], 'plays', '');
    renderBars('modes-bars', (ov.breakdowns && ov.breakdowns.modes) || [], 'plays', 'cyan');
    var purgeBtn = $('purge-guests-btn');
    if (purgeBtn) {
      var zc = Number(k.zeroMatchGuests || 0);
      purgeBtn.textContent = 'Purge 0-Match Guests (' + fmtNum(zc) + ')';
      purgeBtn.disabled = zc <= 0;
    }

    var platItems = ((ov.breakdowns && ov.breakdowns.platforms) || []).map(function (x) { return { name: x.name, count: x.count }; });
    var brItems = ((ov.breakdowns && ov.breakdowns.browsers) || []).slice(0, 4).map(function (x) { return { name: 'Browser: ' + x.name, count: x.count }; });
    renderBars('platforms-bars', platItems.concat(brItems), 'count', 'green');
    renderBars('referrers-bars', (ov.breakdowns && ov.breakdowns.referrers) || [], 'count', 'cyan');
    renderRecentMatches(ov.recentMatches || []);
    renderHealth(ov.serverHealth || {}, k);
  }

  function renderDailyChart(series) {
    var metric = state.trendMetric;
    var valsA = [], valsB = [], colorA = 'var(--cyan)', colorB = 'var(--amber)', labelA = '', labelB = '';
    if (metric === 'visits') {
      valsA = series.map(function (d) { return d.pageVisits; });
      valsB = series.map(function (d) { return d.uniqueVisitors; });
      colorA = '#48a9c8'; colorB = '#34c77b';
      labelA = 'Page Visits'; labelB = 'Unique Visitors';
    } else if (metric === 'plays') {
      valsA = series.map(function (d) { return d.plays; });
      valsB = series.map(function (d) { return d.matchesCompleted; });
      colorA = '#d89b3c'; colorB = '#48a9c8';
      labelA = 'Game Plays'; labelB = 'Completed';
    } else if (metric === 'registrations') {
      valsA = series.map(function (d) { return d.newAccounts != null ? d.newAccounts : d.registrations; });
      valsB = series.map(function (d) { return d.registrations; });
      colorA = '#7c8ce6'; colorB = '#34c77b';
      labelA = 'New Accounts (All)'; labelB = 'Registered Only';
    } else {
      valsA = series.map(function (d) { return d.peakConcurrent; });
      colorA = '#e07a3b';
      labelA = 'Peak Concurrent Online';
    }

    var maxVal = Math.max(1, Math.max.apply(null, valsA.concat(valsB.length ? valsB : [0])));
    var W = 680, H = 210, padL = 36, padR = 12, padT = 16, padB = 26;
    var cw = W - padL - padR, ch = H - padT - padB;
    var step = cw / Math.max(1, series.length);

    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">';
    for (var g = 0; g <= 4; g++) {
      var gy = padT + (ch * g / 4);
      var gv = Math.round(maxVal * (1 - g / 4));
      svg += '<line x1="' + padL + '" y1="' + gy + '" x2="' + (W - padR) + '" y2="' + gy + '" stroke="#1d2731" stroke-width="1"/>';
      svg += '<text x="' + (padL - 6) + '" y="' + (gy + 3) + '" fill="#6b7a88" font-size="9.5" font-family="monospace" text-anchor="end">' + gv + '</text>';
    }

    var barW = valsB.length ? Math.max(4, step * 0.34) : Math.max(6, step * 0.54);
    for (var i = 0; i < series.length; i++) {
      var cx = padL + i * step + step * 0.5;
      var hA = (valsA[i] / maxVal) * ch;
      var xA = valsB.length ? (cx - barW - 1) : (cx - barW * 0.5);
      svg += '<rect x="' + xA.toFixed(1) + '" y="' + (padT + ch - hA).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(1, hA).toFixed(1) + '" fill="' + colorA + '" opacity="0.9"><title>' + esc(series[i].date + ' · ' + labelA + ': ' + valsA[i]) + '</title></rect>';
      if (valsB.length) {
        var hB = (valsB[i] / maxVal) * ch;
        svg += '<rect x="' + (cx + 1).toFixed(1) + '" y="' + (padT + ch - hB).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(1, hB).toFixed(1) + '" fill="' + colorB + '" opacity="0.85"><title>' + esc(series[i].date + ' · ' + labelB + ': ' + valsB[i]) + '</title></rect>';
      }
      if (i % 2 === 0 || i === series.length - 1) {
        svg += '<text x="' + cx.toFixed(1) + '" y="' + (H - 7) + '" fill="#7e8c99" font-size="9.5" font-family="monospace" text-anchor="middle">' + esc(series[i].label) + '</text>';
      }
    }
    svg += '</svg>';
    $('daily-chart').innerHTML = svg;
    $('daily-legend').innerHTML = '<span><span class="leg-dot" style="background:' + colorA + '"></span>' + esc(labelA) + '</span>' +
      (labelB ? '<span><span class="leg-dot" style="background:' + colorB + '"></span>' + esc(labelB) + '</span>' : '');
  }

  function renderHourlyChart(series) {
    var maxVal = 1;
    series.forEach(function (d) { maxVal = Math.max(maxVal, d.pageVisits, d.plays); });
    var W = 520, H = 210, padL = 32, padR = 10, padT = 16, padB = 26;
    var cw = W - padL - padR, ch = H - padT - padB;
    var step = cw / Math.max(1, series.length);
    var barW = Math.max(3, step * 0.34);

    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">';
    for (var g = 0; g <= 4; g++) {
      var gy = padT + (ch * g / 4);
      var gv = Math.round(maxVal * (1 - g / 4));
      svg += '<line x1="' + padL + '" y1="' + gy + '" x2="' + (W - padR) + '" y2="' + gy + '" stroke="#1d2731" stroke-width="1"/>';
      svg += '<text x="' + (padL - 5) + '" y="' + (gy + 3) + '" fill="#6b7a88" font-size="9" font-family="monospace" text-anchor="end">' + gv + '</text>';
    }
    for (var i = 0; i < series.length; i++) {
      var cx = padL + i * step + step * 0.5;
      var hV = (series[i].pageVisits / maxVal) * ch;
      var hP = (series[i].plays / maxVal) * ch;
      svg += '<rect x="' + (cx - barW - 0.5).toFixed(1) + '" y="' + (padT + ch - hV).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(1, hV).toFixed(1) + '" fill="#48a9c8" opacity="0.88"><title>' + esc(series[i].label + ' UTC · Visits: ' + series[i].pageVisits) + '</title></rect>';
      svg += '<rect x="' + (cx + 0.5).toFixed(1) + '" y="' + (padT + ch - hP).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(1, hP).toFixed(1) + '" fill="#d89b3c" opacity="0.92"><title>' + esc(series[i].label + ' UTC · Plays: ' + series[i].plays) + '</title></rect>';
      if (i % 4 === 0 || i === series.length - 1) {
        svg += '<text x="' + cx.toFixed(1) + '" y="' + (H - 7) + '" fill="#7e8c99" font-size="9" font-family="monospace" text-anchor="middle">' + esc(series[i].label.slice(0, 2) + 'h') + '</text>';
      }
    }
    svg += '</svg>';
    $('hourly-chart').innerHTML = svg;
  }

  function renderLivePresence(presence, rooms) {
    var sessions = presence.sessions || [];
    $('live-sessions-meta').textContent = fmtNum(sessions.length) + ' active (' + fmtNum(presence.inMatchCount || 0) + ' in match)';
    $('rooms-meta').textContent = fmtNum(rooms.length) + ' live MP room' + (rooms.length === 1 ? '' : 's') + ' · ' + fmtNum(presence.wsPeerCount || 0) + ' WS peers';

    if (sessions.length === 0) {
      $('live-sessions-body').innerHTML = '<tr><td colspan="7" class="empty-state">No players currently online. Open the game or WebGL page to see live presence immediately.</td></tr>';
    } else {
      $('live-sessions-body').innerHTML = sessions.map(function (s) {
        var stClass = s.state === 'in_match' ? 'green' : (s.state === 'lobby' ? 'cyan' : (s.state === 'loading' ? 'amber' : ''));
        var stLabel = s.state === 'in_match' ? 'IN MATCH' : (s.state || 'MENU').toUpperCase();
        var mapMode = [s.mode, s.mapId].filter(Boolean).join(' · ') || '—';
        return '<tr>' +
          '<td><b>' + esc(s.callsign) + '</b> ' + (s.isGuest ? '<span class="badge">GUEST</span>' : '<span class="badge amber">REG</span>') + '</td>' +
          '<td><span class="badge ' + stClass + '">' + esc(stLabel) + '</span></td>' +
          '<td>' + esc(fmtLoc(s.country, s.countryCode, s.city)) + '</td>' +
          '<td class="mono">' + esc(s.platform) + '</td>' +
          '<td>' + esc(mapMode) + '</td>' +
          '<td class="mono">' + esc(s.roomCode || '—') + '</td>' +
          '<td class="mono">' + esc(s.lastSeenSecAgo + 's') + '</td>' +
        '</tr>';
      }).join('');
    }

    if (rooms.length === 0) {
      $('mp-rooms-strip').innerHTML = '';
    } else {
      $('mp-rooms-strip').innerHTML = rooms.map(function (r) {
        return '<div class="event-item ' + (r.inMatch ? 'match_started' : '') + '" style="margin-bottom:5px;">' +
          '<div class="event-main"><span class="badge ' + (r.inMatch ? 'green' : 'cyan') + '">' + esc(r.roomCode) + '</span> ' +
          '<b>' + esc(r.hostCallsign) + '</b> · ' + esc(r.mode) + ' (' + esc(r.playerCount + '/' + r.maxPlayers) + ')</div>' +
          '<div class="event-time">' + (r.inMatch ? 'IN MATCH' : 'LOBBY') + '</div>' +
        '</div>';
      }).join('');
    }
  }

  function renderEventFeed(events) {
    if (!events.length) {
      $('event-feed').innerHTML = '<div class="empty-state">Waiting for live events (visits, logins, matches, rooms)...</div>';
      return;
    }
    $('event-feed').innerHTML = events.map(function (e) {
      return '<div class="event-item ' + esc(e.type) + '">' +
        '<div class="event-main"><b>' + esc(e.label) + '</b> ' +
        '<span style="color:var(--muted)">' + esc(e.detail) + '</span></div>' +
        '<div class="event-time">' + esc(fmtAgo(e.ts)) + '</div>' +
      '</div>';
    }).join('');
  }

  function renderBars(containerId, items, key, colorClass) {
    var el = $(containerId);
    if (!items || !items.length) {
      el.innerHTML = '<div class="empty-state">No data yet</div>';
      return;
    }
    var max = Math.max(1, Math.max.apply(null, items.map(function (x) { return Number(x[key] || 0); })));
    el.innerHTML = items.slice(0, 8).map(function (item) {
      var v = Number(item[key] || 0);
      var pct = Math.max(3, Math.round((v / max) * 100));
      return '<div class="bar-row">' +
        '<div class="bar-top"><span class="bar-name">' + esc(item.name) + '</span><span class="bar-count">' + fmtNum(v) + '</span></div>' +
        '<div class="bar-track"><div class="bar-fill ' + colorClass + '" style="width:' + pct + '%"></div></div>' +
      '</div>';
    }).join('');
  }

  function renderUsers(data) {
    var list = data.users || [];
    $('users-count-meta').textContent = fmtNum(data.totalMatched || list.length) + ' matching player' + ((data.totalMatched || 0) === 1 ? '' : 's');
    if (!list.length) {
      $('users-body').innerHTML = '<tr><td colspan="11" class="empty-state">No matching players found.</td></tr>';
      return;
    }
    $('users-body').innerHTML = list.map(function (u) {
      var authBadge = u.isGuest ? '<span class="badge">GUEST</span>'
        : (u.authProvider === 'google' ? '<span class="badge cyan">GOOGLE</span>' : '<span class="badge amber">PASS</span>');
      var acct = u.email || u.username || u.userId;
      var onlineDot = u.online ? '<span class="badge green" style="margin-right:6px">LIVE</span>' : '';
      return '<tr>' +
        '<td>' + onlineDot + '<b>' + esc(u.callsign) + '</b></td>' +
        '<td class="mono" style="color:var(--muted)">' + esc(acct) + '</td>' +
        '<td>' + esc(fmtLoc(u.country, u.countryCode, u.city)) + '</td>' +
        '<td>' + authBadge + '</td>' +
        '<td class="mono">' + fmtNum(u.level) + '</td>' +
        '<td class="mono">' + fmtNum(u.matchesPlayed) + '</td>' +
        '<td class="mono">' + fmtNum(u.wins) + '</td>' +
        '<td class="mono">' + esc(u.kills + '/' + u.deaths + ' (' + u.kd + ')') + '</td>' +
        '<td class="mono" style="color:var(--amber)">$' + fmtNum(u.credits) + '</td>' +
        '<td class="mono" style="color:var(--muted)">' + esc(fmtDate(u.createdAt)) + '</td>' +
        '<td class="mono" style="color:var(--muted)">' + esc(fmtAgo(u.lastActiveAt)) + '</td>' +
      '</tr>';
    }).join('');
  }

  function renderRecentMatches(matches) {
    $('recent-matches-meta').textContent = fmtNum(matches.length) + ' recent';
    if (!matches.length) {
      $('matches-body').innerHTML = '<tr><td colspan="9" class="empty-state">No completed matches recorded yet.</td></tr>';
      return;
    }
    $('matches-body').innerHTML = matches.map(function (m) {
      return '<tr>' +
        '<td class="mono" style="color:var(--muted)">' + esc(fmtAgo(m.ts)) + '</td>' +
        '<td><b>' + esc(m.callsign) + '</b></td>' +
        '<td><span class="badge cyan">' + esc(m.mode) + '</span></td>' +
        '<td>' + esc(m.mapId) + '</td>' +
        '<td><span class="badge ' + (m.won ? 'green' : 'red') + '">' + (m.won ? 'WIN' : 'LOSS') + '</span></td>' +
        '<td class="mono">' + esc(m.kills + ' / ' + m.deaths + ' / ' + (m.assists || 0)) + '</td>' +
        '<td class="mono">' + fmtNum(m.headshots) + '</td>' +
        '<td class="mono">' + fmtNum(m.score) + '</td>' +
        '<td class="mono" style="color:var(--muted)">' + esc(fmtDuration(m.durationSec)) + '</td>' +
      '</tr>';
    }).join('');
  }

  function renderHealth(h, k) {
    var kb = function (b) { return (Number(b || 0) / 1024).toFixed(1) + ' KB'; };
    $('health-strip').innerHTML =
      '<span>UPTIME <b>' + esc(fmtDuration(h.uptimeSec)) + '</b></span>' +
      '<span>RAM RSS <b>' + esc(h.memoryRssMb) + ' MB</b> (Heap ' + esc(h.memoryHeapMb) + ' MB)</span>' +
      '<span>NODE <b>' + esc(h.nodeVersion) + '</b></span>' +
      '<span>DB <b>' + esc(kb(h.dbBytes)) + '</b></span>' +
      '<span>ANALYTICS <b>' + esc(kb(h.analyticsBytes)) + '</b></span>' +
      '<span>API REQS <b>' + fmtNum(h.apiRequestsSinceBoot) + '</b></span>' +
      '<span>BOTS BLOCKED <b>' + fmtNum(k.botsFilteredTotal) + '</b></span>' +
      '<span>WS PEERS <b>' + fmtNum(k.wsPeersNow) + '</b></span>';
  }

  // Event bindings
  $('toggle-key-btn').onclick = function () {
    var inp = $('admin-key-input');
    var show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    this.textContent = show ? 'Hide' : 'Show';
  };

  $('login-form').onsubmit = async function (e) {
    e.preventDefault();
    var btn = $('login-submit');
    btn.disabled = true;
    btn.textContent = 'Verifying...';
    $('login-error').classList.add('hidden');
    try {
      await api('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: $('admin-key-input').value })
      });
      $('admin-key-input').value = '';
      showApp();
    } catch (err) {
      $('login-error').textContent = err.message || 'Authentication failed';
      $('login-error').classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Authenticate';
    }
  };

  $('logout-btn').onclick = async function () {
    try { await api('/api/admin/logout', { method: 'POST' }); } catch {}
    showLogin('');
  };

  $('refresh-btn').onclick = refreshAll;

  $('auto-refresh-btn').onclick = function () {
    state.autoRefresh = !state.autoRefresh;
    this.textContent = state.autoRefresh ? 'Auto: ON (10s)' : 'Auto: OFF';
    if (state.autoRefresh) startAutoRefresh();
    else stopAutoRefresh();
  };

  $('trend-tabs').onclick = function (e) {
    var btn = e.target.closest('.tab');
    if (!btn) return;
    Array.from($('trend-tabs').querySelectorAll('.tab')).forEach(function (t) { t.classList.remove('active'); });
    btn.classList.add('active');
    state.trendMetric = btn.dataset.metric;
    if (state.overview) renderDailyChart(state.overview.dailySeries || []);
  };

  $('user-filter-tabs').onclick = function (e) {
    var btn = e.target.closest('.tab');
    if (!btn) return;
    Array.from($('user-filter-tabs').querySelectorAll('.tab')).forEach(function (t) { t.classList.remove('active'); });
    btn.classList.add('active');
    state.userFilter = btn.dataset.filter;
    loadUsers();
  };

  $('user-search').oninput = function () {
    state.userSearch = this.value;
    clearTimeout(state.searchDebounce);
    state.searchDebounce = setTimeout(loadUsers, 220);
  };

  $('user-sort').onchange = function () {
    state.userSort = this.value;
    loadUsers();
  };

  $('purge-guests-btn').onclick = async function () {
    var btn = this;
    try {
      var preview = await api('/api/admin/users/purge-zero-match-guests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun: true })
      });
      var count = Number(preview.wouldPurgeCount || 0);
      if (count <= 0) {
        alert('No empty 0-match guest accounts to purge.');
        return;
      }
      if (!confirm('Permanently delete ' + count + ' empty guest account(s) with 0 matches, 0 kills, and 0 XP? Registered accounts and anyone who played at least 1 match will NOT be touched.')) {
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Purging...';
      var res = await api('/api/admin/users/purge-zero-match-guests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun: false })
      });
      alert('Purged ' + res.purgedCount + ' empty guest account(s). ' + res.remainingAccounts + ' account(s) remaining.');
      await refreshAll();
    } catch (err) {
      alert('Purge failed: ' + (err.message || 'error'));
    }
  };

  // Boot check
  api('/api/admin/session').then(function (s) {
    if (s && s.authenticated) showApp();
    else showLogin('');
  }).catch(function () {
    showLogin('');
  });
})();
</script>
</body>
</html>`;
}

module.exports = { renderAdminDashboardHtml };
