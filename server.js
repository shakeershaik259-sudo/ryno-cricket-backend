/* global __dirname */
// ============================================================
// INNINGS - OFFICIAL REAL-TIME BACKEND SERVER
// Features: Phone Auth + Scorer Lock + Real-Time Spectator WebSockets
// ============================================================

const http = require('http');
const path = require('path');

// Load environment variables from server/.env if present
try {
  require('dotenv').config({ path: path.join(__dirname, '.env') });
} catch {
  // dotenv optional
}

const db = require('./db');
const smsService = require('./smsService');
const paymentService = require('./paymentService');
const jerseyTeamResolver = require('./jerseyTeamResolver');
const jerseyAiService = require('./jerseyAiService');
const jerseyStorageService = require('./jerseyStorageService');

const PORT = process.env.PORT || 5001;

// Try loading express, cors, ws; if not yet installed, provide graceful zero-dependency fallback
let express, cors, WebSocketServer;
try {
  express = require('express');
  cors = require('cors');
  WebSocketServer = require('ws').Server;
} catch {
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
  app.use(express.json({ limit: '16mb' }));

  // 1. HEALTH CHECK & BRAND INFO
  app.get('/', (req, res) => {
    res.json({
      brand: 'Innings',
      service: 'Live Scoring, Database & Spectator Real-Time Engine',
      version: '1.1.0',
      postgresConnected: Boolean(db.pool),
      usersCount: Object.keys(db.memory.users || {}).length,
      activeMatches: Object.keys(db.memory.matches || {}).length,
      completedMatchesCount: Object.keys(db.memory.completedMatches || {}).length,
      tournamentsCount: Object.keys(db.memory.tournaments || {}).length,
      teamsCount: Object.keys(db.memory.teams || {}).length,
      groundsCount: Object.keys(db.memory.grounds || {}).length,
      playerStatsCount: Object.keys(db.memory.playerStats || {}).length,
      connectedSpectators: Array.from(matchSpectators.values()).reduce((acc, s) => acc + s.size, 0),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/health', (req, res) => {
    const payCfg = paymentService.getPaymentConfig();
    const aiCfg = jerseyAiService.getAiConfig();
    res.json({
      status: 'ok',
      brand: 'Innings',
      uptimeSeconds: Math.round(process.uptime()),
      postgresConnected: Boolean(db.pool),
      razorpayEnabled: payCfg.razorpayEnabled,
      aiProvider: aiCfg.provider,
      counts: {
        users: Object.keys(db.memory.users || {}).length,
        completedMatches: Object.keys(db.memory.completedMatches || {}).length,
        tournaments: Object.keys(db.memory.tournaments || {}).length,
        teams: Object.keys(db.memory.teams || {}).length,
        grounds: Object.keys(db.memory.grounds || {}).length,
        playerStats: Object.keys(db.memory.playerStats || {}).length,
      },
    });
  });

  // 2. AUTHENTICATION & REAL PHONE OTP
  app.get('/api/auth/sms-status', (req, res) => {
    const provider = smsService.getConfiguredSmsProvider();
    return res.json({
      success: true,
      smsConfigured: provider !== 'dev_fallback',
      provider,
    });
  });

  app.post('/api/auth/send-otp', async (req, res) => {
    const { countryCode = '+91', phone } = req.body || {};
    const localPhone = smsService.normalizeLocalPhone(phone);
    if (!localPhone || localPhone.length < 10) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a valid 10-digit mobile number.',
      });
    }

    const cleanCode = smsService.normalizeCountryCode(countryCode);
    const fullPhone = smsService.buildE164Phone(cleanCode, phone);

    // Rate-limit rapid resends within 15 seconds
    const existingOtp = db.getOtpRecord(fullPhone);
    if (existingOtp && !existingOtp.isUsed && existingOtp.createdAt) {
      const elapsedMs = Date.now() - new Date(existingOtp.createdAt).getTime();
      if (elapsedMs < 15_000) {
        const waitSec = Math.ceil((15_000 - elapsedMs) / 1000);
        return res.status(429).json({
          success: false,
          error: `Please wait ${waitSec}s before requesting another OTP.`,
        });
      }
    }

    const otpCode = smsService.generateSecureOtp();
    let delivery;
    try {
      delivery = await smsService.sendOtpSms({
        countryCode: cleanCode,
        localPhone,
        fullPhone,
        otpCode,
      });
    } catch (err) {
      return res.status(502).json({
        success: false,
        error: err?.message || 'Unable to send verification SMS to this number.',
      });
    }

    const otpHash = smsService.hashOtp(fullPhone, otpCode);
    db.saveOtp(fullPhone, otpHash, 10, {
      isHashed: true,
      provider: delivery.provider,
      usesProviderCheck: delivery.usesProviderCheck,
    });

    const existingUser = db.findUserByPhone(fullPhone);

    console.log(
      `[INNINGS AUTH] OTP ${delivery.smsSent ? `sent via ${delivery.provider}` : `(dev_fallback: ${otpCode})`} for ${fullPhone}`
    );

    const responseBody = {
      success: true,
      smsSent: delivery.smsSent,
      provider: delivery.provider,
      message: delivery.smsSent
        ? `Verification OTP sent via SMS to ${fullPhone}`
        : `Dev OTP ready for ${fullPhone} (configure SMS provider in server/.env for real mobile SMS)`,
      isExistingUser: Boolean(existingUser),
      existingUserName: existingUser?.name,
    };

    // Never expose OTP code in API responses when a real SMS was delivered
    if (!delivery.smsSent) {
      responseBody.devOtp = otpCode;
    }

    return res.json(responseBody);
  });

  app.post('/api/auth/verify-otp', async (req, res) => {
    const { countryCode = '+91', phone, otp } = req.body || {};
    const trimmedOtp = String(otp || '').trim();
    if (!phone || !/^\d{6}$/.test(trimmedOtp)) {
      return res.status(400).json({
        success: false,
        error: 'Phone number and a valid 6-digit OTP are required.',
      });
    }

    const cleanCode = smsService.normalizeCountryCode(countryCode);
    const fullPhone = smsService.buildE164Phone(cleanCode, phone);
    const otpRecord = db.getOtpRecord(fullPhone);

    let verification;
    if (otpRecord?.usesProviderCheck) {
      if (otpRecord.isUsed || new Date(otpRecord.expiresAt).getTime() < Date.now()) {
        verification = { valid: false, reason: 'OTP_EXPIRED' };
      } else {
        verification = await smsService.verifyProviderOtp({
          provider: otpRecord.provider,
          fullPhone,
          otpCode: trimmedOtp,
        });
        if (verification.valid) {
          db.markOtpVerified(fullPhone);
        }
      }
    } else {
      verification = db.verifyOtp(fullPhone, trimmedOtp, (storedHash) =>
        smsService.verifyOtpHash(fullPhone, trimmedOtp, storedHash)
      );
    }

    if (!verification.valid) {
      const errorMessage =
        verification.reason === 'TOO_MANY_ATTEMPTS'
          ? 'Too many incorrect attempts. Please request a new OTP.'
          : verification.reason === 'OTP_EXPIRED'
            ? 'This OTP has expired. Please request a new code.'
            : 'Incorrect or expired OTP. Please check and try again.';
      return res.status(400).json({
        success: false,
        error: errorMessage,
        reason: verification.reason,
      });
    }

    const existingUser = db.findUserByPhone(fullPhone);
    if (existingUser) {
      const isAdmin = paymentService.isAdminPhone(existingUser.phone || fullPhone);
      const adminToken = isAdmin ? paymentService.createAdminToken(existingUser.phone || fullPhone, existingUser.id) : undefined;
      const userToken = paymentService.createUserToken(existingUser.phone || fullPhone, existingUser.id);
      return res.json({
        success: true,
        isNewUser: false,
        playerId: existingUser.id,
        user: { ...existingUser, isAdmin },
        ...(userToken ? { userToken } : {}),
        ...(adminToken ? { adminToken } : {}),
      });
    }

    const generatedId = db.createPlayerIdFromPhone(fullPhone);
    const isAdmin = paymentService.isAdminPhone(fullPhone);
    const adminToken = isAdmin ? paymentService.createAdminToken(fullPhone, generatedId) : undefined;
    const userToken = paymentService.createUserToken(fullPhone, generatedId);
    return res.json({
      success: true,
      isNewUser: true,
      phone: smsService.normalizeLocalPhone(phone),
      countryCode: cleanCode,
      generatedId,
      isAdmin,
      ...(userToken ? { userToken } : {}),
      ...(adminToken ? { adminToken } : {}),
    });
  });

  app.post('/api/auth/profile', (req, res) => {
    const {
      phone,
      countryCode = '+91',
      name,
      battingStyle,
      bowlingStyle,
      role,
      jerseyNumber,
      city,
      avatarUrl,
      preferences,
    } = req.body || {};
    const localPhone = smsService.normalizeLocalPhone(phone);
    if (!localPhone || localPhone.length < 10 || !name || !String(name).trim()) {
      return res.status(400).json({ success: false, error: 'Valid mobile number and Name are required' });
    }

    const cleanCode = smsService.normalizeCountryCode(countryCode);
    const fullPhone = smsService.buildE164Phone(cleanCode, localPhone);
    const user = db.saveUser({
      phone: localPhone,
      fullPhone,
      countryCode: cleanCode,
      name: String(name).trim(),
      battingStyle: battingStyle || 'RIGHT_HAND_BAT',
      bowlingStyle: bowlingStyle || 'RIGHT_ARM_MEDIUM',
      role: role || 'ALL_ROUNDER',
      jerseyNumber: jerseyNumber ? Number(jerseyNumber) : undefined,
      city: city ? String(city).trim() : undefined,
      avatarUrl: avatarUrl || undefined,
      preferences: preferences || undefined,
    });

    const isAdmin = paymentService.isAdminPhone(localPhone);
    const adminToken = isAdmin ? paymentService.createAdminToken(localPhone, user.id) : undefined;
    const userToken = paymentService.createUserToken(localPhone, user.id);
    return res.json({
      success: true,
      playerId: user.id,
      user: { ...user, isAdmin },
      ...(userToken ? { userToken } : {}),
      ...(adminToken ? { adminToken } : {}),
    });
  });

  // 3. PLAYER DATABASE SEARCH, REGISTRY, PREFERENCES & STATS
  app.get('/api/players', (req, res) => {
    const query = req.query.q || '';
    const results = db.searchUsers(query);
    return res.json({ success: true, count: results.length, players: results });
  });

  app.get('/api/players/:id', (req, res) => {
    const user = db.findUserById(req.params.id);
    if (!user) return res.status(404).json({ success: false, error: 'Player not found' });
    const stats = db.getPlayerStatsById(req.params.id);
    const isAdmin = paymentService.isAdminPhone(user.phone || '');
    const userToken = user.phone ? paymentService.createUserToken(user.phone, user.id) : undefined;
    return res.json({
      success: true,
      player: { ...user, isAdmin },
      stats,
      ...(userToken ? { userToken } : {}),
    });
  });

  app.post('/api/players/:id/preferences', (req, res) => {
    const updated = db.updateUserPreferences(req.params.id, req.body?.preferences || req.body);
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Player profile not found' });
    }
    return res.json({ success: true, preferences: updated.preferences });
  });

  app.get('/api/player-stats', (req, res) => {
    const stats = db.getAllPlayerStats();
    return res.json({ success: true, count: stats.length, stats });
  });

  app.get('/api/player-stats/:id', (req, res) => {
    const stats = db.getPlayerStatsById(req.params.id);
    if (!stats) return res.status(404).json({ success: false, error: 'Player stats not found' });
    return res.json({ success: true, stats });
  });

  app.post('/api/player-stats', (req, res) => {
    const entries = Array.isArray(req.body?.stats)
      ? req.body.stats
      : req.body?.playerId
        ? [req.body]
        : [];
    if (entries.length === 0) {
      return res.status(400).json({ success: false, error: 'stats array is required' });
    }
    const saved = db.savePlayerStatsBatch(entries);
    return res.json({ success: true, count: saved.length });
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
  app.delete('/api/matches/live/all', (req, res) => {
    db.clearAllLiveMatches();
    return res.json({ success: true });
  });

  app.delete('/api/matches/:id/live', (req, res) => {
    db.deleteLiveMatch(req.params.id);
    return res.json({ success: true });
  });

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

  // 5b. LIVE CAMERA STREAM METADATA & VIDEO FRAMES
  app.get('/api/matches/:id/stream', (req, res) => {
    const snapshot = db.getLiveSnapshot(req.params.id);
    if (!snapshot?.stream) {
      return res.status(404).json({ success: false, error: 'No stream metadata found' });
    }
    return res.json({ success: true, stream: snapshot.stream, isCameraLive: Boolean(snapshot.isCameraLive) });
  });

  app.post('/api/matches/:id/stream', (req, res) => {
    const matchId = req.params.id;
    const { stream } = req.body || {};
    if (!stream || typeof stream !== 'object') {
      return res.status(400).json({ success: false, error: 'stream object is required' });
    }

    const result = db.saveLiveStream(matchId, stream);
    const updatedSnapshot = db.getLiveSnapshot(matchId);
    if (updatedSnapshot) {
      broadcastToSpectators(matchId, updatedSnapshot);
    }

    return res.json(result);
  });

  app.get('/api/matches/:id/frame', (req, res) => {
    const entry = db.getLiveFrame(req.params.id);
    if (!entry?.frame) {
      return res.status(404).json({ success: false, error: 'No live frame available' });
    }
    return res.json({ success: true, frame: entry.frame, timestamp: entry.timestamp });
  });

  app.post('/api/matches/:id/frame', (req, res) => {
    const matchId = req.params.id;
    const { frame, timestamp } = req.body || {};
    if (!frame || typeof frame !== 'string') {
      return res.status(400).json({ success: false, error: 'frame base64 string is required' });
    }

    const saved = db.saveLiveFrame(matchId, frame, timestamp);
    return res.json({
      success: true,
      timestamp: saved.timestamp,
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

  // 7. MID-MATCH SCORER HANDOVER
  app.post('/api/matches/:id/handover', (req, res) => {
    const matchId = req.params.id;
    const handoverData = req.body;
    if (!handoverData || !handoverData.newScorerId) {
      return res.status(400).json({ success: false, error: 'newScorerId is required for scorer handover' });
    }

    const result = db.transferMatchScorer(matchId, handoverData);
    if (!result.success) {
      return res.status(403).json(result);
    }

    const updatedLive = db.getLiveSnapshot(matchId);
    if (updatedLive) {
      broadcastToSpectators(matchId, updatedLive);
    }

    return res.json({ success: true, handover: result.handover });
  });

  app.get('/api/matches/:id/handover', (req, res) => {
    const handover = db.getMatchHandover(req.params.id);
    if (!handover) {
      return res.status(404).json({ success: false, error: 'No handover bundle found for this match' });
    }
    return res.json({ success: true, handover });
  });

  // 8. COMPLETED MATCHES ARCHIVE
  app.get('/api/completed-matches', (req, res) => {
    const matches = db.getCompletedMatches();
    return res.json({ success: true, count: matches.length, matches });
  });

  app.post('/api/completed-matches', (req, res) => {
    const record = req.body?.record || req.body;
    if (!record?.id || !record?.setup) {
      return res.status(400).json({ success: false, error: 'Valid completed match record is required' });
    }
    const saved = db.saveCompletedMatch(record);
    return res.json({ success: true, match: saved });
  });

  app.delete('/api/completed-matches/:id', (req, res) => {
    db.deleteCompletedMatch(req.params.id);
    return res.json({ success: true });
  });

  // 9. TOURNAMENTS
  app.get('/api/tournaments', (req, res) => {
    const tournaments = db.getTournaments();
    return res.json({ success: true, count: tournaments.length, tournaments });
  });

  app.post('/api/tournaments', (req, res) => {
    const tournament = req.body?.tournament || req.body;
    if (!tournament?.id || !tournament?.name) {
      return res.status(400).json({ success: false, error: 'Valid tournament object is required' });
    }
    const saved = db.saveTournament(tournament);
    return res.json({ success: true, tournament: saved });
  });

  app.delete('/api/tournaments/:id', (req, res) => {
    db.deleteTournament(req.params.id);
    return res.json({ success: true });
  });

  // 10. TEAMS & GROUNDS
  app.get('/api/teams', (req, res) => {
    const teams = db.getTeams();
    return res.json({ success: true, count: teams.length, teams });
  });

  app.post('/api/teams', (req, res) => {
    const team = req.body?.team || req.body;
    if (!team?.id || !team?.name) {
      return res.status(400).json({ success: false, error: 'Valid team object is required' });
    }
    const saved = db.saveTeam(team);
    return res.json({ success: true, team: saved });
  });

  app.delete('/api/teams/:id', (req, res) => {
    db.deleteTeam(req.params.id);
    return res.json({ success: true });
  });

  app.get('/api/grounds', (req, res) => {
    const grounds = db.getGrounds();
    return res.json({ success: true, count: grounds.length, grounds });
  });

  app.post('/api/grounds', (req, res) => {
    const saved = db.saveGround(req.body);
    if (!saved) {
      return res.status(400).json({ success: false, error: 'Ground name is required' });
    }
    return res.json({ success: true, ground: saved });
  });

  // 11. PRIVACY-SAFE IN-APP TEAM & MATCH GROUP CHAT
  app.get('/api/chat/:roomId', (req, res) => {
    const messages = db.getChatMessages(req.params.roomId);
    return res.json({ success: true, count: messages.length, messages });
  });

  app.post('/api/chat/:roomId', (req, res) => {
    const body = req.body || {};
    const saved = db.saveChatMessage({
      ...body,
      roomId: req.params.roomId,
    });
    if (!saved) {
      return res.status(400).json({ success: false, error: 'senderId and message are required' });
    }
    return res.json({ success: true, message: saved });
  });

  app.post('/api/chat/:roomId/:messageId/react', (req, res) => {
    const { emoji, userId } = req.body || {};
    if (!emoji || !userId) {
      return res.status(400).json({ success: false, error: 'emoji and userId are required' });
    }
    const updated = db.updateChatMessage(req.params.roomId, req.params.messageId, (msg) => {
      const reactions = { ...(msg.reactions || {}) };
      const list = Array.isArray(reactions[emoji]) ? [...reactions[emoji]] : [];
      const idx = list.indexOf(userId);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(userId);
      if (list.length > 0) reactions[emoji] = list;
      else delete reactions[emoji];
      return { ...msg, reactions };
    });
    if (!updated) return res.status(404).json({ success: false, error: 'Message not found' });
    return res.json({ success: true, message: updated });
  });

  app.post('/api/chat/:roomId/:messageId/vote', (req, res) => {
    const { optionId, userId } = req.body || {};
    if (!optionId || !userId) {
      return res.status(400).json({ success: false, error: 'optionId and userId are required' });
    }
    const updated = db.updateChatMessage(req.params.roomId, req.params.messageId, (msg) => {
      if (!msg.pollData?.options) return msg;
      const allowMultiple = Boolean(msg.pollData.allowMultiple);
      const nextOptions = msg.pollData.options.map((opt) => {
        const votes = Array.isArray(opt.votes) ? opt.votes.filter((v) => v !== userId) : [];
        const wasVoted = Array.isArray(opt.votes) && opt.votes.includes(userId);
        if (opt.id === optionId) {
          if (!wasVoted) votes.push(userId);
          return { ...opt, votes };
        }
        return allowMultiple ? opt : { ...opt, votes };
      });
      return { ...msg, pollData: { ...msg.pollData, options: nextOptions } };
    });
    if (!updated) return res.status(404).json({ success: false, error: 'Poll message not found' });
    return res.json({ success: true, message: updated });
  });

  app.post('/api/chat/:roomId/:messageId/pin', (req, res) => {
    const pinned = req.body?.isPinned !== undefined ? Boolean(req.body.isPinned) : true;
    const updated = db.updateChatMessage(req.params.roomId, req.params.messageId, (msg) => ({
      ...msg,
      isPinned: pinned,
    }));
    if (!updated) return res.status(404).json({ success: false, error: 'Message not found' });
    return res.json({ success: true, message: updated });
  });

  app.delete('/api/chat/:roomId/:messageId', (req, res) => {
    const updated = db.updateChatMessage(req.params.roomId, req.params.messageId, (msg) => ({
      ...msg,
      message: '',
      mediaUrl: undefined,
      isDeleted: true,
      isPinned: false,
    }));
    if (!updated) return res.status(404).json({ success: false, error: 'Message not found' });
    return res.json({ success: true, message: updated });
  });

  // 12. MATCH CHALLENGE BOARD & GROUND SLOTS
  app.get('/api/challenges', (req, res) => {
    const challenges = db.getChallenges();
    return res.json({ success: true, count: challenges.length, challenges });
  });

  app.post('/api/challenges', (req, res) => {
    const saved = db.saveChallenge(req.body);
    if (!saved) {
      return res.status(400).json({ success: false, error: 'hostTeamName, city, and ground are required' });
    }
    return res.json({ success: true, challenge: saved });
  });

  app.post('/api/challenges/:id/accept', (req, res) => {
    const updated = db.acceptChallenge(req.params.id, req.body);
    if (!updated) return res.status(404).json({ success: false, error: 'Challenge not found' });
    return res.json({ success: true, challenge: updated });
  });

  app.delete('/api/challenges/:id', (req, res) => {
    db.deleteChallenge(req.params.id);
    return res.json({ success: true });
  });

  // 13. CRICKET SHOP ORDERS & ONLINE / COD CHECKOUT SETTLEMENT
  app.get('/api/shop/payments/config', (req, res) => {
    return res.json({
      success: true,
      ...paymentService.getPaymentConfig(),
    });
  });

  app.post('/api/shop/payments/create-session', async (req, res) => {
    const { items, promoCode, paymentMethod = 'UPI', shipping, userId, customUpiId } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: 'Cart items are required.' });
    }
    if (!shipping?.fullName || !shipping?.addressLine || !shipping?.city || !shipping?.pincode) {
      return res.status(400).json({ success: false, error: 'Complete delivery address is required.' });
    }

    const totals = paymentService.calculateServerOrderTotals(items, promoCode);
    if (totals.totalInr <= 0) {
      return res.status(400).json({ success: false, error: 'Invalid order total.' });
    }

    const orderId = `ORD-${Date.now().toString().slice(-6)}`;
    const config = paymentService.getPaymentConfig();
    const sessionBase = {
      orderId,
      userId: userId || undefined,
      items,
      ...totals,
      promoCode: totals.appliedCode || undefined,
      paymentMethod,
      shipping,
      createdAt: new Date().toISOString(),
    };

    if (paymentMethod === 'COD') {
      db.savePaymentSession({ ...sessionBase, gateway: 'COD' });
      return res.json({
        success: true,
        mode: 'cod',
        orderId,
        ...totals,
      });
    }

    if (config.razorpayEnabled) {
      try {
        const rpOrder = await paymentService.createRazorpayGatewayOrder({
          orderId,
          amountInr: totals.totalInr,
          receiptNote: `Customer ${shipping.fullName} (${shipping.city})`,
        });
        db.savePaymentSession({
          ...sessionBase,
          gateway: 'RAZORPAY',
          gatewayOrderId: rpOrder.razorpayOrderId,
        });
        return res.json({
          success: true,
          mode: 'razorpay',
          orderId,
          ...totals,
          ...rpOrder,
          merchantName: config.merchantName,
        });
      } catch (err) {
        return res.status(502).json({
          success: false,
          error: err?.message || 'Unable to start Razorpay checkout.',
        });
      }
    }

    const effectiveUpiId =
      config.merchantUpiId ||
      (paymentService.isValidUpiId(customUpiId) ? paymentService.normalizeUpiId(customUpiId) : null);

    if (paymentMethod === 'UPI' && effectiveUpiId) {
      const upiIntentUri = paymentService.buildUpiPaymentUri({
        upiId: effectiveUpiId,
        merchantName: config.merchantName,
        orderId,
        amountInr: totals.totalInr,
        note: `Innings Cricket ${orderId}`,
      });
      db.savePaymentSession({
        ...sessionBase,
        gateway: 'UPI_DIRECT',
        merchantUpiId: effectiveUpiId,
        upiIntentUri,
      });
      return res.json({
        success: true,
        mode: 'upi_direct',
        orderId,
        ...totals,
        merchantUpiId: effectiveUpiId,
        merchantName: config.merchantName,
        upiIntentUri,
      });
    }

    return res.status(422).json({
      success: false,
      mode: 'not_configured',
      error:
        'Online payment settlement is not configured on the server yet. Add RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET or SHOP_MERCHANT_UPI_ID in server/.env, or select Cash on Delivery.',
    });
  });

  app.post('/api/shop/payments/verify', (req, res) => {
    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature, utrNumber, skipUtr } = req.body || {};
    if (!orderId) {
      return res.status(400).json({ success: false, error: 'orderId is required.' });
    }
    const session = db.getPaymentSession(orderId);
    if (!session) {
      return res.status(404).json({ success: false, error: 'Checkout session expired or not found.' });
    }

    const nowIso = new Date().toISOString();
    let paymentStatus = 'COD_PENDING';
    let transactionId;
    let gatewayOrderId = session.gatewayOrderId;

    if (session.gateway === 'RAZORPAY') {
      const validSig = paymentService.verifyRazorpaySignature({
        razorpayOrderId: razorpayOrderId || session.gatewayOrderId,
        razorpayPaymentId,
        razorpaySignature,
      });
      if (!validSig) {
        return res.status(400).json({ success: false, error: 'Razorpay payment signature verification failed.' });
      }
      paymentStatus = 'PAID';
      transactionId = razorpayPaymentId;
      gatewayOrderId = razorpayOrderId || session.gatewayOrderId;
    } else if (session.gateway === 'UPI_DIRECT') {
      paymentStatus = 'PENDING_UTR_VERIFICATION';
      if (utrNumber || !skipUtr) {
        const utrCheck = paymentService.validateUpiUtr(utrNumber);
        if (!utrCheck.valid) {
          return res.status(400).json({ success: false, error: utrCheck.error });
        }
        if (db.hasShopUtrBeenUsed(utrCheck.cleaned)) {
          return res.status(409).json({
            success: false,
            error: 'This UPI Reference / UTR number has already been submitted for another order.',
          });
        }
        transactionId = utrCheck.cleaned;
      }
    }

    const saved = db.saveShopOrder({
      id: session.orderId,
      userId: session.userId,
      createdAt: nowIso,
      items: session.items,
      subtotalInr: session.subtotalInr,
      discountInr: session.discountInr || undefined,
      promoCode: session.promoCode,
      deliveryFeeInr: session.deliveryFeeInr,
      totalInr: session.totalInr,
      paymentMethod: session.paymentMethod,
      paymentGateway: session.gateway,
      paymentStatus,
      transactionId,
      gatewayOrderId,
      upiIntentUri: session.upiIntentUri,
      paidAt: paymentStatus === 'PAID' ? nowIso : undefined,
      status: 'CONFIRMED',
      trackingNote: 'Order confirmed & sent to warehouse',
      shipping: session.shipping,
    });
    db.deletePaymentSession(orderId);
    notifyAdminUsersPush({
      title: `New Shop Order · ${saved.id}`,
      body: `₹${saved.totalInr} (${saved.paymentMethod}) from ${saved.shipping?.fullName || 'Customer'}`,
      channelId: 'shop',
      data: { type: 'shop', orderId: saved.id },
    });
    return res.json({ success: true, order: saved });
  });

  function sendExpoPushNotifications(messages) {
    if (!Array.isArray(messages) || messages.length === 0 || typeof fetch !== 'function') return;
    const valid = messages.filter(
      (m) => typeof m?.to === 'string' && m.to.startsWith('ExponentPushToken')
    );
    if (valid.length === 0) return;

    void fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(valid.slice(0, 100)),
    }).catch(() => {});
  }

  function notifyUserPush(userId, payload) {
    if (!userId) return;
    const record = db.getPushToken(userId);
    if (!record?.token) return;
    sendExpoPushNotifications([
      {
        to: record.token,
        sound: 'default',
        title: payload.title,
        body: payload.body,
        channelId: payload.channelId || 'default',
        data: payload.data || {},
      },
    ]);
  }

  function notifyAdminUsersPush(payload) {
    const entries = db.getAllPushTokens();
    const messages = [];
    for (const entry of entries) {
      const userObj = db.getUser(entry.userId);
      const phone = userObj?.phone || userObj?.phoneNumber || '';
      if (phone && paymentService.isAdminPhone(phone)) {
        messages.push({
          to: entry.token,
          sound: 'default',
          title: payload.title,
          body: payload.body,
          channelId: payload.channelId || 'shop',
          data: payload.data || {},
        });
      }
    }
    sendExpoPushNotifications(messages);
  }

  app.post('/api/notifications/register-token', (req, res) => {
    const { userId, token, platform } = req.body || {};
    const saved = db.savePushToken(userId, token, platform);
    if (!saved) {
      return res.status(400).json({
        success: false,
        error: 'Valid userId and ExponentPushToken are required.',
      });
    }
    return res.json({ success: true, registration: saved });
  });

  function requireShopAdmin(req, res) {
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = paymentService.verifyAdminToken(token);
    if (!verified) {
      res.status(403).json({
        success: false,
        error: 'Admin authorization required to manage the cricket shop.',
      });
      return null;
    }
    return verified;
  }

  app.get('/api/shop/catalog', (req, res) => {
    return res.json({ success: true, catalog: db.getShopCatalog() });
  });

  app.put('/api/shop/catalog', (req, res) => {
    if (!requireShopAdmin(req, res)) return;
    const saved = db.saveShopCatalog(req.body?.catalog || req.body);
    return res.json({ success: true, catalog: saved });
  });

  app.get('/api/shop/orders', (req, res) => {
    const wantAll = req.query.scope === 'all';
    if (wantAll) {
      if (!requireShopAdmin(req, res)) return;
      const allOrders = db.getShopOrders(undefined, true);
      return res.json({ success: true, count: allOrders.length, orders: allOrders });
    }
    const userId = String(req.query.userId || '').trim();
    if (!userId) {
      return res.json({ success: true, count: 0, orders: [] });
    }
    const orders = db.getShopOrders(userId, false);
    return res.json({ success: true, count: orders.length, orders });
  });

  app.post('/api/shop/orders', (req, res) => {
    const saved = db.saveShopOrder(req.body);
    if (!saved) {
      return res.status(400).json({ success: false, error: 'Valid order payload required' });
    }
    notifyAdminUsersPush({
      title: `New Shop Order · ${saved.id}`,
      body: `₹${saved.totalInr} (${saved.paymentMethod}) from ${saved.shipping?.fullName || 'Customer'}`,
      channelId: 'shop',
      data: { type: 'shop', orderId: saved.id },
    });
    return res.json({ success: true, order: saved });
  });

  app.post('/api/shop/orders/:id/confirm-payment', (req, res) => {
    if (!requireShopAdmin(req, res)) return;
    const updated = db.confirmShopOrderPayment(req.params.id, req.body?.transactionId);
    if (!updated) return res.status(404).json({ success: false, error: 'Order not found' });
    notifyUserPush(updated.userId, {
      title: `Payment Confirmed · ${updated.id}`,
      body: `₹${updated.totalInr} payment verified. Your cricket gear is being prepared!`,
      channelId: 'shop',
      data: { type: 'shop', orderId: updated.id },
    });
    return res.json({ success: true, order: updated });
  });

  app.post('/api/shop/orders/:id/advance', (req, res) => {
    if (!requireShopAdmin(req, res)) return;
    const updated = db.advanceShopOrderStatus(req.params.id);
    if (!updated) return res.status(404).json({ success: false, error: 'Order not found' });
    notifyUserPush(updated.userId, {
      title: `Order ${updated.status} · ${updated.id}`,
      body: `Your Cricket Shop order is now ${updated.status}.`,
      channelId: 'shop',
      data: { type: 'shop', orderId: updated.id },
    });
    return res.json({ success: true, order: updated });
  });

  app.post('/api/shop/orders/:id/cancel', (req, res) => {
    const allOrders = db.getShopOrders(undefined, true);
    const existing = allOrders.find((o) => o.id === req.params.id);
    if (!existing) return res.status(404).json({ success: false, error: 'Order not found' });
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const isAdmin = Boolean(paymentService.verifyAdminToken(token));
    const requesterUserId = String(req.body?.userId || '').trim();
    if (!isAdmin && existing.userId && requesterUserId !== existing.userId) {
      return res.status(403).json({ success: false, error: 'Only the buyer or Admin can cancel this order.' });
    }
    const updated = db.cancelShopOrder(req.params.id);
    return res.json({ success: true, order: updated });
  });

  // 14. GROUND REGISTRATION & SLOT BOOKINGS
  app.get('/api/ground-listings', (req, res) => {
    const listings = db.getGroundListings();
    return res.json({ success: true, count: listings.length, listings });
  });

  app.post('/api/ground-listings', (req, res) => {
    const saved = db.saveGroundListing(req.body);
    if (!saved) {
      return res.status(400).json({ success: false, error: 'id, name, and city are required' });
    }
    return res.json({ success: true, listing: saved });
  });

  app.get('/api/ground-bookings', (req, res) => {
    const bookings = db.getGroundBookings();
    return res.json({ success: true, count: bookings.length, bookings });
  });

  app.post('/api/ground-bookings', (req, res) => {
    const result = db.createGroundBooking(req.body);
    if (result.error) {
      return res.status(400).json({ success: false, error: result.error });
    }
    if (result.conflict) {
      return res.status(409).json({
        success: false,
        error: 'This date and time slot is already booked.',
      });
    }
    const groundListing = db.getGroundListings().find((g) => g.id === result.booking.groundId);
    if (groundListing?.ownerUserId && groundListing.ownerUserId !== result.booking.bookedByUserId) {
      notifyUserPush(groundListing.ownerUserId, {
        title: `New Ground Booking · ${result.booking.groundName}`,
        body: `${result.booking.bookedByName} booked ${result.booking.date} (${result.booking.slotLabel})`,
        channelId: 'shop',
        data: { type: 'ground', groundId: result.booking.groundId },
      });
    }
    return res.json({ success: true, booking: result.booking });
  });

  app.post('/api/ground-bookings/:id/cancel', (req, res) => {
    const updated = db.cancelGroundBooking(req.params.id);
    if (!updated) return res.status(404).json({ success: false, error: 'Booking not found' });
    return res.json({ success: true, booking: updated });
  });

  // 14b. AI CRICKET JERSEY STUDIO
  function requireJerseyUser(req, res) {
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const userSession = paymentService.verifyUserToken(token) || paymentService.verifyAdminToken(token);
    if (!userSession?.playerId) {
      res.status(401).json({
        success: false,
        error: 'Authentication required to generate or access private jersey designs.',
      });
      return null;
    }
    return userSession;
  }

  app.get('/api/jersey-studio/teams', (req, res) => {
    const q = String(req.query.q || '').trim();
    const teams = jerseyTeamResolver.searchCricketTeams(q, 20);
    return res.json({ success: true, count: teams.length, teams });
  });

  app.post('/api/jersey-studio/resolve-team', (req, res) => {
    const { query, userSavedTeams } = req.body || {};
    const resolution = jerseyTeamResolver.resolveCricketTeam(query, userSavedTeams);
    return res.json({ success: true, ...resolution });
  });

  app.get('/api/jersey-studio/quota', (req, res) => {
    const session = requireJerseyUser(req, res);
    if (!session) return;
    const cfg = jerseyAiService.getAiConfig();
    const usage = db.getJerseyDailyUsage(session.playerId);
    return res.json({
      success: true,
      aiConfigured: cfg.isConfigured,
      provider: cfg.provider,
      modelIdentifier: cfg.modelIdentifier,
      usedToday: usage.count,
      dailyLimit: cfg.dailyQuota,
      remainingToday: Math.max(0, cfg.dailyQuota - usage.count),
    });
  });

  app.post('/api/jersey-studio/upload-asset', async (req, res) => {
    const session = requireJerseyUser(req, res);
    if (!session) return;
    const { designId, assetKind, dataUrl } = req.body || {};
    const uploaded = await jerseyStorageService.uploadJerseyAsset({
      userId: session.playerId,
      designId,
      assetKind,
      dataUrl,
    });
    if (!uploaded.success) {
      return res.status(400).json({ success: false, error: uploaded.error });
    }
    return res.json(uploaded);
  });

  app.get('/api/jersey-studio/assets/:userId/:fileName', (req, res) => {
    const filePath = jerseyStorageService.resolveLocalAssetPath(
      req.params.userId,
      req.params.fileName
    );
    if (!filePath) return res.status(404).end();
    return res.sendFile(filePath);
  });

  app.post('/api/jersey-studio/generate', async (req, res) => {
    const session = requireJerseyUser(req, res);
    if (!session) return;
    const { designId, ...input } = req.body || {};
    const result = await jerseyAiService.generateJerseyArtwork({
      userId: session.playerId,
      designId,
      input,
      db,
    });
    if (!result.success) {
      return res.status(result.statusCode || 500).json(result);
    }
    return res.json(result);
  });

  app.post('/api/jersey-studio/generate-360', async (req, res) => {
    const session = requireJerseyUser(req, res);
    if (!session) return;
    const { designId, imageUrl, meta } = req.body || {};
    const result = await jerseyAiService.generateJersey360Views({
      userId: session.playerId,
      designId,
      imageUrl,
      meta,
    });
    if (!result.success) {
      return res.status(result.statusCode || 500).json(result);
    }
    return res.json(result);
  });

  app.post('/api/jersey-studio/transcribe', async (req, res) => {
    const session = requireJerseyUser(req, res);
    if (!session) return;
    const { audioDataUrl, language } = req.body || {};
    const result = await jerseyAiService.transcribeJerseyVoiceAudio({ audioDataUrl, language });
    if (!result.success) {
      return res.status(result.statusCode || 500).json(result);
    }
    return res.json(result);
  });

  app.get('/api/jersey-studio/designs', (req, res) => {
    const session = requireJerseyUser(req, res);
    if (!session) return;
    const designs = db.getJerseyDesignsForUser(session.playerId);
    return res.json({ success: true, count: designs.length, designs });
  });

  app.post('/api/jersey-studio/designs', (req, res) => {
    const session = requireJerseyUser(req, res);
    if (!session) return;
    const payload = req.body?.design || req.body || {};
    if (!payload.id || !payload.teamName) {
      return res.status(400).json({ success: false, error: 'Design id and teamName are required.' });
    }
    const existing = db.getJerseyDesignById(payload.id);
    if (existing && existing.userId !== session.playerId) {
      return res.status(403).json({ success: false, error: 'You cannot overwrite another player design.' });
    }
    const saved = db.saveJerseyDesign({
      ...payload,
      userId: session.playerId,
    });
    return res.json({ success: true, design: saved });
  });

  app.patch('/api/jersey-studio/designs/:id', (req, res) => {
    const session = requireJerseyUser(req, res);
    if (!session) return;
    const existing = db.getJerseyDesignById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Design not found.' });
    }
    if (existing.userId !== session.playerId) {
      return res.status(403).json({ success: false, error: 'Unauthorized to modify this design.' });
    }
    const updates = req.body?.updates || req.body || {};
    const saved = db.saveJerseyDesign({
      ...existing,
      ...updates,
      id: existing.id,
      userId: session.playerId,
    });
    return res.json({ success: true, design: saved });
  });

  app.delete('/api/jersey-studio/designs/:id', async (req, res) => {
    const session = requireJerseyUser(req, res);
    if (!session) return;
    const existing = db.getJerseyDesignById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Design not found.' });
    }
    if (existing.userId !== session.playerId) {
      return res.status(403).json({ success: false, error: 'Unauthorized to delete this design.' });
    }
    db.deleteJerseyDesign(req.params.id, session.playerId);
    await jerseyStorageService.deleteUserDesignAssets(session.playerId, [
      existing.frontPreviewUrl,
      existing.backPreviewUrl,
      existing.teamLogoUrl,
      existing.sponsorLogoUrl,
      existing.referenceImageUrl,
    ]);
    return res.json({ success: true, deletedId: req.params.id });
  });

  // 15. CRICKET RULES & APP SUPPORT CHATBOT ASSISTANT
  app.post('/api/assistant/ask', async (req, res) => {
    const question = String(req.body?.question || '').trim();
    if (!question) {
      return res.status(400).json({ success: false, error: 'question is required' });
    }
    const geminiKey = process.env.GEMINI_API_KEY;
    if (geminiKey && typeof fetch === 'function') {
      try {
        const prompt =
          'You are the official Innings Cricket Umpire & App Support Assistant. ' +
          'Answer accurately according to MCC Laws of Cricket and ICC Playing Conditions (T20, ODI, Test), ' +
          'or explain how the Innings cricket app features work (Live Scoring, DLS, Tournaments, Grounds Booking, Shop, Team Chats). ' +
          'Keep your response clear, concise, structured with bullet points where helpful, and cite the relevant Law number.\n\nQuestion: ' +
          question;
        const aiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.2, maxOutputTokens: 512 },
            }),
          }
        );
        if (aiRes.ok) {
          const aiJson = await aiRes.json();
          const answer = aiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (answer) {
            return res.json({ success: true, answer, source: 'cloud' });
          }
        }
      } catch {
        // fall through to offline/client fallback
      }
    }
    return res.json({ success: true, answer: null, source: 'local-fallback' });
  });

  server = http.createServer(app);
} else {
  // Graceful pure Node.js HTTP fallback if express isn't yet installed
  server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ brand: 'Innings', status: 'ready', note: 'Run npm install in server directory' }));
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

          console.log(`[INNINGS WS] Spectator subscribed to match: ${currentMatchId}`);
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
        console.error('[INNINGS WS] Error handling socket message:', err.message);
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
  console.log(`   INNINGS - REAL-TIME BACKEND SERVER READY`);
  console.log(`   HTTP & REST API: http://localhost:${PORT}`);
  console.log(`   WebSocket URL:   ws://localhost:${PORT}`);
  console.log(`   Brand:           Innings`);
  console.log(`   Scorer Lock:     Active (Single ID Scoring Rule)`);
  console.log(`=======================================================`);
});

module.exports = { server, db, broadcastToSpectators };
