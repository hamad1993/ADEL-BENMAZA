import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import type { Pool, PoolClient, QueryResult } from 'pg';
import { createApp } from '../src/app.js';
import type { AppConfig } from '../src/config/env.js';
import {
  getMigrationStatus,
  resolveMigrationsDir,
  runMigrations,
} from '../src/database/migrations.js';
import {
  buildPgPoolConfig,
  createPgPool,
  PostgresRepository,
} from '../src/database/postgresRepository.js';

interface DbState {
  schemaMigrations: Array<{ filename: string; applied_at: Date }>;
  tablesCreated: boolean;
  users: Array<{
    id: string;
    telegram_user_id: number;
    username: string | null;
    first_name: string;
    last_name: string | null;
    language_code: string | null;
    is_premium: boolean;
    role: string;
    created_at: Date;
    updated_at: Date;
    last_login_at: Date;
  }>;
  preferences: Array<{
    user_id: string;
    theme: 'auto' | 'dark' | 'light';
    language: 'en' | 'fr' | 'ar';
    notifications_enabled: boolean;
    sound_enabled: boolean;
    battery_saver: boolean;
    hide_balances: boolean;
    updated_at: Date;
  }>;
  sessions: Array<{
    id: string;
    user_id: string;
    token_hash: string;
    csrf_token_hash: string;
    user_agent: string | null;
    ip_hash: string | null;
    expires_at: Date;
    revoked_at: Date | null;
    created_at: Date;
    last_seen_at: Date;
  }>;
  activityEvents: Array<{
    id: string;
    user_id: string;
    event_type: string;
    title_key: string;
    counterparty: string;
    counterparty_key: string | null;
    task_platform: string | null;
    amount: number;
    symbol: string;
    status: string;
    created_at: Date;
  }>;
  rewardProgress: Array<{
    user_id: string;
    xp: number;
    streak_days: number;
    last_daily_claim_at: Date | null;
    completed_task_ids: string[];
    achievements: unknown[];
    updated_at: Date;
  }>;
  communityPosts: Array<{
    id: string;
    author_user_id: string | null;
    author_name: string;
    author_handle: string;
    author_verified: boolean;
    author_role_key: string;
    content: string;
    content_key: string | null;
    likes_count: number;
    shares_count: number;
    created_at: Date;
  }>;
  communityLikes: Array<{ post_id: string; user_id: string; created_at: Date }>;
  communityComments: Array<{
    id: string;
    post_id: string;
    author_user_id: string | null;
    author_name: string;
    author_handle: string;
    text: string;
    text_key: string | null;
    created_at: Date;
  }>;
}

function cloneState(state: DbState): DbState {
  return structuredClone(state);
}

function makeResult<T extends Record<string, unknown>>(rows: T[]): QueryResult<T> {
  return {
    rows,
    rowCount: rows.length,
    command: 'SELECT',
    oid: 0,
    fields: [],
  };
}

class FakePgPool {
  public state: DbState;
  public beginCount = 0;
  public commitCount = 0;
  public rollbackCount = 0;
  public releasedClients = 0;
  public activeClients = 0;
  public failNextQueryError: Error | null = null;
  public failOnMigrationSql = false;
  public lastSqlParams: unknown[][] = [];
  private readonly locks = new Map<string, Promise<void>>();
  private readonly lockResolvers = new Map<string, () => void>();

  constructor(initialState?: Partial<DbState>) {
    this.state = {
      schemaMigrations: [],
      tablesCreated: false,
      users: [],
      preferences: [],
      sessions: [],
      activityEvents: [],
      rewardProgress: [],
      communityPosts: [],
      communityLikes: [],
      communityComments: [],
      ...initialState,
    };
  }

  private async acquireLock(key: string, heldLocks: Set<string>): Promise<void> {
    if (heldLocks.has(key)) return;
    while (this.locks.has(key)) {
      await this.locks.get(key);
    }
    let release!: () => void;
    const promise = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.locks.set(key, promise);
    this.lockResolvers.set(key, release);
    heldLocks.add(key);
  }

  private releaseLocks(heldLocks: Set<string>): void {
    for (const key of heldLocks) {
      const release = this.lockResolvers.get(key);
      this.locks.delete(key);
      this.lockResolvers.delete(key);
      release?.();
    }
    heldLocks.clear();
  }

  public async query(sql: string, params: unknown[] = []): Promise<QueryResult> {
    const client = await this.connect();
    try {
      return await client.query(sql, params);
    } finally {
      client.release();
    }
  }

