// ============================================================
// RYNO CRICKET DATABASE LAYER
// Dual-Mode: Supabase PostgreSQL Cloud + Automatic Local JSON Store
// ============================================================

const fs = require('fs');
const path = require('path');

let pg;
try {
  pg = require('pg');
} catch (e) {
  // pg optional until npm install
}

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'ryno_store.json');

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
};

class RynoDatabase {
  constructor() {
    this.memory = this.loadFromFile();
    this.pool = null;
    this.initPostgres();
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
            console.warn('[RYNO DB] PostgreSQL connection note (falling back to local storage):', err.message);
          } else {
            console.log('[RYNO DB] Connected to Supabase PostgreSQL at:', res.rows[0].now);
            this.syncFromPostgres();
          }
        });
      } catch (err) {
        console.warn('[RYNO DB] Could not initialize PostgreSQL pool:', err.message);
      }
    }
  }

  async syncFromPostgres() {
    if (!this.pool) return;
    try {
      // 1. Sync users
      const usersRes = await this.pool.query('SELECT * FROM ryno_users');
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
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        };
      }

      // 2. Sync matches
      const matchesRes = await this.pool.query('SELECT * FROM ryno_matches');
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
      const liveRes = await this.pool.query('SELECT * FROM ryno_live_broadcasts');
      for (const row of liveRes.rows) {
        this.memory.liveSnapshots[row.match_id] = {
          matchId: row.match_id,
          scorerId: row.scorer_id,
          payload: row.payload,
          updatedAt: row.updated_at,
        };
      }

      this.saveToFile();
      console.log(`[RYNO DB] Synced ${usersRes.rows.length} users and ${matchesRes.rows.length} matches from Supabase.`);
    } catch (err) {
      console.warn('[RYNO DB] Error syncing from Postgres:', err.message);
    }
  }

  loadFromFile() {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        return { ...INITIAL_DB, ...JSON.parse(raw) };
      }
    } catch (err) {
      console.warn('[RYNO DB] Could not read existing database file, creating fresh store.', err.message);
    }
    return { ...INITIAL_DB };
  }

  saveToFile() {
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(this.memory, null, 2), 'utf8');
    } catch (err) {
      console.error('[RYNO DB] Failed to save database to disk:', err.message);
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
    const user = {
      ...userData,
      id,
      updatedAt: new Date().toISOString(),
      createdAt: userData.createdAt || new Date().toISOString(),
    };
    this.memory.users[id] = user;
    this.saveToFile();

    // Async sync to Supabase PostgreSQL
    if (this.pool) {
      const q = `
        INSERT INTO ryno_users (id, phone, country_code, name, batting_style, bowling_style, role, jersey_number, city, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CURRENT_TIMESTAMP)
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          batting_style = EXCLUDED.batting_style,
          bowling_style = EXCLUDED.bowling_style,
          role = EXCLUDED.role,
          jersey_number = EXCLUDED.jersey_number,
          city = EXCLUDED.city,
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
      ]).catch((err) => console.warn('[RYNO DB] Postgres saveUser error:', err.message));
    }

    return user;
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
  saveOtp(phone, otpCode, expiresInMinutes = 10) {
    const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000).toISOString();
    const entry = {
      phone,
      code: String(otpCode),
      expiresAt,
      isUsed: false,
      createdAt: new Date().toISOString(),
    };
    this.memory.otps[phone] = entry;
    this.saveToFile();

    if (this.pool) {
      const q = `
        INSERT INTO ryno_otps (phone, otp_code, expires_at)
        VALUES ($1, $2, $3);
      `;
      this.pool.query(q, [phone, String(otpCode), expiresAt]).catch((err) =>
        console.warn('[RYNO DB] Postgres saveOtp error:', err.message)
      );
    }

    return entry;
  }

  verifyOtp(phone, otpCode) {
    const record = this.memory.otps[phone];
    if (!record) return { valid: false, reason: 'NO_OTP_FOUND' };
    if (record.isUsed) return { valid: false, reason: 'OTP_ALREADY_USED' };

    const isExpired = new Date(record.expiresAt).getTime() < Date.now();
    if (isExpired) return { valid: false, reason: 'OTP_EXPIRED' };

    const isMatch = String(record.code).trim() === String(otpCode).trim();
    if (!isMatch) return { valid: false, reason: 'INVALID_CODE' };

    record.isUsed = true;
    this.saveToFile();

    if (this.pool) {
      this.pool.query('UPDATE ryno_otps SET is_used = TRUE WHERE phone = $1 AND otp_code = $2', [
        phone,
        String(otpCode),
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
        INSERT INTO ryno_matches (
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
      ]).catch((err) => console.warn('[RYNO DB] Postgres saveMatch error:', err.message));
    }

    return match;
  }

  getMatch(id) {
    return this.memory.matches[id] || null;
  }

  getAllMatches() {
    return Object.values(this.memory.matches).sort(
      (a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime()
    );
  }

  // --- LIVE SPECTATOR BROADCAST SNAPSHOTS ---
  saveLiveSnapshot(matchId, payload, scorerId) {
    const match = this.memory.matches[matchId];
    if (match && match.scorer_id && scorerId && match.scorer_id !== scorerId) {
      return {
        success: false,
        error: 'SCORER_LOCK_VIOLATION',
        message: `Only assigned scorer (${match.scorer_name || match.scorer_id}) can broadcast live balls for this match.`,
      };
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
        INSERT INTO ryno_live_broadcasts (match_id, scorer_id, payload, updated_at)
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
        INSERT INTO ryno_balls (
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
}

module.exports = new RynoDatabase();
