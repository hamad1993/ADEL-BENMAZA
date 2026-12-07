-- MILEV Phase 02 Initial PostgreSQL Schema
-- Security design:
-- - Zero plaintext passwords, private keys, or blockchain seed phrases stored.
-- - All timestamps stored in UTC TIMESTAMPTZ.
-- - Session and CSRF tokens stored exclusively as SHA-256 HMAC digests.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  telegram_user_id BIGINT UNIQUE NOT NULL,
  username VARCHAR(64),
  first_name VARCHAR(128) NOT NULL,
  last_name VARCHAR(128),
  language_code VARCHAR(16),
  is_premium BOOLEAN NOT NULL DEFAULT FALSE,
  role VARCHAR(32) NOT NULL DEFAULT 'pioneer',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_telegram_user_id ON users (telegram_user_id);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  theme VARCHAR(16) NOT NULL DEFAULT 'dark' CHECK (theme IN ('auto', 'dark', 'light')),
  language VARCHAR(8) NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'fr', 'ar')),
  notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sound_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  battery_saver BOOLEAN NOT NULL DEFAULT FALSE,
  hide_balances BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash CHAR(64) UNIQUE NOT NULL,
  csrf_token_hash CHAR(64) NOT NULL,
  user_agent VARCHAR(256),
  ip_hash CHAR(64),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON user_sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires_at ON user_sessions (expires_at);

CREATE TABLE IF NOT EXISTS activity_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type VARCHAR(32) NOT NULL CHECK (event_type IN ('receive', 'send', 'reward', 'swap', 'marketplace')),
  title_key VARCHAR(64) NOT NULL,
  counterparty VARCHAR(128) NOT NULL DEFAULT '',
  counterparty_key VARCHAR(64),
  task_platform VARCHAR(32),
  amount NUMERIC(18, 4) NOT NULL DEFAULT 0,
  symbol VARCHAR(16) NOT NULL DEFAULT 'MILEV',
  status VARCHAR(32) NOT NULL DEFAULT 'demo_completed',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_events_user_created ON activity_events (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS reward_progress (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  xp INTEGER NOT NULL DEFAULT 320 CHECK (xp >= 0),
  streak_days INTEGER NOT NULL DEFAULT 5 CHECK (streak_days >= 0),
  last_daily_claim_at TIMESTAMPTZ,
  completed_task_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  achievements JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS community_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  author_name VARCHAR(128) NOT NULL,
  author_handle VARCHAR(64) NOT NULL,
  author_verified BOOLEAN NOT NULL DEFAULT FALSE,
  author_role_key VARCHAR(32) NOT NULL DEFAULT 'pioneerMember',
  content TEXT NOT NULL CHECK (char_length(content) <= 1000),
  content_key VARCHAR(64),
  likes_count INTEGER NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
  shares_count INTEGER NOT NULL DEFAULT 0 CHECK (shares_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_community_posts_created_at ON community_posts (created_at DESC);

CREATE TABLE IF NOT EXISTS community_post_likes (
  post_id UUID NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS community_post_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  author_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  author_name VARCHAR(128) NOT NULL,
  author_handle VARCHAR(64) NOT NULL,
  text TEXT NOT NULL CHECK (char_length(text) <= 500),
  text_key VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_community_comments_post_created ON community_post_comments (post_id, created_at ASC);