  public async connect(): Promise<PoolClient> {
    this.activeClients++;
    const heldLocks = new Set<string>();
    let inTx = false;
    let txSnapshot: DbState | null = null;
    let released = false;

    const getDb = (): DbState => this.state;

    const clientObj = {
      query: async (sql: string, params: unknown[] = []): Promise<QueryResult> => {
        if (this.failNextQueryError) {
          const err = this.failNextQueryError;
          this.failNextQueryError = null;
          throw err;
        }

        const normalized = sql.replace(/\s+/g, ' ').trim();
        this.lastSqlParams.push(params);

        if (normalized === 'BEGIN') {
          this.beginCount++;
          inTx = true;
          txSnapshot = cloneState(this.state);
          return makeResult([]);
        }
        if (normalized === 'COMMIT') {
          this.commitCount++;
          inTx = false;
          txSnapshot = null;
          this.releaseLocks(heldLocks);
          return makeResult([]);
        }
        if (normalized === 'ROLLBACK') {
          this.rollbackCount++;
          if (txSnapshot) {
            this.state = txSnapshot;
          }
          inTx = false;
          txSnapshot = null;
          this.releaseLocks(heldLocks);
          return makeResult([]);
        }

        if (normalized === 'SELECT 1 AS ok') {
          return makeResult([{ ok: 1 }]);
        }

        if (normalized.startsWith('SELECT pg_advisory_xact_lock(')) {
          await this.acquireLock(normalized, heldLocks);
          return makeResult([{ pg_advisory_xact_lock: '' }]);
        }

        if (normalized.startsWith('CREATE TABLE IF NOT EXISTS schema_migrations')) {
          return makeResult([]);
        }

        if (normalized.includes('FROM schema_migrations ORDER BY filename ASC')) {
          const rows = [...getDb().schemaMigrations]
            .sort((a, b) => a.filename.localeCompare(b.filename))
            .map((r) => ({ filename: r.filename, applied_at: r.applied_at }));
          return makeResult(rows);
        }

        if (normalized === 'SELECT filename FROM schema_migrations WHERE filename = $1') {
          const rows = getDb()
            .schemaMigrations.filter((r) => r.filename === params[0])
            .map((r) => ({ filename: r.filename }));
          return makeResult(rows);
        }

        if (normalized === 'INSERT INTO schema_migrations (filename) VALUES ($1)') {
          getDb().schemaMigrations.push({
            filename: String(params[0]),
            applied_at: new Date(),
          });
          return makeResult([]);
        }

        if (normalized.includes('CREATE TABLE IF NOT EXISTS users')) {
          if (this.failOnMigrationSql) {
            throw new Error('Simulated DDL failure during migration');
          }
          getDb().tablesCreated = true;
          return makeResult([]);
        }

        if (normalized === 'SELECT COUNT(*)::text AS count FROM community_posts') {
          return makeResult([{ count: String(getDb().communityPosts.length) }]);
        }

        if (normalized.startsWith('INSERT INTO community_posts (author_name, author_handle')) {
          const id = crypto.randomUUID();
          getDb().communityPosts.push({
            id,
            author_user_id: null,
            author_name: String(params[0]),
            author_handle: String(params[1]),
            author_verified: Boolean(params[2]),
            author_role_key: String(params[3]),
            content: String(params[4]),
            content_key: params[5] ? String(params[5]) : null,
            likes_count: Number(params[6]),
            shares_count: Number(params[7]),
            created_at: new Date(),
          });
          return makeResult([{ id }]);
        }

        if (normalized.startsWith('INSERT INTO community_post_comments (post_id, author_name, author_handle, text, text_key)')) {
          getDb().communityComments.push(
            {
              id: crypto.randomUUID(),
              post_id: String(params[0]),
              author_user_id: null,
              author_name: String(params[1]),
              author_handle: String(params[2]),
              text: String(params[3]),
              text_key: params[4] ? String(params[4]) : null,
              created_at: new Date(),
            },
            {
              id: crypto.randomUUID(),
              post_id: String(params[0]),
              author_user_id: null,
              author_name: String(params[5]),
              author_handle: String(params[6]),
              text: String(params[7]),
              text_key: params[8] ? String(params[8]) : null,
              created_at: new Date(Date.now() + 1),
            }
          );
          return makeResult([]);
        }

        if (normalized.startsWith('INSERT INTO users (telegram_user_id')) {
          const tgId = Number(params[0]);
          const existing = getDb().users.find((u) => u.telegram_user_id === tgId);
          const now = new Date();
          if (existing) {
            existing.username = params[1] ? String(params[1]) : null;
            existing.first_name = String(params[2]);
            existing.last_name = params[3] ? String(params[3]) : null;
            existing.language_code = params[4] ? String(params[4]) : null;
            existing.is_premium = Boolean(params[5]);
            existing.updated_at = now;
            existing.last_login_at = now;
            return makeResult([{ ...existing, inserted: false }]);
          }
          const created = {
            id: crypto.randomUUID(),
            telegram_user_id: tgId,
            username: params[1] ? String(params[1]) : null,
            first_name: String(params[2]),
            last_name: params[3] ? String(params[3]) : null,
            language_code: params[4] ? String(params[4]) : null,
            is_premium: Boolean(params[5]),
            role: 'pioneer',
            created_at: now,
            updated_at: now,
            last_login_at: now,
          };
          getDb().users.push(created);
          return makeResult([{ ...created, inserted: true }]);
        }

        if (normalized === 'SELECT * FROM users WHERE id = $1') {
          const user = getDb().users.find((u) => u.id === String(params[0]));
          return makeResult(user ? [{ ...user }] : []);
        }

        if (normalized === 'INSERT INTO user_preferences (user_id, language) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING') {
          const userId = String(params[0]);
          if (!getDb().preferences.some((p) => p.user_id === userId)) {
            getDb().preferences.push({
              user_id: userId,
              theme: 'dark',
              language: params[1] as 'en' | 'fr' | 'ar',
              notifications_enabled: true,
              sound_enabled: false,
              battery_saver: false,
              hide_balances: false,
              updated_at: new Date(),
            });
          }
          return makeResult([]);
        }

        if (normalized === 'SELECT * FROM user_preferences WHERE user_id = $1') {
          const pref = getDb().preferences.find((p) => p.user_id === String(params[0]));
          return makeResult(pref ? [{ ...pref }] : []);
        }

        if (normalized === 'INSERT INTO user_preferences (user_id) VALUES ($1) RETURNING *') {
          const pref = {
            user_id: String(params[0]),
            theme: 'dark' as const,
            language: 'en' as const,
            notifications_enabled: true,
            sound_enabled: false,
            battery_saver: false,
            hide_balances: false,
            updated_at: new Date(),
          };
          getDb().preferences.push(pref);
          return makeResult([{ ...pref }]);
        }

        if (normalized.startsWith('INSERT INTO user_preferences ( user_id, theme, language,')) {
          const userId = String(params[0]);
          let pref = getDb().preferences.find((p) => p.user_id === userId);
          if (!pref) {
            pref = {
              user_id: userId,
              theme: (params[1] as 'auto' | 'dark' | 'light' | null) ?? 'dark',
              language: (params[2] as 'en' | 'fr' | 'ar' | null) ?? 'en',
              notifications_enabled: (params[3] as boolean | null) ?? true,
              sound_enabled: (params[4] as boolean | null) ?? false,
              battery_saver: (params[5] as boolean | null) ?? false,
              hide_balances: (params[6] as boolean | null) ?? false,
              updated_at: new Date(),
            };
            getDb().preferences.push(pref);
          } else {
            if (params[1] !== null) pref.theme = params[1] as 'auto' | 'dark' | 'light';
            if (params[2] !== null) pref.language = params[2] as 'en' | 'fr' | 'ar';
            if (params[3] !== null) pref.notifications_enabled = Boolean(params[3]);
            if (params[4] !== null) pref.sound_enabled = Boolean(params[4]);
            if (params[5] !== null) pref.battery_saver = Boolean(params[5]);
            if (params[6] !== null) pref.hide_balances = Boolean(params[6]);
            pref.updated_at = new Date();
          }
          return makeResult([{ ...pref }]);
        }

        if (normalized.startsWith('INSERT INTO reward_progress (user_id, achievements) VALUES ($1, $2::jsonb) ON CONFLICT (user_id) DO NOTHING')) {
          const userId = String(params[0]);
          if (!getDb().rewardProgress.some((r) => r.user_id === userId)) {
            getDb().rewardProgress.push({
              user_id: userId,
              xp: 320,
              streak_days: 5,
              last_daily_claim_at: null,
              completed_task_ids: [],
              achievements: JSON.parse(String(params[1])) as unknown[],
              updated_at: new Date(),
            });
          }
          return makeResult([]);
        }

        if (normalized === 'INSERT INTO reward_progress (user_id, achievements) VALUES ($1, $2::jsonb) RETURNING *') {
          const created = {
            user_id: String(params[0]),
            xp: 320,
            streak_days: 5,
            last_daily_claim_at: null,
            completed_task_ids: [],
            achievements: JSON.parse(String(params[1])) as unknown[],
            updated_at: new Date(),
          };
          getDb().rewardProgress.push(created);
          return makeResult([{ ...created }]);
        }

        if (normalized === 'SELECT * FROM reward_progress WHERE user_id = $1 FOR UPDATE') {
          const userId = String(params[0]);
          if (inTx) {
            await this.acquireLock(`reward_progress:${userId}`, heldLocks);
          }
          const row = getDb().rewardProgress.find((r) => r.user_id === userId);
          return makeResult(row ? [{ ...row }] : []);
        }

        if (normalized === 'SELECT * FROM reward_progress WHERE user_id = $1') {
          const row = getDb().rewardProgress.find((r) => r.user_id === String(params[0]));
          return makeResult(row ? [{ ...row }] : []);
        }

        if (normalized.startsWith('UPDATE reward_progress SET xp = xp + 25, streak_days = streak_days + 1')) {
          const row = getDb().rewardProgress.find((r) => r.user_id === String(params[0]));
          assert.ok(row);
          row.xp += 25;
          row.streak_days += 1;
          row.last_daily_claim_at = new Date();
          row.updated_at = new Date();
          return makeResult([{ ...row }]);
        }

        if (normalized.startsWith('UPDATE reward_progress SET xp = xp + 20, completed_task_ids = $2::jsonb')) {
          const row = getDb().rewardProgress.find((r) => r.user_id === String(params[0]));
          assert.ok(row);
          row.xp += 20;
          row.completed_task_ids = JSON.parse(String(params[1])) as string[];
          row.updated_at = new Date();
          return makeResult([{ ...row }]);
        }

        if (normalized.startsWith("INSERT INTO activity_events (user_id, event_type, title_key, counterparty, counterparty_key, amount, symbol, status) VALUES ($1, 'receive'")) {
          const userId = String(params[0]);
          const now = Date.now();
          getDb().activityEvents.push(
            {
              id: crypto.randomUUID(),
              user_id: userId,
              event_type: 'receive',
              title_key: 'receive',
              counterparty: '@user_123',
              counterparty_key: null,
              task_platform: null,
              amount: 50,
              symbol: 'MILEV',
              status: 'demo_completed',
              created_at: new Date(now),
            },
            {
              id: crypto.randomUUID(),
              user_id: userId,
              event_type: 'reward',
              title_key: 'reward',
              counterparty: '',
              counterparty_key: 'rewardsCenter',
              task_platform: null,
              amount: 100,
              symbol: 'MILEV',
              status: 'demo_completed',
              created_at: new Date(now + 1),
            }
          );
          return makeResult([]);
        }

        if (normalized.startsWith("INSERT INTO activity_events (user_id, event_type, title_key, counterparty, counterparty_key, amount, symbol, status) VALUES ($1, 'reward'")) {
          const row = {
            id: crypto.randomUUID(),
            user_id: String(params[0]),
            event_type: 'reward',
            title_key: 'reward',
            counterparty: '',
            counterparty_key: 'dailyCheckIn',
            task_platform: null,
            amount: 10,
            symbol: 'MILEV',
            status: 'demo_completed',
            created_at: new Date(),
          };
          getDb().activityEvents.push(row);
          return makeResult([{ ...row }]);
        }

        if (normalized.startsWith('INSERT INTO activity_events (user_id, event_type, title_key, counterparty, counterparty_key, task_platform, amount, symbol, status)')) {
          const row = {
            id: crypto.randomUUID(),
            user_id: String(params[0]),
            event_type: 'reward',
            title_key: 'reward',
            counterparty: '',
            counterparty_key: 'taskBonus',
            task_platform: String(params[1]),
            amount: Number(params[2]),
            symbol: 'MILEV',
            status: 'demo_completed',
            created_at: new Date(),
          };
          getDb().activityEvents.push(row);
          return makeResult([{ ...row }]);
        }

        if (normalized.startsWith('SELECT * FROM activity_events WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2')) {
          const userId = String(params[0]);
          const limit = Number(params[1]);
          const rows = getDb()
            .activityEvents.filter((e) => e.user_id === userId)
            .sort((a, b) => b.created_at.getTime() - a.created_at.getTime())
            .slice(0, limit)
            .map((e) => ({ ...e }));
          return makeResult(rows);
        }

        if (normalized.startsWith('INSERT INTO user_sessions')) {
          const row = {
            id: crypto.randomUUID(),
            user_id: String(params[0]),
            token_hash: String(params[1]),
            csrf_token_hash: String(params[2]),
            user_agent: params[3] ? String(params[3]) : null,
            ip_hash: params[4] ? String(params[4]) : null,
            expires_at: new Date(String(params[5])),
            revoked_at: null,
            created_at: new Date(),
            last_seen_at: new Date(),
          };
          getDb().sessions.push(row);
          return makeResult([{ ...row }]);
        }

        if (normalized.includes('FROM user_sessions s JOIN users u ON u.id = s.user_id')) {
          const tokenHash = String(params[0]);
          const now = Date.now();
          const s = getDb().sessions.find(
            (item) =>
              item.token_hash === tokenHash &&
              item.revoked_at === null &&
              item.expires_at.getTime() > now
          );
          if (!s) return makeResult([]);
          const u = getDb().users.find((usr) => usr.id === s.user_id);
          if (!u) return makeResult([]);
          return makeResult([
            {
              s_id: s.id,
              s_user_id: s.user_id,
              s_token_hash: s.token_hash,
              s_csrf_token_hash: s.csrf_token_hash,
              s_user_agent: s.user_agent,
              s_ip_hash: s.ip_hash,
              s_expires_at: s.expires_at,
              s_revoked_at: s.revoked_at,
              s_created_at: s.created_at,
              s_last_seen_at: s.last_seen_at,
              ...u,
            },
          ]);
        }

        if (normalized === 'UPDATE user_sessions SET last_seen_at = NOW() WHERE id = $1') {
          const s = getDb().sessions.find((item) => item.id === String(params[0]));
          if (s) s.last_seen_at = new Date();
          return makeResult([]);
        }

        if (normalized === 'UPDATE user_sessions SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL') {
          const s = getDb().sessions.find(
            (item) => item.id === String(params[0]) && item.revoked_at === null
          );
          if (s) s.revoked_at = new Date();
          return makeResult([]);
        }

        if (normalized.includes('FROM community_posts p ORDER BY p.created_at DESC LIMIT $2')) {
          const viewerId = String(params[0]);
          const limit = Number(params[1]);
          const rows = [...getDb().communityPosts]
            .sort((a, b) => b.created_at.getTime() - a.created_at.getTime())
            .slice(0, limit)
            .map((p) => ({
              ...p,
              liked_by_me: getDb().communityLikes.some(
                (l) => l.post_id === p.id && l.user_id === viewerId
              ),
            }));
          return makeResult(rows);
        }

        if (normalized.includes('FROM community_post_comments WHERE post_id = ANY($1::uuid[])')) {
          const postIds = params[0] as string[];
          const rows = getDb()
            .communityComments.filter((c) => postIds.includes(c.post_id))
            .sort((a, b) => a.created_at.getTime() - b.created_at.getTime())
            .map((c) => ({ ...c }));
          return makeResult(rows);
        }

        if (normalized.startsWith('INSERT INTO community_posts (author_user_id,')) {
          const row = {
            id: crypto.randomUUID(),
            author_user_id: String(params[0]),
            author_name: String(params[1]),
            author_handle: String(params[2]),
            author_verified: false,
            author_role_key: 'pioneerMember',
            content: String(params[3]),
            content_key: null,
            likes_count: 0,
            shares_count: 0,
            created_at: new Date(),
          };
          getDb().communityPosts.push(row);
          return makeResult([{ ...row }]);
        }

        if (normalized === 'SELECT id FROM community_posts WHERE id = $1') {
          const post = getDb().communityPosts.find((p) => p.id === String(params[0]));
          return makeResult(post ? [{ id: post.id }] : []);
        }

        if (normalized === 'DELETE FROM community_post_likes WHERE post_id = $1 AND user_id = $2') {
          const postId = String(params[0]);
          const userId = String(params[1]);
          const idx = getDb().communityLikes.findIndex(
            (l) => l.post_id === postId && l.user_id === userId
          );
          if (idx === -1) {
            return { rows: [], rowCount: 0, command: 'DELETE', oid: 0, fields: [] };
          }
          getDb().communityLikes.splice(idx, 1);
          return { rows: [], rowCount: 1, command: 'DELETE', oid: 0, fields: [] };
        }

        if (normalized === 'INSERT INTO community_post_likes (post_id, user_id) VALUES ($1, $2)') {
          getDb().communityLikes.push({
            post_id: String(params[0]),
            user_id: String(params[1]),
            created_at: new Date(),
          });
          return makeResult([]);
        }

        if (normalized === 'UPDATE community_posts SET likes_count = GREATEST(0, likes_count - 1) WHERE id = $1') {
          const post = getDb().communityPosts.find((p) => p.id === String(params[0]));
          if (post) post.likes_count = Math.max(0, post.likes_count - 1);
          return makeResult([]);
        }

        if (normalized === 'UPDATE community_posts SET likes_count = likes_count + 1 WHERE id = $1') {
          const post = getDb().communityPosts.find((p) => p.id === String(params[0]));
          if (post) post.likes_count += 1;
          return makeResult([]);
        }

        if (normalized === 'SELECT likes_count FROM community_posts WHERE id = $1') {
          const post = getDb().communityPosts.find((p) => p.id === String(params[0]));
          return makeResult(post ? [{ likes_count: post.likes_count }] : []);
        }

        if (normalized.startsWith('INSERT INTO community_post_comments (post_id, author_user_id,')) {
          const row = {
            id: crypto.randomUUID(),
            post_id: String(params[0]),
            author_user_id: String(params[1]),
            author_name: String(params[2]),
            author_handle: String(params[3]),
            text: String(params[4]),
            text_key: null,
            created_at: new Date(),
          };
          getDb().communityComments.push(row);
          return makeResult([{ ...row }]);
        }

        throw new Error(`Unhandled SQL in FakePgPool: ${normalized}`);
      },
      release: (): void => {
        if (!released) {
          released = true;
          this.releasedClients++;
          this.releaseLocks(heldLocks);
        }
      },
    };

    return clientObj as unknown as PoolClient;
  }

