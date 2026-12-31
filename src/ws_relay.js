'use strict';

const crypto = require('node:crypto');
const { URL } = require('node:url');

const WS_MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_FRAME_BYTES = 1024 * 1024; // 1 MiB safety limit per frame/message
const HEARTBEAT_INTERVAL_MS = 25000;
const HEARTBEAT_TIMEOUT_MS = 70000;
const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const MODE_MAP = {
  0: 'WaveSurvival',
  1: 'TeamDeathmatch',
  2: 'BattleRoyale',
  3: 'CaptureTheFlag',
  4: 'FreeForAll',
  wavesurvival: 'WaveSurvival',
  wave_survival: 'WaveSurvival',
  'wave survival': 'WaveSurvival',
  'wave survival co-op': 'WaveSurvival',
  teamdeathmatch: 'TeamDeathmatch',
  team_deathmatch: 'TeamDeathmatch',
  'team deathmatch': 'TeamDeathmatch',
  tdm: 'TeamDeathmatch',
  battleroyale: 'BattleRoyale',
  battle_royale: 'BattleRoyale',
  'battle royale': 'BattleRoyale',
  br: 'BattleRoyale',
  capturetheflag: 'CaptureTheFlag',
  capture_the_flag: 'CaptureTheFlag',
  'capture the flag': 'CaptureTheFlag',
  ctf: 'CaptureTheFlag',
  freeforall: 'FreeForAll',
  free_for_all: 'FreeForAll',
  'free-for-all': 'FreeForAll',
  'free for all': 'FreeForAll',
  ffa: 'FreeForAll'
};

const DIFFICULTY_MAP = {
  0: 'Recruit',
  1: 'Regular',
  2: 'Hardened',
  3: 'Veteran',
  recruit: 'Recruit',
  regular: 'Regular',
  hardened: 'Hardened',
  veteran: 'Veteran'
};

function sanitizeText(raw, fallback, maxLen) {
  const cleaned = String(raw ?? '').replace(/[\r\n\t]+/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

function normalizeMode(raw, fallback = 'WaveSurvival') {
  if (typeof raw === 'number' && Number.isInteger(raw) && MODE_MAP[raw]) {
    return MODE_MAP[raw];
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed) && MODE_MAP[Number(trimmed)]) {
      return MODE_MAP[Number(trimmed)];
    }
    const mapped = MODE_MAP[trimmed.toLowerCase()];
    if (mapped) return mapped;
  }
  return fallback;
}

function normalizeDifficulty(raw, fallback = 'Regular') {
  if (typeof raw === 'number' && Number.isInteger(raw) && DIFFICULTY_MAP[raw]) {
    return DIFFICULTY_MAP[raw];
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed) && DIFFICULTY_MAP[Number(trimmed)]) {
      return DIFFICULTY_MAP[Number(trimmed)];
    }
    const mapped = DIFFICULTY_MAP[trimmed.toLowerCase()];
    if (mapped) return mapped;
  }
  return fallback;
}

function clampInt(val, min, max, fallback) {
  if (val === undefined || val === null || val === '') return fallback;
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function finiteNumber(val, fallback) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function isSoloMode(mode) {
  return mode === 'FreeForAll' || mode === 'BattleRoyale';
}

function isTeamBasedMode(mode) {
  return mode === 'TeamDeathmatch' || mode === 'CaptureTheFlag';
}

function encodeWsFrame(opcode, payloadInput) {
  const payload = Buffer.isBuffer(payloadInput)
    ? payloadInput
    : Buffer.from(payloadInput || '', 'utf8');
  const len = payload.length;

  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len <= 0xffff) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  return Buffer.concat([header, payload]);
}

function writeHttpReject(socket, statusCode, statusText, extraHeaders = '') {
  if (!socket.writable) {
    socket.destroy();
    return;
  }
  socket.end(
    `HTTP/1.1 ${statusCode} ${statusText}\r\n` +
    `Connection: close\r\n` +
    `${extraHeaders}` +
    `\r\n`
  );
}

function createMemberState(peerId, callsign, team, isHost, inMatch) {
  return {
    peerId,
    callsign,
    team,
    isHost,
    inMatch,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    speed: 0,
    weapon: 'Assault Rifle',
    aim: false,
    slide: false,
    crouch: false,
    hp: 200,
    maxHp: 200,
    armor: 0,
    kills: 0,
    deaths: 0,
    score: 0,
    dead: false
  };
}

