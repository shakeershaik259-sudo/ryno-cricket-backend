// ============================================================
// RYNO CRICKET - OFFICIAL REAL-TIME BACKEND SERVER
// Features: Phone Auth + Scorer Lock + Real-Time Spectator WebSockets
// ============================================================

const http = require('http');
const path = require('path');
const fs = require('fs');

// Load environment variables from server/.env if present
try {
  require('dotenv').config({ path: path.join(__dirname, '.env') });
} catch (e) {
  // dotenv optional
}

const db = require('./db');

const PORT = process.env.PORT || 5001;

// Try loading express, cors, ws; if not yet installed, provide graceful zero-dependency fallback
let express, cors, WebSocketServer;
try {
  express = require('express');
  cors = require('cors');
  WebSocketServer = require('ws').Server;
} catch (e) {
  // Dependencies will be installed via npm install, but we provide built-in fallback
}

// Track active WebSocket spectators per match: Map<matchId, Set<WebSocket>>
const matchSpectators = new Map();

function broadcastToSpectators(matchId, payload) {
  const subscribers = matchSpectators.get(matchId);
  if (!subscribers || subscribers.size === 0) return 0;

  const message = JSON.stringify({
    type: 'MATCH_LIVE_UPDATE',
    matchId,
    payload,
    timestamp: new Date().toISOString(),
  });

  let delivered = 0;
  for (const client of subscribers) {
    if (client.readyState === 1) { // 1 = OPEN
      client.send(message);
      delivered++;
    }
  }
  return delivered;
}

// --- EXPRESS APP SETUP ---
let server;

if (express) {
  const app = express();
  if (cors) app.use(cors());
  app.use(express.json());

  // 1. HEALTH CHECK & BRAND INFO
  app.get('/', (req, res) => {
    res.json({
      brand: 'RYNO Cricket',
      service: 'Live Scoring & Spectator Real-Time Engine',
      version: '1.0.0',
      activeMatches: Object.keys(db.memory.matches).length,
      connectedSpectators: Array.from(matchSpectators.values()).reduce((acc, s) => acc + s.size, 0),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/health', (req, res) => {
    res.json({ status: 'ok', brand: 'RYNO Cricket' });
  });

  // 2. AUTHENTICATION & PHONE OTP
  app.post('/api/auth/send-otp', (req, res) => {
    const { countryCode = '+91', phone } = req.body;
    if (!phone) {
      return res.status(400).json({ success: false, error: 'Phone number is required' });
    }

    const cleanPhone = phone.replace(/\D/g, '');
    const fullPhone = `${countryCode}${cleanPhone}`;
    // Generate deterministic/secure 6-digit OTP
    const otpCode = String(Math.floor(100000 + Math.random() * 900000));
    db.saveOtp(fullPhone, otpCode, 10);

    const existingUser = db.findUserByPhone(fullPhone);

    console.log(`[RYNO AUTH] OTP for ${fullPhone}: ${otpCode}`);

    return res.json({
      success: true,
      message: 'OTP sent successfully to ' + fullPhone,
      devOtp: otpCode, // Provided for instant development/testing
      isExistingUser: Boolean(existingUser),
      existingUserName: existingUser?.name,
    });
  });

  app.post('/api/auth/verify-otp', (req, res) => {
    const { countryCode = '+91', phone, otp } = req.body;
    if (!phone || !otp) {
      return res.status(400).json({ success: false, error: 'Phone and OTP are required' });
    }

    const fullPhone = `${countryCode}${phone.replace(/\D/g, '')}`;
    const verification = db.verifyOtp(fullPhone, otp);

    if (!verification.valid) {
      return res.status(400).json({ success: false, error: 'Invalid or expired OTP', reason: verification.reason });
    }

    const existingUser = db.findUserByPhone(fullPhone);
    if (existingUser) {
      return res.json({
        success: true,
        isNewUser: false,
        user: existingUser,
      });
    }

    return res.json({
      success: true,
      isNewUser: true,
      phone: fullPhone,
      generatedId: db.createPlayerIdFromPhone(fullPhone),
    });
  });

  app.post('/api/auth/profile', (req, res) => {
    const { phone, countryCode = '+91', name, battingStyle, bowlingStyle, role, jerseyNumber } = req.body;
    if (!phone || !name) {
      return res.status(400).json({ success: false, error: 'Phone and Name are required' });
    }

    const fullPhone = `${countryCode}${phone.replace(/\D/g, '')}`;
    const user = db.saveUser({
      phone: fullPhone,
      countryCode,
      name: name.trim(),
      battingStyle: battingStyle || 'Right-hand bat',
      bowlingStyle: bowlingStyle || 'Right-arm medium',
      role: role || 'ALL_ROUNDER',
      jerseyNumber: jerseyNumber ? Number(jerseyNumber) : undefined,
    });

    return res.json({ success: true, user });
  });

  // 3. PLAYER DATABASE SEARCH & REGISTRY
  app.get('/api/players', (req, res) => {
    const query = req.query.q || '';
    const results = db.searchUsers(query);
    return res.json({ success: true, count: results.length, players: results });
  });

  app.get('/api/players/:id', (req, res) => {
    const user = db.findUserById(req.params.id);
    if (!user) return res.status(404).json({ success: false, error: 'Player not found' });
    return res.json({ success: true, player: user });
  });

  // 4. MATCH MANAGEMENT & SCORER LOCK ENFORCEMENT
  app.post('/api/matches', (req, res) => {
    const matchData = req.body;
    if (!matchData.id || !matchData.scorer_id) {
      return res.status(400).json({
        success: false,
        error: 'Match must include a unique match ID and assigned scorer_id (Scorer Lock Rule)',
      });
    }

    try {
      const match = db.saveMatch(matchData);
      return res.json({ success: true, match });
    } catch (err) {
      return res.status(409).json({ success: false, error: err.message });
    }
  });

  app.get('/api/matches', (req, res) => {
    const matches = db.getAllMatches();
    return res.json({ success: true, count: matches.length, matches });
  });

  app.get('/api/matches/:id', (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ success: false, error: 'Match not found' });

    const liveSnapshot = db.getLiveSnapshot(req.params.id);
    return res.json({ success: true, match, liveSnapshot });
  });

  // 5. LIVE SPECTATOR BROADCAST (BALL-BY-BALL)
  app.get('/api/matches/:id/live', (req, res) => {
    const snapshot = db.getLiveSnapshot(req.params.id);
    if (!snapshot) {
      return res.status(404).json({ success: false, error: 'No live broadcast found for match' });
    }
    return res.json({ success: true, live: snapshot });
  });

  app.post('/api/matches/:id/live', (req, res) => {
    const matchId = req.params.id;
    const { payload, scorerId } = req.body;

    if (!payload) {
      return res.status(400).json({ success: false, error: 'Live payload is required' });
    }

    // SCORER SECURITY LOCK CHECK
    const result = db.saveLiveSnapshot(matchId, payload, scorerId);
    if (!result.success) {
      return res.status(403).json(result); // 403 Forbidden if not the assigned scorer!
    }

    // Broadcast instant real-time update to all connected spectators
    const spectatorCount = broadcastToSpectators(matchId, payload);

    return res.json({
      success: true,
      deliveredToSpectators: spectatorCount,
      timestamp: new Date().toISOString(),
    });
  });

  // 6. RECORD BALL (SCORER-ONLY)
  app.post('/api/matches/:id/ball', (req, res) => {
    const matchId = req.params.id;
    const { scorerId, ballData, livePayload } = req.body;

    const match = db.getMatch(matchId);
    if (match && match.scorer_id && scorerId && match.scorer_id !== scorerId) {
      return res.status(403).json({
        success: false,
        error: 'SCORER_LOCK_VIOLATION',
        message: `Only assigned scorer (${match.scorer_name || match.scorer_id}) can score balls for this match.`,
      });
    }

    if (ballData) {
      db.recordBall({ matchId, ...ballData });
    }

    if (livePayload) {
      db.saveLiveSnapshot(matchId, livePayload, scorerId);
      broadcastToSpectators(matchId, livePayload);
    }

    return res.json({ success: true, message: 'Ball recorded and broadcast to spectators' });
  });

  server = http.createServer(app);
} else {
  // Graceful pure Node.js HTTP fallback if express isn't yet installed
  server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ brand: 'RYNO Cricket', status: 'ready', note: 'Run npm install in server directory' }));
  });
}