  public async end(): Promise<void> {
    // No-op for fake pool
  }
}

test('buildPgPoolConfig enforces strict SSL and Neon pool defaults for remote Neon URLs and skips SSL for localhost', () => {
  const neonPooled = buildPgPoolConfig(
    'postgresql://milev_user:secret_pass@ep-bright-resonance-12345-pooler.eu-central-1.aws.neon.tech/milev?sslmode=require&channel_binding=require'
  );
  assert.deepEqual(neonPooled.ssl, { rejectUnauthorized: true });
  assert.equal(neonPooled.max, 10);
  assert.equal(neonPooled.min, 0);
  assert.equal(neonPooled.idleTimeoutMillis, 30_000);
  assert.equal(neonPooled.connectionTimeoutMillis, 10_000);
  assert.equal(neonPooled.statement_timeout, 15_000);
  assert.equal(neonPooled.query_timeout, 15_000);
  assert.ok(!neonPooled.connectionString?.includes('sslmode='));
  assert.ok(!neonPooled.connectionString?.includes('channel_binding='));

  const localCfg = buildPgPoolConfig('postgres://postgres:localpass@localhost:5432/milev');
  assert.equal(localCfg.ssl, undefined);

  const pool = createPgPool(
    'postgres://milev_user:secret_pass@ep-test-pooler.eu-west-2.aws.neon.tech/milev?sslmode=require'
  );
  // Idle client error listener prevents uncaught error crashes on dropped Neon connections
  assert.doesNotThrow(() => {
    pool.emit('error', new Error('terminating connection due to idle timeout'), {} as PoolClient);
  });
  void pool.end();
});