function cloneMember(m) {
  return {
    peerId: m.peerId,
    callsign: m.callsign,
    team: m.team,
    isHost: Boolean(m.isHost),
    inMatch: Boolean(m.inMatch),
    x: m.x,
    y: m.y,
    z: m.z,
    yaw: m.yaw,
    pitch: m.pitch,
    speed: m.speed,
    weapon: m.weapon,
    aim: Boolean(m.aim),
    slide: Boolean(m.slide),
    crouch: Boolean(m.crouch),
    hp: m.hp,
    maxHp: m.maxHp,
    armor: m.armor,
    kills: m.kills,
    deaths: m.deaths,
    score: m.score,
    dead: Boolean(m.dead)
  };
}

function toRoomSummary(room) {
  return {
    roomCode: room.roomCode,
    roomName: room.roomName,
    hostCallsign: room.hostCallsign,
    mode: room.mode,
    mapScene: room.mapScene,
    botCount: room.botCount,
    difficulty: room.difficulty,
    playerCount: room.members.length,
    maxPlayers: room.maxPlayers,
    inMatch: Boolean(room.inMatch)
  };
}

function createWsRelay(options = {}) {
  const maxFrameBytes = options.maxFrameBytes || MAX_FRAME_BYTES;
  const onEvent = typeof options.onEvent === 'function' ? options.onEvent : null;
  const peers = new Map(); // peerId -> peer
  const rooms = new Map(); // roomCode -> room

  const heartbeatTimer = setInterval(() => {
    const now = Date.now();
    for (const peer of peers.values()) {
      if (peer.closed) continue;
      if (now - peer.lastActivityAt > HEARTBEAT_TIMEOUT_MS) {
        closePeerSocket(peer, 1001, 'Heartbeat timeout');
        continue;
      }
      sendFrame(peer, 0x9, Buffer.alloc(0));
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeatTimer.unref();

  function generatePeerId() {
    let id;
    do {
      id = `p_${crypto.randomBytes(4).toString('hex')}`;
    } while (peers.has(id));
    return id;
  }

  function generateRoomCode() {
    for (let attempt = 0; attempt < 64; attempt++) {
      const bytes = crypto.randomBytes(6);
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += ROOM_CODE_CHARS[bytes[i] % ROOM_CODE_CHARS.length];
      }
      if (!rooms.has(code)) return code;
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase();
  }

  function sendFrame(peer, opcode, payloadBuf) {
    if (!peer || peer.closed || !peer.socket.writable) return false;
    try {
      const frame = encodeWsFrame(opcode, payloadBuf);
      peer.socket.write(frame);
      return true;
    } catch {
      cleanupPeer(peer);
      return false;
    }
  }

  function sendJson(peer, payloadObj) {
    if (!peer || peer.closed || !peer.socket.writable) return false;
    return sendFrame(peer, 0x1, Buffer.from(JSON.stringify(payloadObj), 'utf8'));
  }

  function sendError(peer, message, code = 'RELAY_ERROR') {
    sendJson(peer, { type: 'error', code, message });
  }

  function broadcastRoom(room, payloadObj, excludePeerId = null) {
    const frame = encodeWsFrame(0x1, Buffer.from(JSON.stringify(payloadObj), 'utf8'));
    for (const member of room.members) {
      if (excludePeerId && member.peerId === excludePeerId) continue;
      const targetPeer = peers.get(member.peerId);
      if (!targetPeer || targetPeer.closed || !targetPeer.socket.writable) continue;
      try {
        targetPeer.socket.write(frame);
      } catch {
        cleanupPeer(targetPeer);
      }
    }
  }

  function broadcastTeam(room, senderMember, payloadObj, excludePeerId = null) {
    if (!room || !senderMember || isSoloMode(room.mode)) return;
    const senderTeam = senderMember.team || 'Blue';
    const frame = encodeWsFrame(0x1, Buffer.from(JSON.stringify(payloadObj), 'utf8'));
    for (const member of room.members) {
      if (excludePeerId && member.peerId === excludePeerId) continue;
      const sameTeam = room.mode === 'WaveSurvival' || member.team === senderTeam;
      if (!sameTeam) continue;
      const targetPeer = peers.get(member.peerId);
      if (!targetPeer || targetPeer.closed || !targetPeer.socket.writable) continue;
      try {
        targetPeer.socket.write(frame);
      } catch {
        cleanupPeer(targetPeer);
      }
    }
  }

  function closePeerSocket(peer, code = 1000, reason = '') {
    if (!peer || peer.closeSent) {
      if (peer && !peer.socket.destroyed) peer.socket.destroy();
      cleanupPeer(peer);
      return;
    }
    peer.closeSent = true;
    const reasonBuf = reason ? Buffer.from(String(reason).slice(0, 120), 'utf8') : Buffer.alloc(0);
    const payload = Buffer.allocUnsafe(2 + reasonBuf.length);
    payload.writeUInt16BE(code, 0);
    if (reasonBuf.length > 0) reasonBuf.copy(payload, 2);
    if (peer.socket.writable) {
      try {
        peer.socket.write(encodeWsFrame(0x8, payload));
        peer.socket.end();
      } catch {
        peer.socket.destroy();
      }
    } else if (!peer.socket.destroyed) {
      peer.socket.destroy();
    }
    cleanupPeer(peer);
  }

  function assignJoinTeam(room, requestedTeam, balancedRequested) {
    if (isSoloMode(room.mode)) return 'Solo';
    if (isTeamBasedMode(room.mode)) {
      if (requestedTeam === 'Blue' || requestedTeam === 'Red') {
        return requestedTeam;
      }
      if (balancedRequested || room.balanceTeams) {
        let blueCount = 0;
        let redCount = 0;
        for (const m of room.members) {
          if (m.team === 'Red') redCount++;
          else blueCount++;
        }
        return blueCount <= redCount ? 'Blue' : 'Red';
      }
    }
    return 'Blue';
  }

  function removePeerFromCurrentRoom(peer) {
    if (!peer || !peer.roomCode) return;
    const code = peer.roomCode;
    peer.roomCode = null;
    const room = rooms.get(code);
    if (!room) return;

    const idx = room.members.findIndex((m) => m.peerId === peer.peerId);
    if (idx !== -1) {
      room.members.splice(idx, 1);
    }

    if (room.members.length === 0) {
      rooms.delete(code);
      return;
    }

    if (room.hostPeerId === peer.peerId) {
      const nextHost = room.members[0];
      nextHost.isHost = true;
      room.hostPeerId = nextHost.peerId;
      room.hostCallsign = nextHost.callsign;
    }

    const summary = toRoomSummary(room);
    const members = room.members.map(cloneMember);

    broadcastRoom(room, {
      type: 'peer_left',
      peerId: peer.peerId,
      newHostPeerId: room.hostPeerId
    });
    broadcastRoom(room, {
      type: 'room_updated',
      room: summary,
      members
    });
  }

  function cleanupPeer(peer) {
    if (!peer || peer.cleanedUp) return;
    peer.cleanedUp = true;
    peer.closed = true;
    removePeerFromCurrentRoom(peer);
    peers.delete(peer.peerId);
  }

  function getPeerRoom(peer, requireHost = false) {
    if (!peer.roomCode) {
      sendError(peer, 'Not currently in a room', 'NOT_IN_ROOM');
      return null;
    }
    const room = rooms.get(peer.roomCode);
    if (!room) {
      peer.roomCode = null;
      sendError(peer, 'Room no longer exists', 'ROOM_NOT_FOUND');
      return null;
    }
    if (requireHost && room.hostPeerId !== peer.peerId) {
      sendError(peer, 'Only the room host may perform this action', 'HOST_ONLY');
      return null;
    }
    return room;
  }

  function handleMessage(peer, rawText) {
    let msg;
    try {
      msg = JSON.parse(rawText);
    } catch {
      sendError(peer, 'Malformed JSON message', 'INVALID_JSON');
      return;
    }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
      sendError(peer, 'Message must be a JSON object', 'INVALID_MESSAGE');
      return;
    }

    const type = String(msg.type || '').trim();
    if (!type) {
      sendError(peer, 'Missing message type', 'MISSING_TYPE');
      return;
    }

    switch (type) {
      case 'ping': {
        sendJson(peer, { type: 'pong' });
        return;
      }

      case 'list_rooms': {
        sendJson(peer, {
          type: 'room_list',
          rooms: listRooms()
        });
        return;
      }

      case 'create_room': {
        removePeerFromCurrentRoom(peer);

        const callsign = sanitizeText(msg.callsign, 'Host', 24);
        const mode = normalizeMode(msg.mode, 'WaveSurvival');
        const mapScene = sanitizeText(msg.mapScene, 'WastelandI95Scene', 64);
        const roomName = sanitizeText(msg.roomName, `${callsign}'s Squad`, 32);
        const botCount = clampInt(msg.botCount, 0, 50, 12);
        const difficulty = normalizeDifficulty(msg.difficulty, 'Regular');
        const maxPlayers = clampInt(msg.maxPlayers, 1, 50, 8);
        const roomCode = generateRoomCode();
        const team = isSoloMode(mode) ? 'Solo' : 'Blue';

        const member = createMemberState(peer.peerId, callsign, team, true, false);
        const room = {
          roomCode,
          roomName,
          hostPeerId: peer.peerId,
          hostCallsign: callsign,
          mode,
          mapScene,
          botCount,
          difficulty,
          maxPlayers,
          balanceTeams: Boolean(msg.balanced || msg.balanceTeams),
          inMatch: false,
          members: [member]
        };

        rooms.set(roomCode, room);
        peer.roomCode = roomCode;
        peer.member = member;
        if (onEvent) {
          onEvent({ type: 'room_created', roomCode, callsign, mode, mapScene });
        }

        sendJson(peer, {
          type: 'room_joined',
          room: toRoomSummary(room),
          yourPeerId: peer.peerId,
          isHost: true,
          members: room.members.map(cloneMember)
        });
        return;
      }

      case 'join_room': {
        const roomCode = sanitizeText(msg.roomCode, '', 12).toUpperCase();
        if (!roomCode) {
          sendError(peer, 'roomCode is required', 'MISSING_ROOM_CODE');
          return;
        }
        const room = rooms.get(roomCode);
        if (!room) {
          sendError(peer, `Room '${roomCode}' not found`, 'ROOM_NOT_FOUND');
          return;
        }

        const existingMember = room.members.find((m) => m.peerId === peer.peerId);
        if (existingMember) {
          if (msg.callsign) {
            existingMember.callsign = sanitizeText(msg.callsign, existingMember.callsign, 24);
            if (room.hostPeerId === peer.peerId) {
              room.hostCallsign = existingMember.callsign;
            }
          }
          sendJson(peer, {
            type: 'room_joined',
            room: toRoomSummary(room),
            yourPeerId: peer.peerId,
            isHost: room.hostPeerId === peer.peerId,
            members: room.members.map(cloneMember)
          });
          return;
        }

        if (room.members.length >= room.maxPlayers) {
          sendError(peer, `Room '${roomCode}' is full`, 'ROOM_FULL');
          return;
        }

        removePeerFromCurrentRoom(peer);

        const callsign = sanitizeText(msg.callsign, `Operator-${peer.peerId.slice(-4).toUpperCase()}`, 24);
        const requestedTeam = typeof msg.team === 'string' ? msg.team.trim() : '';
        const balancedRequested = Boolean(msg.balanced || msg.balanceTeams);
        const team = assignJoinTeam(room, requestedTeam, balancedRequested);

        const member = createMemberState(peer.peerId, callsign, team, false, room.inMatch);
        room.members.push(member);
        peer.roomCode = roomCode;
        peer.member = member;

        const summary = toRoomSummary(room);
        const members = room.members.map(cloneMember);

        sendJson(peer, {
          type: 'room_joined',
          room: summary,
          yourPeerId: peer.peerId,
          isHost: false,
          members
        });

        broadcastRoom(room, {
          type: 'room_updated',
          room: summary,
          members
        });

        // If the match is already in progress, immediately pull the late-joiner into the match
        if (room.inMatch) {
          sendJson(peer, {
            type: 'match_started',
            room: summary,
            members
          });
        }
        return;
      }

      case 'leave_room': {
        removePeerFromCurrentRoom(peer);
        peer.member = null;
        return;
      }

      case 'update_room_config': {
        const room = getPeerRoom(peer, true);
        if (!room) return;

        if (msg.roomName !== undefined) {
          room.roomName = sanitizeText(msg.roomName, room.roomName, 32);
        }
        if (msg.mode !== undefined) {
          const nextMode = normalizeMode(msg.mode, room.mode);
          if (nextMode !== room.mode) {
            room.mode = nextMode;
            for (const m of room.members) {
              if (isSoloMode(nextMode)) {
                m.team = 'Solo';
              } else if (nextMode === 'WaveSurvival' || m.team === 'Solo') {
                m.team = 'Blue';
              }
            }
          }
        }
        if (msg.mapScene !== undefined) {
          room.mapScene = sanitizeText(msg.mapScene, room.mapScene, 64);
        }
        if (msg.botCount !== undefined) {
          room.botCount = clampInt(msg.botCount, 0, 50, room.botCount);
        }
        if (msg.difficulty !== undefined) {
          room.difficulty = normalizeDifficulty(msg.difficulty, room.difficulty);
        }
        if (msg.maxPlayers !== undefined) {
          room.maxPlayers = clampInt(msg.maxPlayers, Math.max(1, room.members.length), 50, room.maxPlayers);
        }

        broadcastRoom(room, {
          type: 'room_updated',
          room: toRoomSummary(room),
          members: room.members.map(cloneMember)
        });
        return;
      }

      case 'switch_team': {
        const room = getPeerRoom(peer, false);
        if (!room || !peer.member) return;
        if (isTeamBasedMode(room.mode)) {
          const reqTeam = typeof msg.team === 'string' ? msg.team.trim() : '';
          if (reqTeam === 'Blue' || reqTeam === 'Red') {
            peer.member.team = reqTeam;
          } else {
            peer.member.team = peer.member.team === 'Red' ? 'Blue' : 'Red';
          }
          broadcastRoom(room, {
            type: 'room_updated',
            room: toRoomSummary(room),
            members: room.members.map(cloneMember)
          });
        }
        return;
      }

      case 'start_match': {
        const room = getPeerRoom(peer, true);
        if (!room) return;

        if (msg.mode !== undefined) {
          room.mode = normalizeMode(msg.mode, room.mode);
        }
        if (msg.mapScene !== undefined) {
          room.mapScene = sanitizeText(msg.mapScene, room.mapScene, 64);
        }
        if (msg.botCount !== undefined) {
          room.botCount = clampInt(msg.botCount, 0, 50, room.botCount);
        }
        if (msg.difficulty !== undefined) {
          room.difficulty = normalizeDifficulty(msg.difficulty, room.difficulty);
        }

        room.inMatch = true;
        for (const m of room.members) {
          m.inMatch = true;
          m.dead = false;
          m.hp = m.maxHp || 200;
          m.armor = 0;
          m.kills = 0;
          m.deaths = 0;
          m.score = 0;
          if (isSoloMode(room.mode)) m.team = 'Solo';
          else if (room.mode === 'WaveSurvival' || m.team === 'Solo') m.team = 'Blue';
        }

        broadcastRoom(room, {
          type: 'match_started',
          room: toRoomSummary(room),
          members: room.members.map(cloneMember)
        });
        if (onEvent) {
          onEvent({
            type: 'mp_match_started',
            roomCode: room.roomCode,
            callsign: room.hostCallsign,
            mode: room.mode,
            mapScene: room.mapScene,
            playerCount: room.members.length
          });
        }
        return;
      }

      case 'player_state': {
        const room = getPeerRoom(peer, false);
        if (!room || !peer.member) return;

        const m = peer.member;
        if (msg.callsign !== undefined) {
          m.callsign = sanitizeText(msg.callsign, m.callsign, 24);
          if (room.hostPeerId === peer.peerId) {
            room.hostCallsign = m.callsign;
          }
        }
        m.x = finiteNumber(msg.x, m.x);
        m.y = finiteNumber(msg.y, m.y);
        m.z = finiteNumber(msg.z, m.z);
        m.yaw = finiteNumber(msg.yaw, m.yaw);
        m.pitch = finiteNumber(msg.pitch, m.pitch);
        m.speed = finiteNumber(msg.speed, m.speed);
        if (msg.weapon !== undefined) {
          m.weapon = sanitizeText(msg.weapon, m.weapon, 48);
        }
        if (msg.aim !== undefined) m.aim = Boolean(msg.aim);
        if (msg.slide !== undefined) m.slide = Boolean(msg.slide);
        if (msg.crouch !== undefined) m.crouch = Boolean(msg.crouch);
        m.hp = finiteNumber(msg.hp, m.hp);
        m.maxHp = finiteNumber(msg.maxHp, m.maxHp);
        m.armor = finiteNumber(msg.armor, m.armor);
        m.kills = clampInt(msg.kills, 0, 100000, m.kills);
        m.deaths = clampInt(msg.deaths, 0, 100000, m.deaths);
        m.score = clampInt(msg.score, -100000, 10000000, m.score);
        if (msg.dead !== undefined) m.dead = Boolean(msg.dead);

        broadcastRoom(room, {
          ...msg,
          type: 'peer_state',
          peerId: peer.peerId,
          callsign: m.callsign,
          team: m.team
        }, peer.peerId);
        return;
      }

      case 'player_shot':
      case 'peer_shot': {
        const room = getPeerRoom(peer, false);
        if (!room) return;

        broadcastRoom(room, {
          ...msg,
          type: 'peer_shot',
          peerId: peer.peerId
        }, peer.peerId);
        return;
      }

      case 'damage_player': {
        const room = getPeerRoom(peer, false);
        if (!room || !peer.member) return;

        const targetPeerId = msg.targetPeerId ? String(msg.targetPeerId).trim() : '';
        const packet = {
          type: 'player_damaged',
          targetPeerId,
          attackerPeerId: peer.peerId,
          attackerName: sanitizeText(msg.attackerName, peer.member.callsign, 24),
          damage: Math.max(0, finiteNumber(msg.damage, 0)),
          weapon: sanitizeText(msg.weapon, 'Assault Rifle', 48),
          headshot: Boolean(msg.headshot)
        };

        if (targetPeerId) {
          const isRoomMember = room.members.some((m) => m.peerId === targetPeerId);
          if (isRoomMember) {
            const targetPeer = peers.get(targetPeerId);
            if (targetPeer) {
              sendJson(targetPeer, packet);
            }
            return;
          }
        }

        broadcastRoom(room, packet, peer.peerId);
        return;
      }

      case 'wave_state': {
        const room = getPeerRoom(peer, true);
        if (!room) return;

        broadcastRoom(room, msg, peer.peerId);
        return;
      }

      case 'enemy_snapshot': {
        const room = getPeerRoom(peer, true);
        if (!room) return;

        broadcastRoom(room, msg, peer.peerId);
        return;
      }

      case 'enemy_hit': {
        const room = getPeerRoom(peer, false);
        if (!room || !peer.member) return;

        const hostPeer = peers.get(room.hostPeerId);
        if (!hostPeer || hostPeer.peerId === peer.peerId) return;

        sendJson(hostPeer, {
          ...msg,
          type: 'enemy_hit',
          peerId: peer.peerId,
          callsign: peer.member.callsign
        });
        return;
      }

      case 'bot_snapshot':
      case 'match_snapshot': {
        const room = getPeerRoom(peer, true);
        if (!room) return;

        broadcastRoom(room, msg, peer.peerId);
        return;
      }

      case 'bot_hit': {
        const room = getPeerRoom(peer, false);
        if (!room || !peer.member) return;

        const hostPeer = peers.get(room.hostPeerId);
        if (!hostPeer || hostPeer.peerId === peer.peerId) return;

        sendJson(hostPeer, {
          ...msg,
          type: 'bot_hit',
          peerId: peer.peerId,
          callsign: peer.member.callsign
        });
        return;
      }

      case 'team_voice': {
        const room = getPeerRoom(peer, false);
        if (!room || !peer.member || isSoloMode(room.mode)) return;
        if (typeof msg.pcmB64 !== 'string' || msg.pcmB64.length === 0 || msg.pcmB64.length > 16384) return;

        const nowMs = Date.now();
        if (!peer.lastVoiceWindowStart || nowMs - peer.lastVoiceWindowStart >= 1000) {
          peer.lastVoiceWindowStart = nowMs;
          peer.voiceFramesInWindow = 0;
        }
        peer.voiceFramesInWindow = (peer.voiceFramesInWindow || 0) + 1;
        if (peer.voiceFramesInWindow > 25) return;

        broadcastTeam(room, peer.member, {
          type: 'team_voice',
          peerId: peer.peerId,
          callsign: peer.member.callsign,
          team: peer.member.team,
          seq: clampInt(msg.seq, 0, 100000000, 0),
          rate: clampInt(msg.rate, 4000, 24000, 8000),
          pcmB64: msg.pcmB64,
          rms: Math.max(0, Math.min(1, finiteNumber(msg.rms, 0.25)))
        }, peer.peerId);
        return;
      }

      case 'team_voice_state': {
        const room = getPeerRoom(peer, false);
        if (!room || !peer.member || isSoloMode(room.mode)) return;

        broadcastTeam(room, peer.member, {
          type: 'team_voice_state',
          peerId: peer.peerId,
          callsign: peer.member.callsign,
          team: peer.member.team,
          speaking: Boolean(msg.speaking),
          muted: Boolean(msg.muted)
        }, peer.peerId);
        return;
      }

      case 'team_chat': {
        const room = getPeerRoom(peer, false);
        if (!room || !peer.member || isSoloMode(room.mode)) return;

        const kind = msg.kind === 'callout' ? 'callout' : 'text';
        const calloutId = sanitizeText(msg.calloutId, '', 24);
        const text = sanitizeText(msg.text, '', 140);
        if (!text) return;

        broadcastTeam(room, peer.member, {
          type: 'team_chat',
          peerId: peer.peerId,
          callsign: peer.member.callsign,
          team: peer.member.team,
          kind,
          calloutId,
          text
        }, peer.peerId);
        return;
      }

      default: {
        sendError(peer, `Unsupported message type '${type}'`, 'UNSUPPORTED_TYPE');
      }
    }
  }

  function processSocketBuffer(peer) {
    while (!peer.closed && peer.buffer.length >= 2) {
      const buf = peer.buffer;
      const b0 = buf[0];
      const b1 = buf[1];
      const fin = (b0 & 0x80) !== 0;
      const rsv = b0 & 0x70;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (rsv !== 0) {
        closePeerSocket(peer, 1002, 'Unsupported RSV bits');
        return;
      }

      if (!masked) {
        closePeerSocket(peer, 1002, 'Client frames must be masked');
        return;
      }

      if (payloadLen === 126) {
        if (buf.length < offset + 2) return;
        payloadLen = buf.readUInt16BE(offset);
        offset += 2;
      } else if (payloadLen === 127) {
        if (buf.length < offset + 8) return;
        const bigLen = buf.readBigUInt64BE(offset);
        if (bigLen > BigInt(maxFrameBytes)) {
          closePeerSocket(peer, 1009, 'Frame payload too large');
          return;
        }
        payloadLen = Number(bigLen);
        offset += 8;
      }

      if (payloadLen > maxFrameBytes) {
        closePeerSocket(peer, 1009, 'Frame payload too large');
        return;
      }

      const isControl = (opcode & 0x08) !== 0;
      if (isControl && (!fin || payloadLen > 125)) {
        closePeerSocket(peer, 1002, 'Invalid control frame');
        return;
      }

      const totalNeeded = offset + 4 + payloadLen;
      if (buf.length < totalNeeded) return;

      const maskKey = buf.subarray(offset, offset + 4);
      offset += 4;
      const payload = Buffer.allocUnsafe(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        payload[i] = buf[offset + i] ^ maskKey[i & 3];
      }

      peer.buffer = buf.subarray(offset + payloadLen);
      peer.lastActivityAt = Date.now();

      if (opcode === 0x8) {
        let closeCode = 1000;
        if (payload.length >= 2) {
          const parsedCode = payload.readUInt16BE(0);
          if (parsedCode >= 1000 && parsedCode < 5000 && parsedCode !== 1005 && parsedCode !== 1006 && parsedCode !== 1015) {
            closeCode = parsedCode;
          }
        }
        closePeerSocket(peer, closeCode);
        return;
      }

      if (opcode === 0x9) {
        sendFrame(peer, 0xA, payload);
        continue;
      }

      if (opcode === 0xA) {
        continue;
      }

      if (opcode === 0x1 || opcode === 0x2) {
        if (peer.fragOpcode !== null) {
          closePeerSocket(peer, 1002, 'Unexpected new data frame during fragmented message');
          return;
        }
        if (fin) {
          if (opcode === 0x1) {
            handleMessage(peer, payload.toString('utf8'));
          }
        } else {
          peer.fragOpcode = opcode;
          peer.fragChunks = [payload];
          peer.fragBytes = payload.length;
        }
        continue;
      }

      if (opcode === 0x0) {
        if (peer.fragOpcode === null) {
          closePeerSocket(peer, 1002, 'Unexpected continuation frame');
          return;
        }
        peer.fragBytes += payload.length;
        if (peer.fragBytes > maxFrameBytes) {
          closePeerSocket(peer, 1009, 'Fragmented message too large');
          return;
        }
        peer.fragChunks.push(payload);
        if (fin) {
          const combined = Buffer.concat(peer.fragChunks, peer.fragBytes);
          const msgOpcode = peer.fragOpcode;
          peer.fragOpcode = null;
          peer.fragChunks = [];
          peer.fragBytes = 0;
          if (msgOpcode === 0x1) {
            handleMessage(peer, combined.toString('utf8'));
          }
        }
        continue;
      }

      closePeerSocket(peer, 1002, 'Unsupported opcode');
      return;
    }
  }

  function handleUpgrade(req, socket, head) {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    if (reqUrl.pathname !== '/ws' && reqUrl.pathname !== '/ws/') {
      writeHttpReject(socket, 404, 'Not Found');
      return;
    }

    const upgradeHeader = String(req.headers.upgrade || '').toLowerCase();
    const connectionHeader = String(req.headers.connection || '').toLowerCase();
    const wsKey = req.headers['sec-websocket-key'];
    const wsVersion = req.headers['sec-websocket-version'];

    if (wsVersion !== undefined && String(wsVersion).trim() !== '13') {
      writeHttpReject(socket, 426, 'Upgrade Required', 'Sec-WebSocket-Version: 13\r\n');
      return;
    }

    if (
      upgradeHeader !== 'websocket' ||
      !connectionHeader.split(',').some((t) => t.trim() === 'upgrade') ||
      typeof wsKey !== 'string' ||
      !wsKey.trim()
    ) {
      writeHttpReject(socket, 400, 'Bad Request');
      return;
    }

    const acceptKey = crypto
      .createHash('sha1')
      .update(wsKey.trim() + WS_MAGIC_GUID)
      .digest('base64');

    socket.setNoDelay(true);
    socket.setKeepAlive(true, 15000);

    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${acceptKey}\r\n` +
      '\r\n'
    );

    const peerId = generatePeerId();
    const peer = {
      peerId,
      socket,
      roomCode: null,
      member: null,
      buffer: head && head.length > 0 ? Buffer.from(head) : Buffer.alloc(0),
      fragOpcode: null,
      fragChunks: [],
      fragBytes: 0,
      connectedAt: Date.now(),
      lastActivityAt: Date.now(),
      closed: false,
      closeSent: false,
      cleanedUp: false
    };

    peers.set(peerId, peer);

    socket.on('data', (chunk) => {
      if (peer.closed) return;
      peer.buffer = peer.buffer.length === 0 ? chunk : Buffer.concat([peer.buffer, chunk]);
      processSocketBuffer(peer);
    });

    socket.on('close', () => cleanupPeer(peer));
    socket.on('end', () => cleanupPeer(peer));
    socket.on('error', () => cleanupPeer(peer));

    sendJson(peer, {
      type: 'welcome',
      peerId
    });

    if (peer.buffer.length > 0) {
      processSocketBuffer(peer);
    }
  }

  function listRooms() {
    return Array.from(rooms.values()).map(toRoomSummary);
  }

  function listLivePeers() {
    const out = [];
    for (const peer of peers.values()) {
      if (peer.closed) continue;
      const room = peer.roomCode ? rooms.get(peer.roomCode) : null;
      out.push({
        peerId: peer.peerId,
        callsign: (peer.member && peer.member.callsign) || 'Multiplayer Peer',
        roomCode: peer.roomCode || '',
        inMatch: Boolean((peer.member && peer.member.inMatch) || (room && room.inMatch)),
        mode: (room && room.mode) || '',
        mapScene: (room && room.mapScene) || '',
        connectedAt: peer.connectedAt || peer.lastActivityAt,
        lastActivityAt: peer.lastActivityAt
      });
    }
    return out;
  }

  function closeAll(destroySockets = false) {
    clearInterval(heartbeatTimer);
    for (const peer of Array.from(peers.values())) {
      closePeerSocket(peer, 1001, 'Server shutting down');
      if (destroySockets && !peer.socket.destroyed) {
        const sock = peer.socket;
        const t = setTimeout(() => {
          if (!sock.destroyed) sock.destroy();
        }, 50);
        t.unref();
      }
    }
    peers.clear();
    rooms.clear();
  }

  return {
    handleUpgrade,
    listRooms,
    listLivePeers,
    closeAll,
    getStats: () => ({
      peerCount: peers.size,
      roomCount: rooms.size
    })
  };
}

module.exports = {
  createWsRelay,
  encodeWsFrame
};
