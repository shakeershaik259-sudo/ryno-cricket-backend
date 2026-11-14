-- ============================================================
-- RYNO CRICKET DATABASE SCHEMA
-- PostgreSQL / Supabase / Neon / SQLite Compatible
-- ============================================================

-- 1. USERS & PLAYERS TABLE
-- Deterministic Phone-based Primary Keys (e.g. p_9876543210)
CREATE TABLE IF NOT EXISTS ryno_users (
    id VARCHAR(64) PRIMARY KEY,
    phone VARCHAR(20) NOT NULL UNIQUE,
    country_code VARCHAR(10) DEFAULT '+91',
    name VARCHAR(100) NOT NULL,
    batting_style VARCHAR(30) DEFAULT 'Right-hand bat',
    bowling_style VARCHAR(30) DEFAULT 'Right-arm medium',
    role VARCHAR(30) DEFAULT 'ALL_ROUNDER',
    jersey_number INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ryno_users_phone ON ryno_users(phone);
CREATE INDEX IF NOT EXISTS idx_ryno_users_name ON ryno_users(name);

-- 2. AUTHENTICATION & OTPS TABLE
CREATE TABLE IF NOT EXISTS ryno_otps (
    id SERIAL PRIMARY KEY,
    phone VARCHAR(20) NOT NULL,
    otp_code VARCHAR(10) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    is_used BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ryno_otps_phone ON ryno_otps(phone, expires_at);

-- 3. MATCHES TABLE
-- Stores match metadata and enforces exclusive SCORER LOCK (scorer_id)
CREATE TABLE IF NOT EXISTS ryno_matches (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    scorer_id VARCHAR(64) NOT NULL REFERENCES ryno_users(id),
    scorer_name VARCHAR(100) NOT NULL,
    scorer_phone VARCHAR(20),
    home_team_id VARCHAR(64) NOT NULL,
    home_team_name VARCHAR(100) NOT NULL,
    home_team_data JSONB NOT NULL,
    away_team_id VARCHAR(64) NOT NULL,
    away_team_name VARCHAR(100) NOT NULL,
    away_team_data JSONB NOT NULL,
    rules JSONB NOT NULL,
    toss JSONB NOT NULL,
    status VARCHAR(30) DEFAULT 'IN_PROGRESS',
    current_score VARCHAR(50) DEFAULT '0/0',
    current_overs VARCHAR(20) DEFAULT '0.0 ov',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ryno_matches_scorer ON ryno_matches(scorer_id);
CREATE INDEX IF NOT EXISTS idx_ryno_matches_status ON ryno_matches(status);

-- 4. BALL-BY-BALL EVENTS TABLE
CREATE TABLE IF NOT EXISTS ryno_balls (
    id VARCHAR(64) PRIMARY KEY,
    match_id VARCHAR(64) NOT NULL REFERENCES ryno_matches(id) ON DELETE CASCADE,
    innings_number INTEGER NOT NULL,
    over_number INTEGER NOT NULL,
    ball_number INTEGER NOT NULL,
    striker_id VARCHAR(64) NOT NULL,
    non_striker_id VARCHAR(64) NOT NULL,
    bowler_id VARCHAR(64) NOT NULL,
    runs INTEGER DEFAULT 0,
    extras_type VARCHAR(20),
    extras_runs INTEGER DEFAULT 0,
    is_wicket BOOLEAN DEFAULT FALSE,
    wicket_type VARCHAR(30),
    dismissed_player_id VARCHAR(64),
    commentary TEXT,
    event_timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ryno_balls_match ON ryno_balls(match_id, innings_number);

-- 5. LIVE SPECTATOR BROADCAST SNAPSHOTS
CREATE TABLE IF NOT EXISTS ryno_live_broadcasts (
    match_id VARCHAR(64) PRIMARY KEY REFERENCES ryno_matches(id) ON DELETE CASCADE,
    scorer_id VARCHAR(64) NOT NULL,
    payload JSONB NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ryno_live_updated ON ryno_live_broadcasts(updated_at);