test('runMigrations and getMigrationStatus apply migrations once, lock safely, and roll back cleanly on SQL error', async () => {
  const fakePool = new FakePgPool();
  const pool = fakePool as unknown as Pool;

  const before = await getMigrationStatus(pool);
  assert.deepEqual(before.applied, []);
  assert.deepEqual(before.pending, ['001_initial_schema.sql']);

  const firstApplied = await runMigrations(pool);
  assert.deepEqual(firstApplied, ['001_initial_schema.sql']);
  assert.equal(fakePool.state.tablesCreated, true);

  const after = await getMigrationStatus(pool);
  assert.equal(after.applied.length, 1);
  assert.equal(after.applied[0].filename, '001_initial_schema.sql');
  assert.deepEqual(after.pending, []);

  // Re-running migrations is completely idempotent
  const secondApplied = await runMigrations(pool);
  assert.deepEqual(secondApplied, []);

  // Concurrent migration calls only apply once due to advisory lock
  const concurrentPool = new FakePgPool();
  const [res1, res2] = await Promise.all([
    runMigrations(concurrentPool as unknown as Pool),
    runMigrations(concurrentPool as unknown as Pool),
  ]);
  assert.equal(res1.length + res2.length, 1);

  // Failing DDL triggers ROLLBACK and leaves schema_migrations clean
  const failingPool = new FakePgPool();
  failingPool.failOnMigrationSql = true;
  await assert.rejects(
    () => runMigrations(failingPool as unknown as Pool),
    /Simulated DDL failure/
  );
  assert.equal(failingPool.rollbackCount, 1);
  assert.equal(failingPool.state.schemaMigrations.length, 0);
});

