-- ============================================================
-- INNINGS CRICKET DATABASE SCHEMA
-- PostgreSQL / Supabase / Neon / SQLite Compatible
-- ============================================================

-- 1. USERS & PLAYERS TABLE
-- Deterministic Phone-based Primary Keys (e.g. p_9876543210)
CREATE TABLE IF NOT EXISTS innings_users (
    id VARCHAR(64) PRIMARY KEY,
    phone VARCHAR(20) NOT NULL UNIQUE,
    country_code VARCHAR(10) DEFAULT '+91',
    name VARCHAR(100) NOT NULL,
    batting_style VARCHAR(30) DEFAULT 'Right-hand bat',
    bowling_style VARCHAR(30) DEFAULT 'Right-arm medium',
    role VARCHAR(30) DEFAULT 'ALL_ROUNDER',
    jersey_number INTEGER,
    city VARCHAR(100),
    avatar_url TEXT,
    is_profile_complete BOOLEAN DEFAULT TRUE,
    preferences JSONB DEFAULT '{}'::jsonb,
    career_summary JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Safe migrations for existing innings_users installations
ALTER TABLE innings_users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE innings_users ADD COLUMN IF NOT EXISTS is_profile_complete BOOLEAN DEFAULT TRUE;
ALTER TABLE innings_users ADD COLUMN IF NOT EXISTS preferences JSONB DEFAULT '{}'::jsonb;
ALTER TABLE innings_users ADD COLUMN IF NOT EXISTS career_summary JSONB DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_innings_users_phone ON innings_users(phone);
CREATE INDEX IF NOT EXISTS idx_innings_users_name ON innings_users(name);

-- 1b. PLAYER CAREER STATS TABLE
CREATE TABLE IF NOT EXISTS innings_player_stats (
    player_id VARCHAR(64) PRIMARY KEY,
    player_name VARCHAR(120) NOT NULL,
    team_name VARCHAR(120),
    matches_played INTEGER DEFAULT 0,
    innings_batted INTEGER DEFAULT 0,
    runs INTEGER DEFAULT 0,
    balls_faced INTEGER DEFAULT 0,
    highest_score INTEGER DEFAULT 0,
    fours INTEGER DEFAULT 0,
    sixes INTEGER DEFAULT 0,
    not_outs INTEGER DEFAULT 0,
    fifties INTEGER DEFAULT 0,
    hundreds INTEGER DEFAULT 0,
    batting_average VARCHAR(20) DEFAULT '0.00',
    strike_rate VARCHAR(20) DEFAULT '0.00',
    overs VARCHAR(20) DEFAULT '0.0',
    legal_balls INTEGER DEFAULT 0,
    maidens INTEGER DEFAULT 0,
    runs_conceded INTEGER DEFAULT 0,
    wickets INTEGER DEFAULT 0,
    best_bowling VARCHAR(20) DEFAULT '0/0',
    economy VARCHAR(20) DEFAULT '0.00',
    bowling_average VARCHAR(20) DEFAULT '0.00',
    potm_awards INTEGER DEFAULT 0,
    batting_stats JSONB,
    bowling_stats JSONB,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_innings_player_stats_name ON innings_player_stats(player_name);
CREATE INDEX IF NOT EXISTS idx_innings_player_stats_runs ON innings_player_stats(runs DESC);
CREATE INDEX IF NOT EXISTS idx_innings_player_stats_wickets ON innings_player_stats(wickets DESC);

-- 2. AUTHENTICATION & OTPS TABLE
CREATE TABLE IF NOT EXISTS innings_otps (
    id SERIAL PRIMARY KEY,
    phone VARCHAR(20) NOT NULL,
    otp_code VARCHAR(10) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    is_used BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_innings_otps_phone ON innings_otps(phone, expires_at);

-- 3. MATCHES TABLE
-- Stores match metadata and enforces exclusive SCORER LOCK (scorer_id)
CREATE TABLE IF NOT EXISTS innings_matches (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    scorer_id VARCHAR(64) NOT NULL,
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

CREATE INDEX IF NOT EXISTS idx_innings_matches_scorer ON innings_matches(scorer_id);
CREATE INDEX IF NOT EXISTS idx_innings_matches_status ON innings_matches(status);

-- 4. BALL-BY-BALL EVENTS TABLE
CREATE TABLE IF NOT EXISTS innings_balls (
    id VARCHAR(64) PRIMARY KEY,
    match_id VARCHAR(64) NOT NULL,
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

CREATE INDEX IF NOT EXISTS idx_innings_balls_match ON innings_balls(match_id, innings_number);

-- 5. LIVE SPECTATOR BROADCAST SNAPSHOTS
CREATE TABLE IF NOT EXISTS innings_live_broadcasts (
    match_id VARCHAR(64) PRIMARY KEY,
    scorer_id VARCHAR(64) NOT NULL,
    payload JSONB NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_innings_live_updated ON innings_live_broadcasts(updated_at);

-- 6. COMPLETED MATCHES ARCHIVE (FULL RECORD & BALL EVENTS)
CREATE TABLE IF NOT EXISTS innings_completed_matches (
    id VARCHAR(64) PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    tournament_id VARCHAR(64),
    ground VARCHAR(160),
    match_format VARCHAR(30),
    home_team_id VARCHAR(64),
    home_team_name VARCHAR(120),
    away_team_id VARCHAR(64),
    away_team_name VARCHAR(120),
    home_score VARCHAR(40),
    away_score VARCHAR(40),
    winner_team_id VARCHAR(64),
    result_summary TEXT,
    potm_player_id VARCHAR(64),
    potm_player_name VARCHAR(120),
    scorer_id VARCHAR(64),
    record JSONB NOT NULL,
    is_deleted BOOLEAN DEFAULT FALSE,
    completed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_innings_completed_at ON innings_completed_matches(completed_at DESC);
CREATE INDEX IF NOT EXISTS idx_innings_completed_tournament ON innings_completed_matches(tournament_id);

-- 7. TOURNAMENTS TABLE
CREATE TABLE IF NOT EXISTS innings_tournaments (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    format VARCHAR(30) DEFAULT 'ROUND_ROBIN',
    overs INTEGER DEFAULT 20,
    status VARCHAR(30) DEFAULT 'ONGOING',
    teams JSONB NOT NULL DEFAULT '[]'::jsonb,
    fixtures JSONB NOT NULL DEFAULT '[]'::jsonb,
    points_table JSONB NOT NULL DEFAULT '[]'::jsonb,
    data JSONB NOT NULL,
    is_deleted BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_innings_tournaments_updated ON innings_tournaments(updated_at DESC);

-- 8. SAVED TEAMS & ROSTERS TABLE
CREATE TABLE IF NOT EXISTS innings_teams (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    owner_id VARCHAR(64),
    players JSONB NOT NULL DEFAULT '[]'::jsonb,
    data JSONB NOT NULL,
    is_deleted BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_innings_teams_name ON innings_teams(name);

-- 9. SAVED GROUNDS / VENUES TABLE
CREATE TABLE IF NOT EXISTS innings_grounds (
    id VARCHAR(120) PRIMARY KEY,
    name VARCHAR(200) NOT NULL UNIQUE,
    city VARCHAR(120),
    added_by VARCHAR(64),
    matches_played INTEGER DEFAULT 0,
    last_used_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_innings_grounds_last_used ON innings_grounds(last_used_at DESC);

-- 10. MID-MATCH SCORER HANDOVERS TABLE
CREATE TABLE IF NOT EXISTS innings_handovers (
    match_id VARCHAR(64) PRIMARY KEY,
    previous_scorer_id VARCHAR(64),
    new_scorer_id VARCHAR(64) NOT NULL,
    new_scorer_name VARCHAR(120),
    new_scorer_phone VARCHAR(20),
    bundle JSONB NOT NULL,
    transferred_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 10b. PRIVACY-SAFE TEAM & MATCH GROUP CHAT TABLE (NO PHONE NUMBERS EXPOSED)
CREATE TABLE IF NOT EXISTS innings_chat_messages (
    id VARCHAR(80) PRIMARY KEY,
    room_id VARCHAR(120) NOT NULL,
    room_type VARCHAR(20) NOT NULL DEFAULT 'team',
    room_title VARCHAR(200),
    sender_id VARCHAR(64) NOT NULL,
    sender_name VARCHAR(120) NOT NULL,
    sender_role VARCHAR(40),
    message TEXT NOT NULL,
    message_type VARCHAR(20) DEFAULT 'text',
    media_url TEXT,
    media_duration_ms INTEGER,
    reply_to JSONB,
    reactions JSONB DEFAULT '{}'::jsonb,
    poll_data JSONB,
    is_pinned BOOLEAN DEFAULT FALSE,
    is_deleted BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Safe migrations for existing innings_chat_messages tables
ALTER TABLE innings_chat_messages ADD COLUMN IF NOT EXISTS message_type VARCHAR(20) DEFAULT 'text';
ALTER TABLE innings_chat_messages ADD COLUMN IF NOT EXISTS media_url TEXT;
ALTER TABLE innings_chat_messages ADD COLUMN IF NOT EXISTS media_duration_ms INTEGER;
ALTER TABLE innings_chat_messages ADD COLUMN IF NOT EXISTS reply_to JSONB;
ALTER TABLE innings_chat_messages ADD COLUMN IF NOT EXISTS reactions JSONB DEFAULT '{}'::jsonb;
ALTER TABLE innings_chat_messages ADD COLUMN IF NOT EXISTS poll_data JSONB;
ALTER TABLE innings_chat_messages ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN DEFAULT FALSE;
ALTER TABLE innings_chat_messages ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT FALSE;
ALTER TABLE innings_chat_messages ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX IF NOT EXISTS idx_innings_chat_room ON innings_chat_messages(room_id, created_at DESC);

-- 11. PERMISSIONS & RESILIENCE: Drop strict FK constraints and disable RLS so live sync never fails
ALTER TABLE innings_matches DROP CONSTRAINT IF EXISTS innings_matches_scorer_id_fkey;
ALTER TABLE innings_balls DROP CONSTRAINT IF EXISTS innings_balls_match_id_fkey;
ALTER TABLE innings_live_broadcasts DROP CONSTRAINT IF EXISTS innings_live_broadcasts_match_id_fkey;

ALTER TABLE innings_users DISABLE ROW LEVEL SECURITY;
ALTER TABLE innings_player_stats DISABLE ROW LEVEL SECURITY;
ALTER TABLE innings_otps DISABLE ROW LEVEL SECURITY;
ALTER TABLE innings_matches DISABLE ROW LEVEL SECURITY;
ALTER TABLE innings_balls DISABLE ROW LEVEL SECURITY;
ALTER TABLE innings_live_broadcasts DISABLE ROW LEVEL SECURITY;
ALTER TABLE innings_completed_matches DISABLE ROW LEVEL SECURITY;
ALTER TABLE innings_tournaments DISABLE ROW LEVEL SECURITY;
ALTER TABLE innings_teams DISABLE ROW LEVEL SECURITY;
ALTER TABLE innings_grounds DISABLE ROW LEVEL SECURITY;
ALTER TABLE innings_handovers DISABLE ROW LEVEL SECURITY;
ALTER TABLE innings_chat_messages DISABLE ROW LEVEL SECURITY;

-- 12. AI CRICKET JERSEY STUDIO DESIGNS & QUOTAS
CREATE TABLE IF NOT EXISTS jersey_designs (
    id VARCHAR(80) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL,
    team_id VARCHAR(64) NULL,
    team_name VARCHAR(140) NOT NULL,
    league_name VARCHAR(120) NULL,
    design_name VARCHAR(160) NOT NULL,
    primary_colour VARCHAR(20) NOT NULL DEFAULT '#0B1B36',
    secondary_colour VARCHAR(20) NOT NULL DEFAULT '#1E3A8A',
    accent_colour VARCHAR(20) NOT NULL DEFAULT '#D6A23A',
    jersey_type VARCHAR(40) NOT NULL DEFAULT 'SHORT_SLEEVE',
    collar_type VARCHAR(40) NOT NULL DEFAULT 'ROUND_NECK',
    sleeve_type VARCHAR(40) NOT NULL DEFAULT 'SHORT',
    pattern_type VARCHAR(40) NOT NULL DEFAULT 'MODERN',
    player_name VARCHAR(60) NOT NULL DEFAULT '',
    player_number VARCHAR(10) NOT NULL DEFAULT '',
    team_logo_url TEXT NULL,
    sponsor_logo_url TEXT NULL,
    front_preview_url TEXT NULL,
    back_preview_url TEXT NULL,
    generation_prompt TEXT NULL,
    model_identifier VARCHAR(120) NOT NULL DEFAULT 'black-forest-labs/FLUX.1-schnell',
    is_favourite BOOLEAN NOT NULL DEFAULT FALSE,
    extra_metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_jersey_designs_user_updated ON jersey_designs(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_jersey_designs_user_fav ON jersey_designs(user_id, is_favourite);
CREATE INDEX IF NOT EXISTS idx_jersey_designs_team ON jersey_designs(team_id);

CREATE TABLE IF NOT EXISTS jersey_generation_usage (
    user_id VARCHAR(64) NOT NULL,
    usage_date DATE NOT NULL DEFAULT CURRENT_DATE,
    generation_count INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, usage_date)
);

-- Enforce strict Row Level Security on private jersey designs & quotas
ALTER TABLE jersey_designs ENABLE ROW LEVEL SECURITY;
ALTER TABLE jersey_generation_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS jersey_designs_owner_policy ON jersey_designs;
CREATE POLICY jersey_designs_owner_policy ON jersey_designs
    USING (user_id = current_setting('request.jwt.claim.sub', true))
    WITH CHECK (user_id = current_setting('request.jwt.claim.sub', true));

DROP POLICY IF EXISTS jersey_usage_owner_policy ON jersey_generation_usage;
CREATE POLICY jersey_usage_owner_policy ON jersey_generation_usage
    USING (user_id = current_setting('request.jwt.claim.sub', true))
    WITH CHECK (user_id = current_setting('request.jwt.claim.sub', true));