// --- WEBSOCKET SERVER SETUP (REAL-TIME SPECTATOR BROADCAST) ---
if (WebSocketServer) {
  const wss = new WebSocketServer({ server });

  wss.on('connection', (ws) => {
    let currentMatchId = null;

    ws.on('message', (messageText) => {
      try {
        const msg = JSON.parse(messageText.toString());

        // 1. Spectator Subscribes to Match Live Updates
        if (msg.type === 'SUBSCRIBE_MATCH' && msg.matchId) {
          currentMatchId = msg.matchId;
          if (!matchSpectators.has(currentMatchId)) {
            matchSpectators.set(currentMatchId, new Set());
          }
          matchSpectators.get(currentMatchId).add(ws);

          // Send current live state immediately
          const latestSnapshot = db.getLiveSnapshot(currentMatchId);
          if (latestSnapshot) {
            ws.send(JSON.stringify({
              type: 'MATCH_LIVE_UPDATE',
              matchId: currentMatchId,
              payload: latestSnapshot,
              initial: true,
            }));
          }

          console.log(`[RYNO WS] Spectator subscribed to match: ${currentMatchId}`);
        }

        // 2. Scorer Pushes Ball Live Update
        if (msg.type === 'SCORER_BALL_UPDATE' && msg.matchId && msg.payload) {
          const match = db.getMatch(msg.matchId);
          // Check scorer lock
          if (match && match.scorer_id && msg.scorerId && match.scorer_id !== msg.scorerId) {
            ws.send(JSON.stringify({
              type: 'ERROR',
              error: 'SCORER_LOCK_VIOLATION',
              message: `Only assigned scorer can push live ball updates`,
            }));
            return;
          }

          db.saveLiveSnapshot(msg.matchId, msg.payload, msg.scorerId);
          broadcastToSpectators(msg.matchId, msg.payload);
        }
      } catch (err) {
        console.error('[RYNO WS] Error handling socket message:', err.message);
      }
    });

    ws.on('close', () => {
      if (currentMatchId && matchSpectators.has(currentMatchId)) {
        matchSpectators.get(currentMatchId).delete(ws);
      }
    });
  });
}

// Start Server
server.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(`   RYNO CRICKET - REAL-TIME BACKEND SERVER READY`);
  console.log(`   HTTP & REST API: http://localhost:${PORT}`);
  console.log(`   WebSocket URL:   ws://localhost:${PORT}`);
  console.log(`   Brand:           RYNO Cricket`);
  console.log(`   Scorer Lock:     Active (Single ID Scoring Rule)`);
  console.log(`=======================================================`);
});

module.exports = { server, db, broadcastToSpectators };