test('PostgresRepository persists users idempotently across simulated restarts and enforces atomic preference updates', async () => {
  const fakePool = new FakePgPool();
  const sharedState = fakePool.state;
  const repo1 = new PostgresRepository(fakePool as unknown as Pool);

  const first = await repo1.upsertTelegramUser({
    telegramUserId: 900111,
    username: 'mourad_dev',
    firstName: 'Mourad',
    lastName: 'B',
    languageCode: 'ar',
    isPremium: true,
  });
  assert.equal(first.isNewUser, true);
  assert.equal(first.preferences.language, 'ar');

  // Re-login updates profile without duplicating user or resetting preferences
  await Promise.all([
    repo1.updatePreferences(first.user.id, { theme: 'light' }),
    repo1.updatePreferences(first.user.id, { batterySaver: true, hideBalances: true }),
  ]);

  const secondLogin = await repo1.upsertTelegramUser({
    telegramUserId: 900111,
    username: 'mourad_v2',
    firstName: 'Mourad',
    lastName: 'Updated',
    languageCode: 'en',
    isPremium: true,
  });
  assert.equal(secondLogin.isNewUser, false);
  assert.equal(secondLogin.user.id, first.user.id);
  assert.equal(fakePool.state.users.length, 1);
  assert.equal(secondLogin.preferences.language, 'ar');
  assert.equal(secondLogin.preferences.theme, 'light');
  assert.equal(secondLogin.preferences.batterySaver, true);
  assert.equal(secondLogin.preferences.hideBalances, true);

  // Simulate server restart with a fresh PostgresRepository backed by persisted state
  const restartedPool = new FakePgPool(sharedState);
  const repoAfterRestart = new PostgresRepository(restartedPool as unknown as Pool);
  const persistedPrefs = await repoAfterRestart.getPreferences(first.user.id);
  assert.equal(persistedPrefs.language, 'ar');
  assert.equal(persistedPrefs.theme, 'light');
  assert.equal(persistedPrefs.batterySaver, true);
  assert.equal(persistedPrefs.hideBalances, true);
});

