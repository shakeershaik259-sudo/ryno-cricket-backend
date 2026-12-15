/* global __dirname */
// ============================================================
// INNINGS CRICKET DATABASE LAYER
// Dual-Mode: Supabase PostgreSQL Cloud + Automatic Local JSON Store
// ============================================================

const fs = require('fs');
const path = require('path');

let pg;
try {
  pg = require('pg');
} catch {
  // pg optional until npm install
}

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'innings_store.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Initial empty DB structure
const INITIAL_DB = {
  users: {},
  otps: {},
  matches: {},
  balls: [],
  liveSnapshots: {},
  handovers: {},
  completedMatches: {},
  tournaments: {},
  teams: {},
  grounds: {},
  playerStats: {},
  chatMessages: {},
  challenges: {},
  shopOrders: {},
  shopCatalog: { overrides: {}, addedProducts: [], hiddenIds: [] },
  paymentSessions: {},
  groundListings: {},
  groundBookings: {},
  pushTokens: {},
  jerseyDesigns: {},
  jerseyDailyUsage: {},
};

class InningsDatabase {
  constructor() {
    this.memory = this.loadFromFile();
    this.liveFrames = new Map();
    this.pool = null;
    this.initPostgres();
    this.initSupabaseRest();
  }

  _getSupabaseConfig() {
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseKey || typeof fetch === 'undefined') return null;
    const headers = {
      'Content-Type': 'application/json',
      apikey: supabaseKey,
      Accept: 'application/json',
    };
    if (supabaseKey.startsWith('eyJ')) {
      headers.Authorization = `Bearer ${supabaseKey}`;
    }
    return { baseUrl: supabaseUrl.replace(/\/$/, ''), headers };
  }

  _postSupabaseRest(table, rows, extraHeaders = {}) {
    const cfg = this._getSupabaseConfig();
    if (!cfg) return;
    fetch(`${cfg.baseUrl}/rest/v1/${table}`, {
      method: 'POST',
      headers: {
        ...cfg.headers,
        Prefer: 'resolution=merge-duplicates',
        ...extraHeaders,
      },
      body: JSON.stringify(rows),
    })
      .then((res) => {
        if (!res.ok) {
          return res.text().then((t) => console.warn(`[INNINGS DB] Supabase ${table} sync notice:`, res.status, t));
        }
      })
      .catch((err) => console.warn(`[INNINGS DB] Supabase ${table} sync error:`, err.message));
  }

  initSupabaseRest() {
    const cfg = this._getSupabaseConfig();
    if (!cfg) return;
    console.log(`[INNINGS DB] Supabase Cloud REST API configured for: ${cfg.baseUrl}`);

    const fetchTable = (table, query = 'select=*') =>
      fetch(`${cfg.baseUrl}/rest/v1/${table}?${query}`, { headers: cfg.headers })
        .then((res) => (res.ok ? res.json() : []))
        .catch(() => []);

    Promise.all([
      fetchTable('innings_users', 'select=*&limit=500'),
      fetchTable('innings_completed_matches', 'select=*&is_deleted=eq.false&order=completed_at.desc&limit=200'),
      fetchTable('innings_tournaments', 'select=*&is_deleted=eq.false&order=updated_at.desc&limit=100'),
      fetchTable('innings_teams', 'select=*&is_deleted=eq.false&order=updated_at.desc&limit=200'),
      fetchTable('innings_grounds', 'select=*&order=last_used_at.desc&limit=200'),
      fetchTable('innings_player_stats', 'select=*&limit=500'),
      fetchTable('innings_handovers', 'select=*&limit=100'),
      fetchTable('innings_chat_messages', 'select=*&order=created_at.desc&limit=400'),
    ])
      .then(([users, completed, tournaments, teams, grounds, stats, handovers, chats]) => {
        let changed = false;
        if (Array.isArray(users) && users.length > 0) {
          for (const row of users) {
            this.memory.users[row.id] = {
              id: row.id,
              phone: row.phone,
              countryCode: row.country_code,
              name: row.name,
              battingStyle: row.batting_style,
              bowlingStyle: row.bowling_style,
              role: row.role,
              jerseyNumber: row.jersey_number,
              city: row.city,
              avatarUrl: row.avatar_url || undefined,
              preferences: row.preferences || undefined,
              careerSummary: row.career_summary || undefined,
              createdAt: row.created_at,
              updatedAt: row.updated_at,
            };
            changed = true;
          }
        }
        if (Array.isArray(completed)) {
          for (const row of completed) {
            if (row?.record?.id) {
              this.memory.completedMatches[row.id] = row.record;
              changed = true;
            }
          }
        }
        if (Array.isArray(tournaments)) {
          for (const row of tournaments) {
            if (row?.data?.id) {
              this.memory.tournaments[row.id] = row.data;
              changed = true;
            }
          }
        }
        if (Array.isArray(teams)) {
          for (const row of teams) {
            if (row?.data?.id) {
              this.memory.teams[row.id] = row.data;
              changed = true;
            }
          }
        }
        if (Array.isArray(grounds)) {
          for (const row of grounds) {
            if (row?.name) {
              this.memory.grounds[row.id] = {
                id: row.id,
                name: row.name,
                city: row.city || undefined,
                addedBy: row.added_by || undefined,
                matchesPlayed: row.matches_played || 0,
                lastUsedAt: row.last_used_at || row.updated_at,
              };
              changed = true;
            }
          }
        }
        if (Array.isArray(stats)) {
          for (const row of stats) {
            if (row?.player_id) {
              this.memory.playerStats[row.player_id] = row;
              changed = true;
            }
          }
        }
        if (Array.isArray(handovers)) {
          for (const row of handovers) {
            if (row?.match_id && row?.bundle) {
              this.memory.handovers[row.match_id] = row.bundle;
              changed = true;
            }
          }
        }
        if (Array.isArray(chats)) {
          if (!this.memory.chatMessages) this.memory.chatMessages = {};
          for (const row of chats.slice().reverse()) {
            if (row?.room_id && (row?.message || row?.media_url || row?.poll_data || row?.is_deleted)) {
              if (!this.memory.chatMessages[row.room_id]) this.memory.chatMessages[row.room_id] = [];
              if (!this.memory.chatMessages[row.room_id].some((m) => m.id === row.id)) {
                this.memory.chatMessages[row.room_id].push({
                  id: row.id,
                  roomId: row.room_id,
                  roomType: row.room_type || 'team',
                  roomTitle: row.room_title || undefined,
                  senderId: row.sender_id,
                  senderName: row.sender_name,
                  senderRole: row.sender_role || undefined,
                  message: row.message || '',
                  messageType: row.message_type || 'text',
                  mediaUrl: row.media_url || undefined,
                  mediaDurationMs: typeof row.media_duration_ms === 'number' ? row.media_duration_ms : undefined,
                  replyTo: row.reply_to || undefined,
                  reactions: row.reactions || undefined,
                  pollData: row.poll_data || undefined,
                  isPinned: Boolean(row.is_pinned),
                  isDeleted: Boolean(row.is_deleted),
                  deliveryStatus: 'sent',
                  createdAt: row.created_at,
                  updatedAt: row.updated_at || row.created_at,
                });
                changed = true;
              }
            }
          }
        }
        if (changed) {
          this.saveToFile();
          console.log('[INNINGS DB] Hydrated database snapshot from Supabase Cloud REST.');
        }
      })
      .catch((err) => {
        console.warn('[INNINGS DB] Supabase REST initial sync notice:', err.message);
      });
  }

  initPostgres() {
    const dbUrl = process.env.DATABASE_URL;
    if (dbUrl && pg) {
      try {
        this.pool = new pg.Pool({
          connectionString: dbUrl,
          ssl: { rejectUnauthorized: false },
        });

        this.pool.query('SELECT NOW()', (err, res) => {
          if (err) {
            console.warn('[INNINGS DB] PostgreSQL connection note (falling back to local storage):', err.message);
          } else {
            console.log('[INNINGS DB] Connected to Supabase PostgreSQL at:', res.rows[0].now);
            this.syncFromPostgres();
          }
        });
      } catch (err) {
        console.warn('[INNINGS DB] Could not initialize PostgreSQL pool:', err.message);
      }
    }
  }

  async syncFromPostgres() {
    if (!this.pool) return;
    try {
      // 1. Sync users
      const usersRes = await this.pool.query('SELECT * FROM innings_users');
      for (const row of usersRes.rows) {
        this.memory.users[row.id] = {
          id: row.id,
          phone: row.phone,
          countryCode: row.country_code,
          name: row.name,
          battingStyle: row.batting_style,
          bowlingStyle: row.bowling_style,
          role: row.role,
          jerseyNumber: row.jersey_number,
          city: row.city,
          avatarUrl: row.avatar_url || undefined,
          preferences: row.preferences || undefined,
          careerSummary: row.career_summary || undefined,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        };
      }

      // 2. Sync matches
      const matchesRes = await this.pool.query('SELECT * FROM innings_matches');
      for (const row of matchesRes.rows) {
        this.memory.matches[row.id] = {
          id: row.id,
          name: row.name,
          scorer_id: row.scorer_id,
          scorer_name: row.scorer_name,
          scorer_phone: row.scorer_phone,
          homeTeam: row.home_team_data,
          awayTeam: row.away_team_data,
          rules: row.rules,
          toss: row.toss,
          status: row.status,
          current_score: row.current_score,
          current_overs: row.current_overs,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        };
      }

      // 3. Sync live snapshots
      const liveRes = await this.pool.query('SELECT * FROM innings_live_broadcasts');
      for (const row of liveRes.rows) {
        this.memory.liveSnapshots[row.match_id] = {
          matchId: row.match_id,
          scorerId: row.scorer_id,
          payload: row.payload,
          updatedAt: row.updated_at,
        };
      }

      // 4. Sync completed matches, tournaments, teams, grounds, handovers, player stats
      const [compRes, tourneyRes, teamRes, groundRes, handoverRes, statsRes] = await Promise.all([
        this.pool.query('SELECT id, record FROM innings_completed_matches WHERE is_deleted = FALSE').catch(() => ({ rows: [] })),
        this.pool.query('SELECT id, data FROM innings_tournaments WHERE is_deleted = FALSE').catch(() => ({ rows: [] })),
        this.pool.query('SELECT id, data FROM innings_teams WHERE is_deleted = FALSE').catch(() => ({ rows: [] })),
        this.pool.query('SELECT * FROM innings_grounds').catch(() => ({ rows: [] })),
        this.pool.query('SELECT match_id, bundle FROM innings_handovers').catch(() => ({ rows: [] })),
        this.pool.query('SELECT * FROM innings_player_stats').catch(() => ({ rows: [] })),
      ]);

      for (const row of compRes.rows) {
        if (row?.record?.id) this.memory.completedMatches[row.id] = row.record;
      }
      for (const row of tourneyRes.rows) {
        if (row?.data?.id) this.memory.tournaments[row.id] = row.data;
      }
      for (const row of teamRes.rows) {
        if (row?.data?.id) this.memory.teams[row.id] = row.data;
      }
      for (const row of groundRes.rows) {
        if (row?.name) {
          this.memory.grounds[row.id] = {
            id: row.id,
            name: row.name,
            city: row.city || undefined,
            addedBy: row.added_by || undefined,
            matchesPlayed: row.matches_played || 0,
            lastUsedAt: row.last_used_at || row.updated_at,
          };
        }
      }
      for (const row of handoverRes.rows) {
        if (row?.match_id && row?.bundle) this.memory.handovers[row.match_id] = row.bundle;
      }
      for (const row of statsRes.rows) {
        if (row?.player_id) this.memory.playerStats[row.player_id] = row;
      }

      this.saveToFile();
      console.log(`[INNINGS DB] Synced ${usersRes.rows.length} users, ${compRes.rows.length} archives, ${statsRes.rows.length} player stats from Postgres.`);
    } catch (err) {
      console.warn('[INNINGS DB] Error syncing from Postgres:', err.message);
    }
  }

  loadFromFile() {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        return { ...INITIAL_DB, ...JSON.parse(raw) };
      }
    } catch (err) {
      console.warn('[INNINGS DB] Could not read existing database file, creating fresh store.', err.message);
    }
    return { ...INITIAL_DB };
  }

  saveToFile() {
    try {
      const tmpFile = `${DB_FILE}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(this.memory, null, 2), 'utf8');
      fs.renameSync(tmpFile, DB_FILE);
    } catch (err) {
      try {
        fs.writeFileSync(DB_FILE, JSON.stringify(this.memory, null, 2), 'utf8');
      } catch (innerErr) {
        console.error('[INNINGS DB] Failed to save database to disk:', innerErr.message || err.message);
      }
    }
  }

  // --- USER / PLAYER REPOSITORY ---
  createPlayerIdFromPhone(phone) {
    const digits = String(phone).replace(/\D/g, '');
    const normalized = digits.length > 10 ? digits.slice(-10) : digits;
    return `p_${normalized}`;
  }

  findUserByPhone(phone) {
    const targetId = this.createPlayerIdFromPhone(phone);
    return this.memory.users[targetId] || null;
  }

  findUserById(id) {
    return this.memory.users[id] || null;
  }

  saveUser(userData) {
    const id = userData.id || this.createPlayerIdFromPhone(userData.phone);
    const existing = this.memory.users[id] || {};
    const user = {
      ...existing,
      ...userData,
      id,
      updatedAt: new Date().toISOString(),
      createdAt: existing.createdAt || userData.createdAt || new Date().toISOString(),
    };
    this.memory.users[id] = user;
    this.saveToFile();

    // Async sync to Supabase PostgreSQL
    if (this.pool) {
      const q = `
        INSERT INTO innings_users (id, phone, country_code, name, batting_style, bowling_style, role, jersey_number, city, avatar_url, preferences, career_summary, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, CURRENT_TIMESTAMP)
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          batting_style = EXCLUDED.batting_style,
          bowling_style = EXCLUDED.bowling_style,
          role = EXCLUDED.role,
          jersey_number = EXCLUDED.jersey_number,
          city = EXCLUDED.city,
          avatar_url = COALESCE(EXCLUDED.avatar_url, innings_users.avatar_url),
          preferences = COALESCE(EXCLUDED.preferences, innings_users.preferences),
          career_summary = COALESCE(EXCLUDED.career_summary, innings_users.career_summary),
          updated_at = CURRENT_TIMESTAMP;
      `;
      this.pool.query(q, [
        user.id,
        user.phone,
        user.countryCode || '+91',
        user.name,
        user.battingStyle || 'Right-hand bat',
        user.bowlingStyle || 'Right-arm medium',
        user.role || 'ALL_ROUNDER',
        user.jerseyNumber || null,
        user.city || null,
        user.avatarUrl || null,
        JSON.stringify(user.preferences || {}),
        JSON.stringify(user.careerSummary || {}),
      ]).catch((err) => console.warn('[INNINGS DB] Postgres saveUser error:', err.message));
    }

    // Async sync to Supabase REST API if configured
    this._postSupabaseRest('innings_users', {
      id: user.id,
      phone: user.phone,
      country_code: user.countryCode || '+91',
      name: user.name,
      batting_style: user.battingStyle || 'Right-hand bat',
      bowling_style: user.bowlingStyle || 'Right-arm medium',
      role: user.role || 'ALL_ROUNDER',
      jersey_number: user.jerseyNumber || null,
      city: user.city || null,
      avatar_url: user.avatarUrl || null,
      preferences: user.preferences || {},
      career_summary: user.careerSummary || {},
      updated_at: user.updatedAt,
    });

    return user;
  }

  updateUserPreferences(userId, preferences) {
    const existing = this.memory.users[userId];
    if (!existing) return null;
    const mergedPrefs = { ...(existing.preferences || {}), ...(preferences || {}) };
    const updated = {
      ...existing,
      preferences: mergedPrefs,
      updatedAt: new Date().toISOString(),
    };
    this.memory.users[userId] = updated;
    this.saveToFile();

    if (this.pool) {
      this.pool
        .query('UPDATE innings_users SET preferences = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $1', [
          userId,
          JSON.stringify(mergedPrefs),
        ])
        .catch(() => {});
    }

    this._postSupabaseRest('innings_users', {
      id: userId,
      phone: existing.phone,
      name: existing.name,
      preferences: mergedPrefs,
      updated_at: updated.updatedAt,
    });

    return updated;
  }

  searchUsers(query) {
    const q = (query || '').trim().toLowerCase();
    if (!q) return Object.values(this.memory.users).slice(0, 50);

    const qDigits = q.replace(/\D/g, '');
    return Object.values(this.memory.users).filter((u) => {
      const matchName = u.name?.toLowerCase().includes(q);
      const matchPhone = qDigits && u.phone?.includes(qDigits);
      const matchId = u.id?.toLowerCase().includes(q);
      return Boolean(matchName || matchPhone || matchId);
    });
  }

  // --- OTP REPOSITORY ---
  getOtpRecord(phone) {
    return this.memory.otps[phone] || null;
  }

  saveOtp(phone, otpCodeOrHash, expiresInMinutes = 10, meta = {}) {
    const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000).toISOString();
    const isHashed = Boolean(meta.isHashed);
    const entry = {
      phone,
      code: isHashed ? undefined : String(otpCodeOrHash),
      codeHash: isHashed ? String(otpCodeOrHash) : undefined,
      provider: meta.provider || 'dev_fallback',
      usesProviderCheck: Boolean(meta.usesProviderCheck),
      attempts: 0,
      maxAttempts: 5,
      expiresAt,
      isUsed: false,
      createdAt: new Date().toISOString(),
    };
    this.memory.otps[phone] = entry;
    this.saveToFile();

    if (this.pool) {
      const q = `
        INSERT INTO innings_otps (phone, otp_code, expires_at)
        VALUES ($1, $2, $3);
      `;
      const storedCode = isHashed ? String(otpCodeOrHash).slice(0, 12) : String(otpCodeOrHash);
      this.pool.query(q, [phone, storedCode, expiresAt]).catch((err) =>
        console.warn('[INNINGS DB] Postgres saveOtp error:', err.message)
      );
    }

    return entry;
  }

  markOtpVerified(phone) {
    const record = this.memory.otps[phone];
    if (record) {
      record.isUsed = true;
      this.saveToFile();
    }
  }

  verifyOtp(phone, otpCode, hashVerifier) {
    const record = this.memory.otps[phone];
    if (!record) return { valid: false, reason: 'NO_OTP_FOUND' };
    if (record.isUsed) return { valid: false, reason: 'OTP_ALREADY_USED' };

    const isExpired = new Date(record.expiresAt).getTime() < Date.now();
    if (isExpired) return { valid: false, reason: 'OTP_EXPIRED' };

    if ((record.attempts || 0) >= (record.maxAttempts || 5)) {
      return { valid: false, reason: 'TOO_MANY_ATTEMPTS' };
    }

    const isMatch = record.codeHash && typeof hashVerifier === 'function'
      ? hashVerifier(record.codeHash)
      : String(record.code || '').trim() === String(otpCode).trim();

    if (!isMatch) {
      record.attempts = (record.attempts || 0) + 1;
      this.saveToFile();
      return { valid: false, reason: 'INVALID_CODE' };
    }

    record.isUsed = true;
    this.saveToFile();

    if (this.pool) {
      this.pool.query('UPDATE innings_otps SET is_used = TRUE WHERE phone = $1', [
        phone,
      ]).catch(() => {});
    }

    return { valid: true };
  }

  // --- MATCH REPOSITORY & SCORER LOCK ---
  saveMatch(matchData) {
    if (!matchData.id) {
      throw new Error('Match must have a unique ID');
    }

    const existing = this.memory.matches[matchData.id];
    // If existing and match has a scorer_id, enforce scorer immutability
    if (existing && existing.scorer_id && matchData.scorer_id && existing.scorer_id !== matchData.scorer_id) {
      throw new Error(`MATCH_SCORER_LOCKED: Match is already assigned to scorer ${existing.scorer_id}`);
    }

    const match = {
      ...existing,
      ...matchData,
      updatedAt: new Date().toISOString(),
      createdAt: existing?.createdAt || matchData.createdAt || new Date().toISOString(),
    };

    this.memory.matches[matchData.id] = match;
    this.saveToFile();

    if (this.pool) {
      const q = `
        INSERT INTO innings_matches (
          id, name, scorer_id, scorer_name, scorer_phone,
          home_team_id, home_team_name, home_team_data,
          away_team_id, away_team_name, away_team_data,
          rules, toss, status, current_score, current_overs, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8,
          $9, $10, $11,
          $12, $13, $14, $15, $16, CURRENT_TIMESTAMP
        ) ON CONFLICT (id) DO UPDATE SET
          status = EXCLUDED.status,
          current_score = EXCLUDED.current_score,
          current_overs = EXCLUDED.current_overs,
          updated_at = CURRENT_TIMESTAMP;
      `;
      this.pool.query(q, [
        match.id,
        match.name || `${match.homeTeam?.name || 'Home'} vs ${match.awayTeam?.name || 'Away'}`,
        match.scorer_id,
        match.scorer_name || 'Official Scorer',
        match.scorer_phone || null,
        match.homeTeam?.id || 'team-home',
        match.homeTeam?.name || 'Home Team',
        JSON.stringify(match.homeTeam || {}),
        match.awayTeam?.id || 'team-away',
        match.awayTeam?.name || 'Away Team',
        JSON.stringify(match.awayTeam || {}),
        JSON.stringify(match.rules || {}),
        JSON.stringify(match.toss || {}),
        match.status || 'IN_PROGRESS',
        match.current_score || '0/0',
        match.current_overs || '0.0 ov',
      ]).catch((err) => console.warn('[INNINGS DB] Postgres saveMatch error:', err.message));
    }

    return match;
  }

  getMatch(id) {
    return this.memory.matches[id] || null;
  }

  getAllMatches() {
    // Auto-populate matches from liveSnapshots if not already registered
    for (const [mId, snap] of Object.entries(this.memory.liveSnapshots || {})) {
      if (!this.memory.matches[mId] && snap?.payload) {
        this.memory.matches[mId] = {
          id: mId,
          name: snap.payload.title || `${snap.payload.battingTeamName || 'Home'} vs ${snap.payload.bowlingTeamName || 'Away'}`,
          scorer_id: snap.scorerId || 'official_scorer',
          scorer_name: snap.payload.scorerName || 'Official Scorer',
          status: snap.payload.status || 'LIVE',
          current_score: snap.payload.currentScore || '0/0',
          current_overs: snap.payload.overs || '0.0 ov',
          homeTeam: { name: snap.payload.battingTeamName || 'Team A' },
          awayTeam: { name: snap.payload.bowlingTeamName || 'Team B' },
          createdAt: snap.updatedAt || new Date().toISOString(),
          updatedAt: snap.updatedAt || new Date().toISOString(),
        };
      }
    }

    return Object.values(this.memory.matches).sort(
      (a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime()
    );
  }

  // --- LIVE SPECTATOR BROADCAST SNAPSHOTS ---
  sameScorerIdentity(a, b) {
    const rawA = String(a || '').trim();
    const rawB = String(b || '').trim();
    if (!rawA || !rawB) return false;
    if (rawA === rawB) return true;
    const digitsA = rawA.replace(/^p_/, '').replace(/\D/g, '').slice(-10);
    const digitsB = rawB.replace(/^p_/, '').replace(/\D/g, '').slice(-10);
    return digitsA.length === 10 && digitsA === digitsB;
  }

  saveLiveSnapshot(matchId, payload, scorerId) {
    let match = this.memory.matches[matchId];
    if (match && match.scorer_id && scorerId && !this.sameScorerIdentity(match.scorer_id, scorerId)) {
      return {
        success: false,
        error: 'SCORER_LOCK_VIOLATION',
        message: `Only assigned scorer (${match.scorer_name || match.scorer_id}) can broadcast live balls for this match.`,
      };
    }

    if (!match && payload) {
      match = {
        id: matchId,
        name: payload.title || `${payload.battingTeamName || 'Home'} vs ${payload.bowlingTeamName || 'Away'}`,
        scorer_id: scorerId || 'official_scorer',
        scorer_name: payload.scorerName || 'Official Scorer',
        status: payload.status || 'LIVE',
        current_score: payload.currentScore || '0/0',
        current_overs: payload.overs || '0.0 ov',
        homeTeam: { name: payload.battingTeamName || 'Team A' },
        awayTeam: { name: payload.bowlingTeamName || 'Team B' },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      this.memory.matches[matchId] = match;
    }

    const snapshot = {
      matchId,
      scorerId: scorerId || match?.scorer_id || 'system',
      payload,
      updatedAt: new Date().toISOString(),
    };

    this.memory.liveSnapshots[matchId] = snapshot;

    // Update match summary on match record
    if (match && payload) {
      match.current_score = payload.currentScore || match.current_score;
      match.current_overs = payload.overs || match.current_overs;
      match.status = payload.status || match.status;
      match.updatedAt = new Date().toISOString();
    }

    this.saveToFile();

    if (this.pool) {
      const q = `
        INSERT INTO innings_live_broadcasts (match_id, scorer_id, payload, updated_at)
        VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
        ON CONFLICT (match_id) DO UPDATE SET
          payload = EXCLUDED.payload,
          updated_at = CURRENT_TIMESTAMP;
      `;
      this.pool.query(q, [matchId, snapshot.scorerId, JSON.stringify(payload)]).catch(() => {});
    }

    return { success: true, snapshot };
  }

  getLiveSnapshot(matchId) {
    return this.memory.liveSnapshots[matchId]?.payload || null;
  }

  deleteLiveMatch(matchId) {
    if (!matchId) return false;
    let deleted = false;
    if (this.memory.liveSnapshots && this.memory.liveSnapshots[matchId]) {
      delete this.memory.liveSnapshots[matchId];
      deleted = true;
    }
    if (this.memory.matches && this.memory.matches[matchId]) {
      const status = this.memory.matches[matchId].status;
      if (status === 'LIVE' || status === 'INNINGS_BREAK') {
        delete this.memory.matches[matchId];
        deleted = true;
      }
    }
    this.liveFrames.delete(matchId);
    if (deleted) {
      this.saveToFile();
    }
    if (this.pool) {
      this.pool
        .query('DELETE FROM innings_live_broadcasts WHERE match_id = $1;', [matchId])
        .catch(() => {});
    }
    return deleted;
  }

  clearAllLiveMatches() {
    this.memory.liveSnapshots = {};
    if (this.memory.matches) {
      for (const [id, m] of Object.entries(this.memory.matches)) {
        if (m && (m.status === 'LIVE' || m.status === 'INNINGS_BREAK')) {
          delete this.memory.matches[id];
        }
      }
    }
    this.liveFrames.clear();
    this.saveToFile();
    if (this.pool) {
      this.pool.query('DELETE FROM innings_live_broadcasts;').catch(() => {});
    }
    return true;
  }

  saveLiveStream(matchId, stream) {
    const existing = this.memory.liveSnapshots[matchId];
    const isLive = Boolean(stream?.isStreaming);
    const updatedAt = new Date().toISOString();

    if (existing?.payload) {
      existing.payload = {
        ...existing.payload,
        stream,
        isCameraLive: isLive,
        lastUpdated: updatedAt,
      };
      existing.updatedAt = updatedAt;
      this.saveToFile();
    } else {
      this.memory.liveSnapshots[matchId] = {
        matchId,
        scorerId: 'camera_broadcaster',
        payload: {
          matchId,
          stream,
          isCameraLive: isLive,
          lastUpdated: updatedAt,
        },
        updatedAt,
      };
    }

    if (!isLive) {
      this.liveFrames.delete(matchId);
    }

    return { success: true, stream, isCameraLive: isLive, updatedAt };
  }

  saveLiveFrame(matchId, frameBase64, timestamp = Date.now()) {
    if (!matchId || !frameBase64) return null;
    const entry = {
      matchId,
      frame: frameBase64,
      timestamp: Number(timestamp) || Date.now(),
    };
    this.liveFrames.set(matchId, entry);

    const existing = this.memory.liveSnapshots[matchId];
    if (existing?.payload) {
      const currentStream = existing.payload.stream || { streamType: 'camera' };
      existing.payload.isCameraLive = true;
      existing.payload.stream = {
        ...currentStream,
        isStreaming: true,
        streamType: currentStream.streamType || 'camera',
        latestFrameTimestamp: entry.timestamp,
      };
    }

    return entry;
  }

  getLiveFrame(matchId) {
    return this.liveFrames.get(matchId) || null;
  }

  clearLiveFrame(matchId) {
    this.liveFrames.delete(matchId);
  }

  // --- MID-MATCH SCORER HANDOVER ---
  transferMatchScorer(matchId, handoverData) {
    if (!matchId || !handoverData?.newScorerId) {
      return { success: false, error: 'matchId and newScorerId are required' };
    }

    const match = this.memory.matches[matchId];
    const requestedFrom = handoverData.previousScorerId;
    if (match && match.scorer_id && requestedFrom && !this.sameScorerIdentity(match.scorer_id, requestedFrom)) {
      return {
        success: false,
        error: 'SCORER_LOCK_VIOLATION',
        message: `Only the active official scorer (${match.scorer_name || match.scorer_id}) can hand over scoring.`,
      };
    }

    if (match) {
      match.scorer_id = handoverData.newScorerId;
      match.scorer_name = handoverData.newScorerName || 'Official Scorer';
      match.scorer_phone = handoverData.newScorerPhone || match.scorer_phone || null;
      match.updatedAt = new Date().toISOString();
    }

    const liveSnap = this.memory.liveSnapshots[matchId];
    if (liveSnap) {
      liveSnap.scorerId = handoverData.newScorerId;
      if (liveSnap.payload) {
        liveSnap.payload.scorerId = handoverData.newScorerId;
        liveSnap.payload.scorerName = handoverData.newScorerName || liveSnap.payload.scorerName;
      }
      liveSnap.updatedAt = new Date().toISOString();
    }

    if (!this.memory.handovers) {
      this.memory.handovers = {};
    }
    const savedBundle = {
      ...handoverData,
      matchId,
      transferredAt: handoverData.transferredAt || new Date().toISOString(),
    };
    this.memory.handovers[matchId] = savedBundle;
    this.saveToFile();

    if (this.pool) {
      this.pool.query(
        'UPDATE innings_matches SET scorer_id = $2, scorer_name = $3, scorer_phone = $4, updated_at = CURRENT_TIMESTAMP WHERE id = $1',
        [matchId, handoverData.newScorerId, handoverData.newScorerName || 'Official Scorer', handoverData.newScorerPhone || null]
      ).catch(() => {});

      this.pool.query(
        `INSERT INTO innings_handovers (match_id, previous_scorer_id, new_scorer_id, new_scorer_name, new_scorer_phone, bundle, transferred_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)
         ON CONFLICT (match_id) DO UPDATE SET
           previous_scorer_id = EXCLUDED.previous_scorer_id,
           new_scorer_id = EXCLUDED.new_scorer_id,
           new_scorer_name = EXCLUDED.new_scorer_name,
           new_scorer_phone = EXCLUDED.new_scorer_phone,
           bundle = EXCLUDED.bundle,
           transferred_at = EXCLUDED.transferred_at,
           updated_at = CURRENT_TIMESTAMP`,
        [
          matchId,
          savedBundle.previousScorerId || null,
          savedBundle.newScorerId,
          savedBundle.newScorerName || null,
          savedBundle.newScorerPhone || null,
          JSON.stringify(savedBundle),
          savedBundle.transferredAt,
        ]
      ).catch(() => {});
    }

    this._postSupabaseRest('innings_handovers', {
      match_id: matchId,
      previous_scorer_id: savedBundle.previousScorerId || null,
      new_scorer_id: savedBundle.newScorerId,
      new_scorer_name: savedBundle.newScorerName || null,
      new_scorer_phone: savedBundle.newScorerPhone || null,
      bundle: savedBundle,
      transferred_at: savedBundle.transferredAt,
      updated_at: new Date().toISOString(),
    });

    return { success: true, handover: savedBundle };
  }

  getMatchHandover(matchId) {
    return (this.memory.handovers && this.memory.handovers[matchId]) || null;
  }

  // --- COMPLETED MATCHES ARCHIVE ---
  saveCompletedMatch(record) {
    if (!record?.id || !record?.setup) return null;
    if (!this.memory.completedMatches) this.memory.completedMatches = {};
    this.memory.completedMatches[record.id] = record;
    this.saveToFile();

    const title = record.setup.name || `${record.setup.homeTeam?.name || 'Home'} vs ${record.setup.awayTeam?.name || 'Away'}`;
    const homeScore = record.firstInnings ? `${record.firstInnings.totalRuns}/${record.firstInnings.wickets}` : null;
    const awayScore = record.secondInnings ? `${record.secondInnings.totalRuns}/${record.secondInnings.wickets}` : null;
    const completedAt = record.completedAt || new Date().toISOString();

    if (this.pool) {
      this.pool
        .query(
          `INSERT INTO innings_completed_matches (
             id, title, tournament_id, ground, match_format,
             home_team_id, home_team_name, away_team_id, away_team_name,
             home_score, away_score, winner_team_id, result_summary,
             potm_player_id, potm_player_name, scorer_id, record, is_deleted, completed_at, updated_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,FALSE,$18,CURRENT_TIMESTAMP)
           ON CONFLICT (id) DO UPDATE SET
             record = EXCLUDED.record,
             result_summary = EXCLUDED.result_summary,
             is_deleted = FALSE,
             completed_at = EXCLUDED.completed_at,
             updated_at = CURRENT_TIMESTAMP`,
          [
            record.id,
            title,
            record.setup.tournamentId || null,
            record.setup.ground || null,
            record.setup.rules?.format || null,
            record.setup.homeTeam?.id || null,
            record.setup.homeTeam?.name || null,
            record.setup.awayTeam?.id || null,
            record.setup.awayTeam?.name || null,
            homeScore,
            awayScore,
            record.result?.winnerTeamId || null,
            record.result?.summaryText || null,
            record.playerOfTheMatch?.playerId || null,
            record.playerOfTheMatch?.playerName || null,
            record.setup.scorerId || null,
            JSON.stringify(record),
            completedAt,
          ]
        )
        .catch(() => {});
    }

    this._postSupabaseRest('innings_completed_matches', {
      id: record.id,
      title,
      tournament_id: record.setup.tournamentId || null,
      ground: record.setup.ground || null,
      match_format: record.setup.rules?.format || null,
      home_team_id: record.setup.homeTeam?.id || null,
      home_team_name: record.setup.homeTeam?.name || null,
      away_team_id: record.setup.awayTeam?.id || null,
      away_team_name: record.setup.awayTeam?.name || null,
      home_score: homeScore,
      away_score: awayScore,
      winner_team_id: record.result?.winnerTeamId || null,
      result_summary: record.result?.summaryText || null,
      potm_player_id: record.playerOfTheMatch?.playerId || null,
      potm_player_name: record.playerOfTheMatch?.playerName || null,
      scorer_id: record.setup.scorerId || null,
      record,
      is_deleted: false,
      completed_at: completedAt,
      updated_at: new Date().toISOString(),
    });

    return record;
  }

  getCompletedMatches() {
    return Object.values(this.memory.completedMatches || {}).sort(
      (a, b) => (Date.parse(b.completedAt || '') || 0) - (Date.parse(a.completedAt || '') || 0)
    );
  }

  deleteCompletedMatch(matchId) {
    if (!matchId) return false;
    if (this.memory.completedMatches) {
      delete this.memory.completedMatches[matchId];
      this.saveToFile();
    }
    if (this.pool) {
      this.pool
        .query('UPDATE innings_completed_matches SET is_deleted = TRUE, updated_at = CURRENT_TIMESTAMP WHERE id = $1', [matchId])
        .catch(() => {});
    }
    this._postSupabaseRest('innings_completed_matches', {
      id: matchId,
      is_deleted: true,
      updated_at: new Date().toISOString(),
    });
    return true;
  }

  // --- PLAYER CAREER STATS ---
  savePlayerStatsBatch(statsEntries) {
    if (!Array.isArray(statsEntries) || statsEntries.length === 0) return [];
    if (!this.memory.playerStats) this.memory.playerStats = {};
    const nowIso = new Date().toISOString();
    const rows = [];

    for (const entry of statsEntries) {
      if (!entry?.playerId || !entry?.playerName) continue;
      const row = {
        player_id: entry.playerId,
        player_name: entry.playerName,
        team_name: entry.teamName || null,
        matches_played: Number(entry.matchesPlayed) || 0,
        innings_batted: Number(entry.inningsBatted) || 0,
        runs: Number(entry.runs) || 0,
        balls_faced: Number(entry.ballsFaced) || 0,
        highest_score: Number(entry.highestScore) || 0,
        fours: Number(entry.fours) || 0,
        sixes: Number(entry.sixes) || 0,
        not_outs: Number(entry.notOuts) || 0,
        fifties: Number(entry.fifties) || 0,
        hundreds: Number(entry.hundreds) || 0,
        batting_average: String(entry.battingAverage || '0.00'),
        strike_rate: String(entry.strikeRate || '0.00'),
        overs: String(entry.overs || '0.0'),
        legal_balls: Number(entry.legalBalls) || 0,
        maidens: Number(entry.maidens) || 0,
        runs_conceded: Number(entry.runsConceded) || 0,
        wickets: Number(entry.wickets) || 0,
        best_bowling: String(entry.bestBowling || '0/0'),
        economy: String(entry.economy || '0.00'),
        bowling_average: String(entry.bowlingAverage || '0.00'),
        potm_awards: Number(entry.potmAwards) || 0,
        batting_stats: entry.battingStats || null,
        bowling_stats: entry.bowlingStats || null,
        updated_at: nowIso,
      };
      this.memory.playerStats[row.player_id] = row;
      rows.push(row);

      if (this.memory.users[row.player_id]) {
        this.memory.users[row.player_id].careerSummary = {
          matches: row.matches_played,
          runs: row.runs,
          wickets: row.wickets,
          highestScore: row.highest_score,
          bestBowling: row.best_bowling,
          potmAwards: row.potm_awards,
        };
      }
    }

    this.saveToFile();

    if (this.pool) {
      for (const r of rows) {
        this.pool
          .query(
            `INSERT INTO innings_player_stats (
               player_id, player_name, team_name, matches_played, innings_batted,
               runs, balls_faced, highest_score, fours, sixes, not_outs, fifties, hundreds,
               batting_average, strike_rate, overs, legal_balls, maidens, runs_conceded,
               wickets, best_bowling, economy, bowling_average, potm_awards,
               batting_stats, bowling_stats, updated_at
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,CURRENT_TIMESTAMP)
             ON CONFLICT (player_id) DO UPDATE SET
               player_name = EXCLUDED.player_name,
               team_name = EXCLUDED.team_name,
               matches_played = EXCLUDED.matches_played,
               innings_batted = EXCLUDED.innings_batted,
               runs = EXCLUDED.runs,
               balls_faced = EXCLUDED.balls_faced,
               highest_score = EXCLUDED.highest_score,
               fours = EXCLUDED.fours,
               sixes = EXCLUDED.sixes,
               not_outs = EXCLUDED.not_outs,
               fifties = EXCLUDED.fifties,
               hundreds = EXCLUDED.hundreds,
               batting_average = EXCLUDED.batting_average,
               strike_rate = EXCLUDED.strike_rate,
               overs = EXCLUDED.overs,
               legal_balls = EXCLUDED.legal_balls,
               maidens = EXCLUDED.maidens,
               runs_conceded = EXCLUDED.runs_conceded,
               wickets = EXCLUDED.wickets,
               best_bowling = EXCLUDED.best_bowling,
               economy = EXCLUDED.economy,
               bowling_average = EXCLUDED.bowling_average,
               potm_awards = EXCLUDED.potm_awards,
               batting_stats = EXCLUDED.batting_stats,
               bowling_stats = EXCLUDED.bowling_stats,
               updated_at = CURRENT_TIMESTAMP`,
            [
              r.player_id,
              r.player_name,
              r.team_name,
              r.matches_played,
              r.innings_batted,
              r.runs,
              r.balls_faced,
              r.highest_score,
              r.fours,
              r.sixes,
              r.not_outs,
              r.fifties,
              r.hundreds,
              r.batting_average,
              r.strike_rate,
              r.overs,
              r.legal_balls,
              r.maidens,
              r.runs_conceded,
              r.wickets,
              r.best_bowling,
              r.economy,
              r.bowling_average,
              r.potm_awards,
              JSON.stringify(r.batting_stats),
              JSON.stringify(r.bowling_stats),
            ]
          )
          .catch(() => {});
      }
    }

    if (rows.length > 0) {
      this._postSupabaseRest('innings_player_stats', rows);
    }

    return rows;
  }

  getAllPlayerStats() {
    return Object.values(this.memory.playerStats || {}).sort((a, b) => (b.runs || 0) - (a.runs || 0));
  }

  getPlayerStatsById(playerId) {
    return (this.memory.playerStats && this.memory.playerStats[playerId]) || null;
  }

  // --- TOURNAMENTS ---
  saveTournament(tournament) {
    if (!tournament?.id || !tournament?.name) return null;
    if (!this.memory.tournaments) this.memory.tournaments = {};
    this.memory.tournaments[tournament.id] = tournament;
    this.saveToFile();

    const nowIso = new Date().toISOString();
    if (this.pool) {
      this.pool
        .query(
          `INSERT INTO innings_tournaments (id, name, format, overs, status, teams, fixtures, points_table, data, is_deleted, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,FALSE,$10,CURRENT_TIMESTAMP)
           ON CONFLICT (id) DO UPDATE SET
             name = EXCLUDED.name,
             status = EXCLUDED.status,
             teams = EXCLUDED.teams,
             fixtures = EXCLUDED.fixtures,
             points_table = EXCLUDED.points_table,
             data = EXCLUDED.data,
             is_deleted = FALSE,
             updated_at = CURRENT_TIMESTAMP`,
          [
            tournament.id,
            tournament.name,
            tournament.format || 'ROUND_ROBIN',
            tournament.overs || 20,
            tournament.status || 'ONGOING',
            JSON.stringify(tournament.teams || []),
            JSON.stringify(tournament.fixtures || []),
            JSON.stringify(tournament.pointsTable || []),
            JSON.stringify(tournament),
            tournament.createdAt || nowIso,
          ]
        )
        .catch(() => {});
    }

    this._postSupabaseRest('innings_tournaments', {
      id: tournament.id,
      name: tournament.name,
      format: tournament.format || 'ROUND_ROBIN',
      overs: tournament.overs || 20,
      status: tournament.status || 'ONGOING',
      teams: tournament.teams || [],
      fixtures: tournament.fixtures || [],
      points_table: tournament.pointsTable || [],
      data: tournament,
      is_deleted: false,
      created_at: tournament.createdAt || nowIso,
      updated_at: nowIso,
    });

    return tournament;
  }

  getTournaments() {
    return Object.values(this.memory.tournaments || {}).sort(
      (a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0)
    );
  }

  deleteTournament(tournamentId) {
    if (!tournamentId) return false;
    if (this.memory.tournaments) {
      delete this.memory.tournaments[tournamentId];
      this.saveToFile();
    }
    if (this.pool) {
      this.pool
        .query('UPDATE innings_tournaments SET is_deleted = TRUE, updated_at = CURRENT_TIMESTAMP WHERE id = $1', [tournamentId])
        .catch(() => {});
    }
    this._postSupabaseRest('innings_tournaments', {
      id: tournamentId,
      is_deleted: true,
      updated_at: new Date().toISOString(),
    });
    return true;
  }

  // --- TEAMS ---
  saveTeam(team) {
    if (!team?.id || !team?.name) return null;
    if (!this.memory.teams) this.memory.teams = {};
    this.memory.teams[team.id] = team;
    this.saveToFile();

    const nowIso = new Date().toISOString();
    if (this.pool) {
      this.pool
        .query(
          `INSERT INTO innings_teams (id, name, owner_id, players, data, is_deleted, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,FALSE,$6,CURRENT_TIMESTAMP)
           ON CONFLICT (id) DO UPDATE SET
             name = EXCLUDED.name,
             players = EXCLUDED.players,
             data = EXCLUDED.data,
             is_deleted = FALSE,
             updated_at = CURRENT_TIMESTAMP`,
          [
            team.id,
            team.name,
            team.ownerId || null,
            JSON.stringify(team.players || []),
            JSON.stringify(team),
            team.createdAt || nowIso,
          ]
        )
        .catch(() => {});
    }

    this._postSupabaseRest('innings_teams', {
      id: team.id,
      name: team.name,
      owner_id: team.ownerId || null,
      players: team.players || [],
      data: team,
      is_deleted: false,
      created_at: team.createdAt || nowIso,
      updated_at: nowIso,
    });

    return team;
  }

  getTeams() {
    return Object.values(this.memory.teams || {});
  }

  deleteTeam(teamId) {
    if (!teamId) return false;
    if (this.memory.teams) {
      delete this.memory.teams[teamId];
      this.saveToFile();
    }
    if (this.pool) {
      this.pool
        .query('UPDATE innings_teams SET is_deleted = TRUE, updated_at = CURRENT_TIMESTAMP WHERE id = $1', [teamId])
        .catch(() => {});
    }
    this._postSupabaseRest('innings_teams', {
      id: teamId,
      is_deleted: true,
      updated_at: new Date().toISOString(),
    });
    return true;
  }

  // --- GROUNDS ---
  saveGround(groundData) {
    const cleanName = String(groundData?.name || '').trim();
    if (!cleanName) return null;
    if (!this.memory.grounds) this.memory.grounds = {};
    const id = `grd_${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 96)}`;
    const existing = this.memory.grounds[id] || {};
    const nowIso = new Date().toISOString();
    const record = {
      id,
      name: cleanName,
      city: groundData?.city || existing.city || undefined,
      addedBy: groundData?.addedBy || existing.addedBy || undefined,
      matchesPlayed: (existing.matchesPlayed || 0) + (groundData?.incrementMatches ? 1 : 0),
      lastUsedAt: groundData?.lastUsedAt || nowIso,
    };
    this.memory.grounds[id] = record;
    this.saveToFile();

    if (this.pool) {
      this.pool
        .query(
          `INSERT INTO innings_grounds (id, name, city, added_by, matches_played, last_used_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,CURRENT_TIMESTAMP)
           ON CONFLICT (id) DO UPDATE SET
             city = COALESCE(EXCLUDED.city, innings_grounds.city),
             matches_played = GREATEST(innings_grounds.matches_played, EXCLUDED.matches_played),
             last_used_at = EXCLUDED.last_used_at,
             updated_at = CURRENT_TIMESTAMP`,
          [record.id, record.name, record.city || null, record.addedBy || null, record.matchesPlayed, record.lastUsedAt]
        )
        .catch(() => {});
    }

    this._postSupabaseRest('innings_grounds', {
      id: record.id,
      name: record.name,
      city: record.city || null,
      added_by: record.addedBy || null,
      matches_played: record.matchesPlayed,
      last_used_at: record.lastUsedAt,
      updated_at: nowIso,
    });

    return record;
  }

  getGrounds() {
    return Object.values(this.memory.grounds || {}).sort(
      (a, b) => (Date.parse(b.lastUsedAt || '') || 0) - (Date.parse(a.lastUsedAt || '') || 0)
    );
  }

  // --- BALL-BY-BALL LOG ---
  recordBall(ballData) {
    const entry = {
      id: `ball_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      ...ballData,
      createdAt: new Date().toISOString(),
    };
    this.memory.balls.push(entry);
    this.saveToFile();

    if (this.pool) {
      const q = `
        INSERT INTO innings_balls (
          id, match_id, innings_number, over_number, ball_number,
          striker_id, non_striker_id, bowler_id, runs,
          extras_type, extras_runs, is_wicket, wicket_type, commentary
        ) VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8, $9,
          $10, $11, $12, $13, $14
        );
      `;
      this.pool.query(q, [
        entry.id,
        entry.matchId,
        entry.inningsNumber || 1,
        entry.overNumber || 0,
        entry.ballNumber || 0,
        entry.strikerId || '',
        entry.nonStrikerId || '',
        entry.bowlerId || '',
        entry.runs || 0,
        entry.extrasType || null,
        entry.extrasRuns || 0,
        Boolean(entry.isWicket),
        entry.wicketType || null,
        entry.commentary || null,
      ]).catch(() => {});
    }

    return entry;
  }

  getBallsForMatch(matchId, inningsNumber = null) {
    return this.memory.balls.filter(
      (b) => b.matchId === matchId && (inningsNumber === null || b.inningsNumber === inningsNumber)
    );
  }

  // --- PRIVACY-SAFE TEAM & MATCH CHAT ---
  saveChatMessage(msg) {
    if (!msg?.roomId || !msg?.senderId || (!msg?.message && !msg?.mediaUrl && !msg?.pollData && !msg?.isDeleted)) return null;
    if (!this.memory.chatMessages) this.memory.chatMessages = {};
    if (!Array.isArray(this.memory.chatMessages[msg.roomId])) {
      this.memory.chatMessages[msg.roomId] = [];
    }

    const nowIso = new Date().toISOString();
    const sanitized = {
      id: msg.id || `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      roomId: String(msg.roomId).trim(),
      roomType: msg.roomType === 'match' ? 'match' : 'team',
      roomTitle: msg.roomTitle ? String(msg.roomTitle).trim() : undefined,
      senderId: String(msg.senderId).trim(),
      senderName: String(msg.senderName || 'Player').trim(),
      senderRole: msg.senderRole ? String(msg.senderRole).trim() : undefined,
      message: String(msg.message || '').trim().slice(0, 1000),
      messageType: msg.messageType || 'text',
      mediaUrl: msg.mediaUrl || undefined,
      mediaDurationMs: typeof msg.mediaDurationMs === 'number' ? msg.mediaDurationMs : undefined,
      replyTo: msg.replyTo || undefined,
      reactions: msg.reactions || undefined,
      pollData: msg.pollData || undefined,
      isPinned: Boolean(msg.isPinned),
      isDeleted: Boolean(msg.isDeleted),
      deliveryStatus: 'sent',
      createdAt: msg.createdAt || nowIso,
      updatedAt: msg.updatedAt || nowIso,
    };

    const roomList = this.memory.chatMessages[sanitized.roomId];
    const existingIdx = roomList.findIndex((m) => m.id === sanitized.id);
    if (existingIdx >= 0) {
      roomList[existingIdx] = { ...roomList[existingIdx], ...sanitized };
    } else {
      roomList.push(sanitized);
    }
    if (roomList.length > 200) {
      this.memory.chatMessages[sanitized.roomId] = roomList.slice(-200);
    }
    this.saveToFile();

    if (this.pool) {
      this.pool
        .query(
          `INSERT INTO innings_chat_messages (id, room_id, room_type, room_title, sender_id, sender_name, sender_role, message, message_type, media_url, media_duration_ms, reply_to, reactions, poll_data, is_pinned, is_deleted, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
           ON CONFLICT (id) DO UPDATE SET
             message = EXCLUDED.message,
             reactions = EXCLUDED.reactions,
             poll_data = EXCLUDED.poll_data,
             is_pinned = EXCLUDED.is_pinned,
             is_deleted = EXCLUDED.is_deleted,
             updated_at = EXCLUDED.updated_at`,
          [
            sanitized.id,
            sanitized.roomId,
            sanitized.roomType,
            sanitized.roomTitle || null,
            sanitized.senderId,
            sanitized.senderName,
            sanitized.senderRole || null,
            sanitized.message,
            sanitized.messageType,
            sanitized.mediaUrl || null,
            sanitized.mediaDurationMs ?? null,
            sanitized.replyTo ? JSON.stringify(sanitized.replyTo) : null,
            JSON.stringify(sanitized.reactions || {}),
            sanitized.pollData ? JSON.stringify(sanitized.pollData) : null,
            sanitized.isPinned,
            sanitized.isDeleted,
            sanitized.createdAt,
            sanitized.updatedAt,
          ]
        )
        .catch(() => {});
    }

    this._postSupabaseRest('innings_chat_messages', {
      id: sanitized.id,
      room_id: sanitized.roomId,
      room_type: sanitized.roomType,
      room_title: sanitized.roomTitle || null,
      sender_id: sanitized.senderId,
      sender_name: sanitized.senderName,
      sender_role: sanitized.senderRole || null,
      message: sanitized.message,
      message_type: sanitized.messageType,
      media_url: sanitized.mediaUrl || null,
      media_duration_ms: sanitized.mediaDurationMs ?? null,
      reply_to: sanitized.replyTo || null,
      reactions: sanitized.reactions || {},
      poll_data: sanitized.pollData || null,
      is_pinned: sanitized.isPinned,
      is_deleted: sanitized.isDeleted,
      created_at: sanitized.createdAt,
      updated_at: sanitized.updatedAt,
    });

    return sanitized;
  }

  updateChatMessage(roomId, msgId, updater) {
    const list = (this.memory.chatMessages && this.memory.chatMessages[roomId]) || [];
    const idx = list.findIndex((m) => m.id === msgId);
    if (idx < 0) return null;
    const nextMsg = updater({ ...list[idx] });
    if (!nextMsg) return null;
    nextMsg.updatedAt = new Date().toISOString();
    return this.saveChatMessage(nextMsg);
  }

  getChatMessages(roomId, limit = 150) {
    const list = (this.memory.chatMessages && this.memory.chatMessages[roomId]) || [];
    return list
      .slice()
      .sort((a, b) => (Date.parse(a.createdAt || '') || 0) - (Date.parse(b.createdAt || '') || 0))
      .slice(-limit);
  }

  // --- MATCH CHALLENGE BOARD ---
  saveChallenge(challenge) {
    if (!challenge?.hostTeamName || !challenge?.city || !challenge?.ground) return null;
    if (!this.memory.challenges) this.memory.challenges = {};
    const id = challenge.id || `chal_${Date.now()}`;
    const entry = {
      ...challenge,
      id,
      status: challenge.status || 'OPEN',
      createdAt: challenge.createdAt || new Date().toISOString(),
    };
    this.memory.challenges[id] = entry;
    this.saveToFile();
    return entry;
  }

  acceptChallenge(id, payload) {
    if (!this.memory.challenges || !this.memory.challenges[id]) return null;
    const existing = this.memory.challenges[id];
    const next = {
      ...existing,
      status: 'ACCEPTED',
      acceptedByTeamName: payload?.acceptedByTeamName || 'Challenger XI',
      acceptedByUserName: payload?.acceptedByUserName || 'Captain',
    };
    this.memory.challenges[id] = next;
    this.saveToFile();
    return next;
  }

  deleteChallenge(id) {
    if (!this.memory.challenges || !this.memory.challenges[id]) return false;
    this.memory.challenges[id] = { ...this.memory.challenges[id], status: 'CANCELLED' };
    this.saveToFile();
    return true;
  }

  getChallenges() {
    const map = this.memory.challenges || {};
    return Object.values(map)
      .filter((c) => c.status !== 'CANCELLED')
      .sort((a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0));
  }

  // --- CRICKET SHOP CLOUD ORDERS & PAYMENT SESSIONS ---
  savePaymentSession(session) {
    if (!session?.orderId) return null;
    if (!this.memory.paymentSessions) this.memory.paymentSessions = {};
    this.memory.paymentSessions[session.orderId] = session;
    this.saveToFile();
    return session;
  }

  getPaymentSession(orderId) {
    return (this.memory.paymentSessions || {})[orderId] || null;
  }

  deletePaymentSession(orderId) {
    if (this.memory.paymentSessions && this.memory.paymentSessions[orderId]) {
      delete this.memory.paymentSessions[orderId];
      this.saveToFile();
    }
  }

  hasShopUtrBeenUsed(utr) {
    const clean = String(utr || '').trim().toUpperCase();
    if (!clean) return false;
    const map = this.memory.shopOrders || {};
    return Object.values(map).some(
      (o) => String(o?.transactionId || '').trim().toUpperCase() === clean
    );
  }

  saveShopOrder(order) {
    if (!order?.id || !Array.isArray(order?.items)) return null;
    if (!this.memory.shopOrders) this.memory.shopOrders = {};
    const entry = {
      ...order,
      status: order.status || 'CONFIRMED',
      paymentStatus: order.paymentStatus || (order.paymentMethod === 'COD' ? 'COD_PENDING' : 'PAID'),
      createdAt: order.createdAt || new Date().toISOString(),
    };
    this.memory.shopOrders[entry.id] = entry;
    this.saveToFile();
    return entry;
  }

  confirmShopOrderPayment(orderId, transactionId) {
    if (!this.memory.shopOrders || !this.memory.shopOrders[orderId]) return null;
    const prev = this.memory.shopOrders[orderId];
    const updated = {
      ...prev,
      paymentStatus: 'PAID',
      transactionId: transactionId || prev.transactionId,
      paidAt: prev.paidAt || new Date().toISOString(),
    };
    this.memory.shopOrders[orderId] = updated;
    this.saveToFile();
    return updated;
  }

  advanceShopOrderStatus(orderId) {
    if (!this.memory.shopOrders || !this.memory.shopOrders[orderId]) return null;
    const prev = this.memory.shopOrders[orderId];
    if (prev.status === 'CANCELLED') return prev;
    const sequence = ['CONFIRMED', 'PACKED', 'DISPATCHED', 'DELIVERED'];
    const idx = sequence.indexOf(prev.status);
    if (idx < 0 || idx >= sequence.length - 1) return prev;
    const nextStatus = sequence[idx + 1];
    const updated = {
      ...prev,
      status: nextStatus,
      ...(nextStatus === 'DELIVERED' && prev.paymentMethod === 'COD'
        ? { paymentStatus: 'PAID', paidAt: prev.paidAt || new Date().toISOString() }
        : {}),
    };
    this.memory.shopOrders[orderId] = updated;
    this.saveToFile();
    return updated;
  }

  cancelShopOrder(orderId) {
    if (!this.memory.shopOrders || !this.memory.shopOrders[orderId]) return null;
    const prev = this.memory.shopOrders[orderId];
    const updated = {
      ...prev,
      status: 'CANCELLED',
      paymentStatus: prev.paymentStatus === 'PAID' ? 'REFUNDED' : prev.paymentStatus,
    };
    this.memory.shopOrders[orderId] = updated;
    this.saveToFile();
    return updated;
  }

  getShopCatalog() {
    const raw = this.memory.shopCatalog || {};
    return {
      overrides: raw.overrides && typeof raw.overrides === 'object' ? raw.overrides : {},
      addedProducts: Array.isArray(raw.addedProducts) ? raw.addedProducts : [],
      hiddenIds: Array.isArray(raw.hiddenIds) ? raw.hiddenIds : [],
    };
  }

  saveShopCatalog(state) {
    const clean = {
      overrides: state?.overrides && typeof state.overrides === 'object' ? state.overrides : {},
      addedProducts: Array.isArray(state?.addedProducts) ? state.addedProducts : [],
      hiddenIds: Array.isArray(state?.hiddenIds) ? state.hiddenIds : [],
    };
    this.memory.shopCatalog = clean;
    this.saveToFile();
    return clean;
  }

  getShopOrders(userId, includeAll = false) {
    const map = this.memory.shopOrders || {};
    return Object.values(map)
      .filter((o) => {
        if (includeAll) return true;
        if (!userId) return false;
        return o.userId === userId;
      })
      .sort((a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0));
  }

  // --- GROUND LISTINGS & DATE/TIME SLOT BOOKINGS ---
  getGroundListings() {
    const map = this.memory.groundListings || {};
    return Object.values(map).sort(
      (a, b) => (Date.parse(b.updatedAt || b.createdAt || '') || 0) - (Date.parse(a.updatedAt || a.createdAt || '') || 0)
    );
  }

  saveGroundListing(listing) {
    const cleanName = String(listing?.name || '').trim();
    const cleanCity = String(listing?.city || '').trim();
    if (!listing?.id || !cleanName || !cleanCity) return null;
    if (!this.memory.groundListings) this.memory.groundListings = {};
    const nowIso = new Date().toISOString();
    const existing = this.memory.groundListings[listing.id] || {};
    const entry = {
      ...existing,
      ...listing,
      name: cleanName,
      city: cleanCity,
      pricePerSlotInr: Math.max(0, Math.round(Number(listing.pricePerSlotInr) || 0)),
      createdAt: existing.createdAt || listing.createdAt || nowIso,
      updatedAt: nowIso,
    };
    this.memory.groundListings[entry.id] = entry;
    this.saveGround({ name: `${cleanName}, ${cleanCity}`, city: cleanCity, addedBy: entry.ownerName });
    this.saveToFile();
    return entry;
  }

  getGroundBookings() {
    const map = this.memory.groundBookings || {};
    return Object.values(map).sort(
      (a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0)
    );
  }

  createGroundBooking(booking) {
    if (!booking?.id || !booking?.groundId || !booking?.date || !booking?.slotId) {
      return { error: 'groundId, date, and slotId are required' };
    }
    if (!this.memory.groundBookings) this.memory.groundBookings = {};
    const duplicate = Object.values(this.memory.groundBookings).find(
      (b) =>
        b.status !== 'CANCELLED' &&
        b.groundId === booking.groundId &&
        b.date === booking.date &&
        b.slotId === booking.slotId
    );
    if (duplicate) {
      return { conflict: true, existing: duplicate };
    }
    const entry = {
      ...booking,
      status: booking.status || 'CONFIRMED',
      createdAt: booking.createdAt || new Date().toISOString(),
    };
    this.memory.groundBookings[entry.id] = entry;
    this.saveToFile();
    return { booking: entry };
  }

  cancelGroundBooking(bookingId) {
    if (!this.memory.groundBookings || !this.memory.groundBookings[bookingId]) return null;
    const updated = { ...this.memory.groundBookings[bookingId], status: 'CANCELLED' };
    this.memory.groundBookings[bookingId] = updated;
    this.saveToFile();
    return updated;
  }

  // --- EXPO PUSH NOTIFICATION TOKENS ---
  savePushToken(userId, token, platform = 'android') {
    const cleanUser = String(userId || '').trim();
    const cleanToken = String(token || '').trim();
    if (!cleanUser || !cleanToken.startsWith('ExponentPushToken')) return null;
    if (!this.memory.pushTokens) this.memory.pushTokens = {};
    const entry = {
      userId: cleanUser,
      token: cleanToken,
      platform: String(platform || 'android'),
      updatedAt: new Date().toISOString(),
    };
    this.memory.pushTokens[cleanUser] = entry;
    this.saveToFile();
    return entry;
  }

  getPushToken(userId) {
    if (!userId || !this.memory.pushTokens) return null;
    return this.memory.pushTokens[userId] || null;
  }

  getAllPushTokens() {
    if (!this.memory.pushTokens) return [];
    return Object.values(this.memory.pushTokens);
  }

  // --- AI CRICKET JERSEY STUDIO DESIGNS & QUOTAS ---
  _mapJerseyDesignRow(row) {
    if (!row) return null;
    const extra = row.extra_metadata && typeof row.extra_metadata === 'object' ? row.extra_metadata : {};
    return {
      id: row.id,
      userId: row.user_id,
      teamId: row.team_id || undefined,
      teamName: row.team_name,
      leagueName: row.league_name || undefined,
      designName: row.design_name,
      primaryColour: row.primary_colour,
      secondaryColour: row.secondary_colour,
      accentColour: row.accent_colour,
      jerseyType: row.jersey_type,
      collarType: row.collar_type,
      sleeveType: row.sleeve_type,
      patternType: row.pattern_type,
      playerName: row.player_name || '',
      playerNumber: row.player_number || '',
      teamLogoUrl: row.team_logo_url || undefined,
      sponsorLogoUrl: row.sponsor_logo_url || undefined,
      frontPreviewUrl: row.front_preview_url || undefined,
      backPreviewUrl: row.back_preview_url || undefined,
      generationPrompt: row.generation_prompt || undefined,
      modelIdentifier: row.model_identifier || 'innings-studio-concept-preview',
      isFavourite: Boolean(row.is_favourite),
      ...extra,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  getJerseyDesignsForUser(userId) {
    if (!userId) return [];
    const map = this.memory.jerseyDesigns || {};
    return Object.values(map)
      .filter((d) => d && d.userId === userId)
      .sort((a, b) => (Date.parse(b.updatedAt || b.createdAt || '') || 0) - (Date.parse(a.updatedAt || a.createdAt || '') || 0));
  }

  getJerseyDesignById(designId) {
    if (!designId || !this.memory.jerseyDesigns) return null;
    return this.memory.jerseyDesigns[designId] || null;
  }

  saveJerseyDesign(design) {
    if (!design?.id || !design?.userId || !design?.teamName) return null;
    if (!this.memory.jerseyDesigns) this.memory.jerseyDesigns = {};
    const nowIso = new Date().toISOString();
    const existing = this.memory.jerseyDesigns[design.id] || {};
    const entry = {
      ...existing,
      ...design,
      id: String(design.id),
      userId: String(design.userId),
      teamName: String(design.teamName).trim(),
      designName: String(design.designName || `${design.teamName} Kit`).trim(),
      primaryColour: String(design.primaryColour || '#0B1B36'),
      secondaryColour: String(design.secondaryColour || '#1E3A8A'),
      accentColour: String(design.accentColour || '#D6A23A'),
      jerseyType: String(design.jerseyType || 'SHORT_SLEEVE'),
      collarType: String(design.collarType || 'ROUND_NECK'),
      sleeveType: String(design.sleeveType || 'SHORT'),
      patternType: String(design.patternType || 'MODERN'),
      playerName: String(design.playerName || ''),
      playerNumber: String(design.playerNumber || ''),
      modelIdentifier: String(design.modelIdentifier || 'innings-studio-concept-preview'),
      isFavourite: Boolean(design.isFavourite),
      createdAt: existing.createdAt || design.createdAt || nowIso,
      updatedAt: nowIso,
    };

    this.memory.jerseyDesigns[entry.id] = entry;
    this.saveToFile();

    const extraMetadata = {
      nickname: entry.nickname || undefined,
      stylePreset: entry.stylePreset || undefined,
      referenceImageUrl: entry.referenceImageUrl || undefined,
      referenceInstruction: entry.referenceInstruction || undefined,
      designNotes: entry.designNotes || undefined,
      aiGenerated: Boolean(entry.aiGenerated),
      isVerifiedTeam: Boolean(entry.isVerifiedTeam),
      aiDisclaimer: entry.aiDisclaimer || undefined,
    };

    if (this.pool) {
      this.pool
        .query(
          `INSERT INTO jersey_designs (
            id, user_id, team_id, team_name, league_name, design_name,
            primary_colour, secondary_colour, accent_colour, jersey_type, collar_type,
            sleeve_type, pattern_type, player_name, player_number, team_logo_url,
            sponsor_logo_url, front_preview_url, back_preview_url, generation_prompt,
            model_identifier, is_favourite, extra_metadata, created_at, updated_at
          ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25
          )
          ON CONFLICT (id) DO UPDATE SET
            team_id = EXCLUDED.team_id,
            team_name = EXCLUDED.team_name,
            league_name = EXCLUDED.league_name,
            design_name = EXCLUDED.design_name,
            primary_colour = EXCLUDED.primary_colour,
            secondary_colour = EXCLUDED.secondary_colour,
            accent_colour = EXCLUDED.accent_colour,
            jersey_type = EXCLUDED.jersey_type,
            collar_type = EXCLUDED.collar_type,
            sleeve_type = EXCLUDED.sleeve_type,
            pattern_type = EXCLUDED.pattern_type,
            player_name = EXCLUDED.player_name,
            player_number = EXCLUDED.player_number,
            team_logo_url = EXCLUDED.team_logo_url,
            sponsor_logo_url = EXCLUDED.sponsor_logo_url,
            front_preview_url = EXCLUDED.front_preview_url,
            back_preview_url = EXCLUDED.back_preview_url,
            generation_prompt = EXCLUDED.generation_prompt,
            model_identifier = EXCLUDED.model_identifier,
            is_favourite = EXCLUDED.is_favourite,
            extra_metadata = EXCLUDED.extra_metadata,
            updated_at = CURRENT_TIMESTAMP`,
          [
            entry.id,
            entry.userId,
            entry.teamId || null,
            entry.teamName,
            entry.leagueName || null,
            entry.designName,
            entry.primaryColour,
            entry.secondaryColour,
            entry.accentColour,
            entry.jerseyType,
            entry.collarType,
            entry.sleeveType,
            entry.patternType,
            entry.playerName,
            entry.playerNumber,
            entry.teamLogoUrl || null,
            entry.sponsorLogoUrl || null,
            entry.frontPreviewUrl || null,
            entry.backPreviewUrl || null,
            entry.generationPrompt || null,
            entry.modelIdentifier,
            entry.isFavourite,
            JSON.stringify(extraMetadata),
            entry.createdAt,
            entry.updatedAt,
          ]
        )
        .catch(() => {});
    }

    return entry;
  }

  deleteJerseyDesign(designId, userId) {
    if (!designId || !this.memory.jerseyDesigns) return null;
    const existing = this.memory.jerseyDesigns[designId];
    if (!existing || existing.userId !== userId) return null;
    delete this.memory.jerseyDesigns[designId];
    this.saveToFile();
    if (this.pool) {
      this.pool
        .query('DELETE FROM jersey_designs WHERE id = $1 AND user_id = $2', [designId, userId])
        .catch(() => {});
    }
    return existing;
  }

  _todayDateKey() {
    return new Date().toISOString().slice(0, 10);
  }

  getJerseyDailyUsage(userId) {
    const key = `${userId}::${this._todayDateKey()}`;
    const map = this.memory.jerseyDailyUsage || {};
    return { count: Number(map[key] || 0), date: this._todayDateKey() };
  }

  incrementJerseyDailyUsage(userId) {
    const dateKey = this._todayDateKey();
    const key = `${userId}::${dateKey}`;
    if (!this.memory.jerseyDailyUsage) this.memory.jerseyDailyUsage = {};
    const nextCount = Number(this.memory.jerseyDailyUsage[key] || 0) + 1;
    this.memory.jerseyDailyUsage[key] = nextCount;
    this.saveToFile();
    if (this.pool) {
      this.pool
        .query(
          `INSERT INTO jersey_generation_usage (user_id, usage_date, generation_count, updated_at)
           VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
           ON CONFLICT (user_id, usage_date) DO UPDATE SET
             generation_count = $3,
             updated_at = CURRENT_TIMESTAMP`,
          [userId, dateKey, nextCount]
        )
        .catch(() => {});
    }
    return nextCount;
  }
}

module.exports = new InningsDatabase();