test('PostgresRepository prevents concurrent daily bonus double-claims and duplicate task completions', async () => {
  const fakePool = new FakePgPool();
  const repo = new PostgresRepository(fakePool as unknown as Pool);

  const { user } = await repo.upsertTelegramUser({
    telegramUserId: 777222,
    username: 'race_tester',
    firstName: 'Race',
    lastName: null,
    languageCode: 'en',
    isPremium: false,
  });

  // Two simultaneous daily bonus claims must serialize on FOR UPDATE row lock
  const [claimA, claimB] = await Promise.all([
    repo.claimDailyBonus(user.id),
    repo.claimDailyBonus(user.id),
  ]);

  const claimedFlags = [claimA.alreadyClaimed, claimB.alreadyClaimed].sort();
  assert.deepEqual(claimedFlags, [false, true]);

  const progressAfterClaim = await repo.getRewardProgress(user.id);
  assert.equal(progressAfterClaim.xp, 345);
  assert.equal(progressAfterClaim.streakDays, 6);
  assert.equal(progressAfterClaim.dailyClaimed, true);

  // Duplicate task completion only rewards XP/activity once
  const [task1, task2] = await Promise.all([
    repo.completeRewardTask(user.id, 'task-tg', 5, 'telegram'),
    repo.completeRewardTask(user.id, 'task-tg', 5, 'telegram'),
  ]);
  assert.deepEqual([task1.alreadyCompleted, task2.alreadyCompleted].sort(), [false, true]);

  const finalProgress = await repo.getRewardProgress(user.id);
  assert.equal(finalProgress.xp, 365);
  assert.deepEqual(finalProgress.completedTaskIds, ['task-tg']);
});

test('PostgresRepository persists sessions, community posts/likes/comments, and isolates user activity', async () => {
  const fakePool = new FakePgPool();
  const repo = new PostgresRepository(fakePool as unknown as Pool);

  await Promise.all([repo.seedSystemCommunityPosts(), repo.seedSystemCommunityPosts()]);
  assert.equal(fakePool.state.communityPosts.length, 2);

  const alice = await repo.upsertTelegramUser({
    telegramUserId: 101,
    username: 'alice',
    firstName: 'Alice',
    lastName: null,
    languageCode: 'en',
    isPremium: false,
  });
  const bob = await repo.upsertTelegramUser({
    telegramUserId: 202,
    username: 'bob',
    firstName: 'Bob',
    lastName: null,
    languageCode: 'fr',
    isPremium: true,
  });

  // Session lifecycle + revocation persistence
  const session = await repo.createSession({
    userId: alice.user.id,
    tokenHash: 'a'.repeat(64),
    csrfTokenHash: 'b'.repeat(64),
    userAgent: 'TestAgent/1.0',
    ipHash: 'c'.repeat(64),
    expiresAt: new Date(Date.now() + 60_000),
  });
  const active = await repo.findActiveSessionByTokenHash('a'.repeat(64));
  assert.ok(active);
  assert.equal(active.user.id, alice.user.id);
  await repo.touchSession(session.id);
  await repo.revokeSession(session.id);
  const afterRevoke = await repo.findActiveSessionByTokenHash('a'.repeat(64));
  assert.equal(afterRevoke, null);

  // Community post, like toggle, comment, and missing post check
  const post = await repo.createCommunityPost(alice.user.id, 'Hello Neon PostgreSQL!');
  assert.equal(post.authorHandle, '@alice');

  const likeBob = await repo.toggleCommunityPostLike(bob.user.id, post.id);
  assert.deepEqual(likeBob, { likedByMe: true, likesCount: 1 });

  await repo.addCommunityPostComment(bob.user.id, post.id, 'Great persistence!');
  const feedForAlice = await repo.listCommunityPosts(alice.user.id);
  const aliceView = feedForAlice.find((p) => p.id === post.id);
  assert.ok(aliceView);
  assert.equal(aliceView.likedByMe, false);
  assert.equal(aliceView.likesCount, 1);
  assert.equal(aliceView.comments.length, 1);
  assert.equal(aliceView.comments[0].text, 'Great persistence!');

  // Activity isolation: Alice daily claim does not appear in Bob's activity
  await repo.claimDailyBonus(alice.user.id);
  const aliceActivity = await repo.listActivityForUser(alice.user.id);
  const bobActivity = await repo.listActivityForUser(bob.user.id);
  assert.equal(aliceActivity.length, 3);
  assert.equal(bobActivity.length, 2);

  await assert.rejects(
    () => repo.toggleCommunityPostLike(alice.user.id, crypto.randomUUID()),
    /Community post not found/
  );
});

test('PostgresRepository rolls back transactions and releases client on query failure', async () => {
  const fakePool = new FakePgPool();
  const repo = new PostgresRepository(fakePool as unknown as Pool);

  const { user } = await repo.upsertTelegramUser({
    telegramUserId: 5050,
    username: 'err_test',
    firstName: 'Err',
    lastName: null,
    languageCode: 'en',
    isPremium: false,
  });

  const beforeProgress = await repo.getRewardProgress(user.id);
  const beforeCommitCount = fakePool.commitCount;

  // Inject an error inside transaction
  const origQuery = fakePool.connect.bind(fakePool);
  let patchedOnce = false;
  fakePool.connect = async () => {
    const client = await origQuery();
    if (!patchedOnce) {
      patchedOnce = true;
      const baseQuery = client.query.bind(client);
      client.query = (async (sql: string, params?: unknown[]) => {
        if (sql.includes('UPDATE reward_progress')) {
          throw new Error('connection terminated unexpectedly');
        }
        return baseQuery(sql, params);
      }) as typeof client.query;
    }
    return client;
  };

  await assert.rejects(
    () => repo.claimDailyBonus(user.id),
    /connection terminated unexpectedly/
  );
  assert.equal(fakePool.rollbackCount, 1);
  assert.equal(fakePool.commitCount, beforeCommitCount);
  assert.equal(fakePool.releasedClients, fakePool.activeClients);

  const afterFailedTx = await repo.getRewardProgress(user.id);
  assert.equal(afterFailedTx.xp, beforeProgress.xp);
  assert.equal(afterFailedTx.dailyClaimed, false);
});

test('/api/health reports PostgreSQL provider metadata safely without leaking credentials', async () => {
  const fakePool = new FakePgPool();
  const repo = new PostgresRepository(fakePool as unknown as Pool);
  const config: AppConfig = {
    nodeEnv: 'production',
    port: 0,
    appOrigins: ['https://milev.example'],
    dbProvider: 'postgres',
    databaseUrl: 'postgres://secretuser:secretpass@ep-cool-pooler.eu-west-2.aws.neon.tech/milev',
    firebaseProjectId: 'milev-6d087',
    firebaseDatabaseId: null,
    firebaseServiceAccountJson: null,
    firebaseClientEmail: null,
    firebasePrivateKey: null,
    firebaseUseAdc: false,
    telegramBotToken: '123456:SYNTHETIC_BOT_TOKEN',
    sessionSecret: 'a'.repeat(48),
    initDataMaxAgeSeconds: 300,
    sessionTtlHours: 24,
    trustProxy: true,
  };

  const app = createApp({ config, repo, enableRateLimit: false });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as AddressInfo;

  try {
    const res = await fetch(`http://127.0.0.1:${addr.port}/api/health`);
    assert.equal(res.status, 200);
    const bodyText = await res.text();
    assert.ok(!bodyText.includes('secretpass'));
    assert.ok(!bodyText.includes('neon.tech'));

    const body = JSON.parse(bodyText) as {
      status: string;
      storage: string;
      database: { connected: boolean; type: string; provider: string };
      telegramConfigured: boolean;
    };
    assert.equal(body.status, 'ok');
    assert.equal(body.storage, 'postgres');
    assert.deepEqual(body.database, {
      connected: true,
      type: 'postgresql',
      provider: 'neon-compatible-pg',
    });
    assert.equal(body.telegramConfigured, true);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

test('resolveMigrationsDir locates SQL migrations in development source, compiled dist-server, and fallback layouts', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'milev-migrations-test-'));
  try {
    // 1. Development source layout: <root>/backend/src/database -> <root>/backend/migrations
    const devBase = path.join(tmpRoot, 'dev-app', 'backend', 'src', 'database');
    const devMigrations = path.join(tmpRoot, 'dev-app', 'backend', 'migrations');
    fs.mkdirSync(devBase, { recursive: true });
    fs.mkdirSync(devMigrations, { recursive: true });
    fs.writeFileSync(path.join(devMigrations, '001_initial_schema.sql'), 'SELECT 1;');

    assert.equal(
      resolveMigrationsDir(devBase, path.join(tmpRoot, 'dev-app')),
      devMigrations
    );

    // 2. Compiled production standalone layout: <root>/dist-server/database -> <root>/dist-server/migrations
    const prodRoot = path.join(tmpRoot, 'prod-app');
    const prodBase = path.join(prodRoot, 'dist-server', 'database');
    const prodMigrations = path.join(prodRoot, 'dist-server', 'migrations');
    fs.mkdirSync(prodBase, { recursive: true });
    fs.mkdirSync(prodMigrations, { recursive: true });
    fs.writeFileSync(path.join(prodMigrations, '001_initial_schema.sql'), 'SELECT 1;');

    assert.equal(resolveMigrationsDir(prodBase, prodRoot), prodMigrations);

    // 3. Compiled fallback layout when only backend/migrations exists alongside dist-server
    const fallbackRoot = path.join(tmpRoot, 'fallback-app');
    const fallbackBase = path.join(fallbackRoot, 'dist-server', 'database');
    const fallbackMigrations = path.join(fallbackRoot, 'backend', 'migrations');
    fs.mkdirSync(fallbackBase, { recursive: true });
    fs.mkdirSync(fallbackMigrations, { recursive: true });
    fs.writeFileSync(path.join(fallbackMigrations, '001_initial_schema.sql'), 'SELECT 1;');

    assert.equal(resolveMigrationsDir(fallbackBase, fallbackRoot), fallbackMigrations);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  // 4. Verify compiled dist-server/database/migrations.js if built
  const compiledModulePath = path.resolve(process.cwd(), 'dist-server/database/migrations.js');
  if (fs.existsSync(compiledModulePath)) {
    const compiled = (await import(pathToFileURL(compiledModulePath).href)) as {
      MIGRATIONS_DIR: string;
      loadMigrationFiles: () => Promise<Array<{ filename: string; sql: string }>>;
    };
    assert.ok(fs.existsSync(path.join(compiled.MIGRATIONS_DIR, '001_initial_schema.sql')));
    const files = await compiled.loadMigrationFiles();
    assert.ok(files.some((f) => f.filename === '001_initial_schema.sql'));
  }
});
