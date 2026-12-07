import { Pool, type PoolClient, type PoolConfig } from 'pg';
import { NotFoundError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import {
  DEFAULT_ACHIEVEMENTS,
  isSameUtcDay,
  type AchievementProgressRecord,
  type ActivityEventRecord,
  type CommunityCommentRecord,
  type CommunityPostRecord,
  type CreateSessionInput,
  type LanguagePreference,
  type MilevRepository,
  type RewardProgressRecord,
  type SessionRecord,
  type ThemePreference,
  type UpdatePreferencesInput,
  type UpsertTelegramUserInput,
  type UpsertTelegramUserResult,
  type UserPreferencesRecord,
  type UserRecord,
} from './types.js';

function mapUser(row: Record<string, unknown>): UserRecord {
  return {
    id: String(row.id),
    telegramUserId: Number(row.telegram_user_id),
    username: row.username ? String(row.username) : null,
    firstName: String(row.first_name),
    lastName: row.last_name ? String(row.last_name) : null,
    languageCode: row.language_code ? String(row.language_code) : null,
    isPremium: Boolean(row.is_premium),
    role: String(row.role),
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
    lastLoginAt: new Date(String(row.last_login_at)).toISOString(),
  };
}

function mapPreferences(row: Record<string, unknown>): UserPreferencesRecord {
  return {
    userId: String(row.user_id),
    theme: row.theme as ThemePreference,
    language: row.language as LanguagePreference,
    notificationsEnabled: Boolean(row.notifications_enabled),
    soundEnabled: Boolean(row.sound_enabled),
    batterySaver: Boolean(row.battery_saver),
    hideBalances: Boolean(row.hide_balances),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

function mapSession(row: Record<string, unknown>): SessionRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    tokenHash: String(row.token_hash),
    csrfTokenHash: String(row.csrf_token_hash),
    userAgent: row.user_agent ? String(row.user_agent) : null,
    ipHash: row.ip_hash ? String(row.ip_hash) : null,
    expiresAt: new Date(String(row.expires_at)).toISOString(),
    revokedAt: row.revoked_at ? new Date(String(row.revoked_at)).toISOString() : null,
    createdAt: new Date(String(row.created_at)).toISOString(),
    lastSeenAt: new Date(String(row.last_seen_at)).toISOString(),
  };
}

function mapActivity(row: Record<string, unknown>): ActivityEventRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    eventType: row.event_type as ActivityEventRecord['eventType'],
    titleKey: String(row.title_key),
    counterparty: String(row.counterparty ?? ''),
    counterpartyKey: row.counterparty_key ? String(row.counterparty_key) : null,
    taskPlatform: row.task_platform ? String(row.task_platform) : null,
    amount: Number(row.amount),
    symbol: String(row.symbol),
    status: String(row.status),
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

function mapRewardProgress(row: Record<string, unknown>): RewardProgressRecord {
  const lastDailyClaimAt = row.last_daily_claim_at
    ? new Date(String(row.last_daily_claim_at)).toISOString()
    : null;
  const completedTaskIds = Array.isArray(row.completed_task_ids)
    ? (row.completed_task_ids as string[])
    : [];
  const achievements =
    Array.isArray(row.achievements) && row.achievements.length > 0
      ? (row.achievements as AchievementProgressRecord[])
      : DEFAULT_ACHIEVEMENTS;

  return {
    userId: String(row.user_id),
    xp: Number(row.xp),
    streakDays: Number(row.streak_days),
    lastDailyClaimAt,
    dailyClaimed: isSameUtcDay(lastDailyClaimAt),
    completedTaskIds,
    achievements,
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

export class PostgresRepository implements MilevRepository {
  public readonly kind = 'postgres' as const;
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  private async withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  public async healthCheck(): Promise<boolean> {
    const res = await this.pool.query('SELECT 1 AS ok');
    return res.rowCount === 1;
  }

  public async seedSystemCommunityPosts(): Promise<void> {
    await this.withTransaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(7741001)');
      const existing = await client.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM community_posts'
      );
      if (Number(existing.rows[0]?.count ?? '0') > 0) {
        return;
      }

      const p1 = await client.query<{ id: string }>(
        `INSERT INTO community_posts
          (author_name, author_handle, author_verified, author_role_key, content, content_key, likes_count, shares_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        ['MILEV Official', '@MILEV_HQ', true, 'ecosystemTeam', '', 'official1', 1254, 321]
      );
      const post1Id = p1.rows[0].id;
      await client.query(
        `INSERT INTO community_post_comments (post_id, author_name, author_handle, text, text_key)
         VALUES ($1, $2, $3, $4, $5), ($1, $6, $7, $8, $9)`,
        [
          post1Id,
          'Sami Tech',
          '@sami_dev',
          '',
          'comment1',
          'Clara M.',
          '@clara_ux',
          '',
          'comment2',
        ]
      );
      await client.query(
        `INSERT INTO community_posts
          (author_name, author_handle, author_verified, author_role_key, content, content_key, likes_count, shares_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        ['Tech MILEV', '@TechMILEV', true, 'architecture', '', 'tech2', 482, 64]
      );
    });
  }

  public async upsertTelegramUser(
    input: UpsertTelegramUserInput
  ): Promise<UpsertTelegramUserResult> {
    return this.withTransaction(async (client) => {
      const userRes = await client.query(
        `INSERT INTO users (telegram_user_id, username, first_name, last_name, language_code, is_premium)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (telegram_user_id) DO UPDATE SET
           username = EXCLUDED.username,
           first_name = EXCLUDED.first_name,
           last_name = EXCLUDED.last_name,
           language_code = EXCLUDED.language_code,
           is_premium = EXCLUDED.is_premium,
           updated_at = NOW(),
           last_login_at = NOW()
         RETURNING *, (xmax = 0) AS inserted`,
        [
          input.telegramUserId,
          input.username,
          input.firstName,
          input.lastName,
          input.languageCode,
          input.isPremium,
        ]
      );

      const userRow = userRes.rows[0];
      const user = mapUser(userRow);
      const isNewUser = Boolean(userRow.inserted);

      const initialLang: LanguagePreference =
        input.languageCode === 'ar' || input.languageCode === 'fr' ? input.languageCode : 'en';

      await client.query(
        `INSERT INTO user_preferences (user_id, language)
         VALUES ($1, $2)
         ON CONFLICT (user_id) DO NOTHING`,
        [user.id, initialLang]
      );

      const prefRes = await client.query('SELECT * FROM user_preferences WHERE user_id = $1', [
        user.id,
      ]);

      await client.query(
        `INSERT INTO reward_progress (user_id, achievements)
         VALUES ($1, $2::jsonb)
         ON CONFLICT (user_id) DO NOTHING`,
        [user.id, JSON.stringify(DEFAULT_ACHIEVEMENTS)]
      );

      if (isNewUser) {
        await client.query(
          `INSERT INTO activity_events
            (user_id, event_type, title_key, counterparty, counterparty_key, amount, symbol, status)
           VALUES
            ($1, 'receive', 'receive', '@user_123', NULL, 50.0, 'MILEV', 'demo_completed'),
            ($1, 'reward', 'reward', '', 'rewardsCenter', 100.0, 'MILEV', 'demo_completed')`,
          [user.id]
        );
      }

      return {
        user,
        preferences: mapPreferences(prefRes.rows[0]),
        isNewUser,
      };
    });
  }

  public async getUserById(userId: string): Promise<UserRecord | null> {
    const res = await this.pool.query('SELECT * FROM users WHERE id = $1', [userId]);
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  public async createSession(input: CreateSessionInput): Promise<SessionRecord> {
    const res = await this.pool.query(
      `INSERT INTO user_sessions (user_id, token_hash, csrf_token_hash, user_agent, ip_hash, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        input.userId,
        input.tokenHash,
        input.csrfTokenHash,
        input.userAgent,
        input.ipHash,
        input.expiresAt.toISOString(),
      ]
    );
    return mapSession(res.rows[0]);
  }

  public async findActiveSessionByTokenHash(tokenHash: string): Promise<{
    session: SessionRecord;
    user: UserRecord;
  } | null> {
    const res = await this.pool.query(
      `SELECT
         s.id AS s_id, s.user_id AS s_user_id, s.token_hash AS s_token_hash,
         s.csrf_token_hash AS s_csrf_token_hash, s.user_agent AS s_user_agent,
         s.ip_hash AS s_ip_hash, s.expires_at AS s_expires_at,
         s.revoked_at AS s_revoked_at, s.created_at AS s_created_at, s.last_seen_at AS s_last_seen_at,
         u.*
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1
         AND s.revoked_at IS NULL
         AND s.expires_at > NOW()
       LIMIT 1`,
      [tokenHash]
    );

    const row = res.rows[0];
    if (!row) return null;

    const session: SessionRecord = {
      id: String(row.s_id),
      userId: String(row.s_user_id),
      tokenHash: String(row.s_token_hash),
      csrfTokenHash: String(row.s_csrf_token_hash),
      userAgent: row.s_user_agent ? String(row.s_user_agent) : null,
      ipHash: row.s_ip_hash ? String(row.s_ip_hash) : null,
      expiresAt: new Date(String(row.s_expires_at)).toISOString(),
      revokedAt: null,
      createdAt: new Date(String(row.s_created_at)).toISOString(),
      lastSeenAt: new Date(String(row.s_last_seen_at)).toISOString(),
    };

    const user = mapUser(row);
    return { session, user };
  }

  public async touchSession(sessionId: string): Promise<void> {
    await this.pool.query('UPDATE user_sessions SET last_seen_at = NOW() WHERE id = $1', [
      sessionId,
    ]);
  }

  public async revokeSession(sessionId: string): Promise<void> {
    await this.pool.query(
      'UPDATE user_sessions SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL',
      [sessionId]
    );
  }

  public async getPreferences(userId: string): Promise<UserPreferencesRecord> {
    const res = await this.pool.query('SELECT * FROM user_preferences WHERE user_id = $1', [
      userId,
    ]);
    if (res.rows[0]) {
      return mapPreferences(res.rows[0]);
    }
    const inserted = await this.pool.query(
      'INSERT INTO user_preferences (user_id) VALUES ($1) RETURNING *',
      [userId]
    );
    return mapPreferences(inserted.rows[0]);
  }

  public async updatePreferences(
    userId: string,
    patch: UpdatePreferencesInput
  ): Promise<UserPreferencesRecord> {
    const res = await this.pool.query(
      `INSERT INTO user_preferences (
         user_id, theme, language, notifications_enabled, sound_enabled, battery_saver, hide_balances
       )
       VALUES (
         $1,
         COALESCE($2, 'dark'),
         COALESCE($3, 'en'),
         COALESCE($4, TRUE),
         COALESCE($5, FALSE),
         COALESCE($6, FALSE),
         COALESCE($7, FALSE)
       )
       ON CONFLICT (user_id) DO UPDATE SET
         theme = COALESCE($2, user_preferences.theme),
         language = COALESCE($3, user_preferences.language),
         notifications_enabled = COALESCE($4, user_preferences.notifications_enabled),
         sound_enabled = COALESCE($5, user_preferences.sound_enabled),
         battery_saver = COALESCE($6, user_preferences.battery_saver),
         hide_balances = COALESCE($7, user_preferences.hide_balances),
         updated_at = NOW()
       RETURNING *`,
      [
        userId,
        patch.theme ?? null,
        patch.language ?? null,
        patch.notificationsEnabled ?? null,
        patch.soundEnabled ?? null,
        patch.batterySaver ?? null,
        patch.hideBalances ?? null,
      ]
    );
    return mapPreferences(res.rows[0]);
  }

  public async listActivityForUser(userId: string, limit = 50): Promise<ActivityEventRecord[]> {
    const safeLimit = Math.min(Math.max(1, limit), 100);
    const res = await this.pool.query(
      `SELECT * FROM activity_events
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [userId, safeLimit]
    );
    return res.rows.map(mapActivity);
  }

  public async getRewardProgress(userId: string): Promise<RewardProgressRecord> {
    const res = await this.pool.query('SELECT * FROM reward_progress WHERE user_id = $1', [userId]);
    if (res.rows[0]) {
      return mapRewardProgress(res.rows[0]);
    }
    const inserted = await this.pool.query(
      `INSERT INTO reward_progress (user_id, achievements)
       VALUES ($1, $2::jsonb)
       RETURNING *`,
      [userId, JSON.stringify(DEFAULT_ACHIEVEMENTS)]
    );
    return mapRewardProgress(inserted.rows[0]);
  }

  public async claimDailyBonus(userId: string): Promise<{
    alreadyClaimed: boolean;
    progress: RewardProgressRecord;
    activityEvent?: ActivityEventRecord;
  }> {
    return this.withTransaction(async (client) => {
      await client.query(
        `INSERT INTO reward_progress (user_id, achievements)
         VALUES ($1, $2::jsonb)
         ON CONFLICT (user_id) DO NOTHING`,
        [userId, JSON.stringify(DEFAULT_ACHIEVEMENTS)]
      );

      const existingRes = await client.query(
        'SELECT * FROM reward_progress WHERE user_id = $1 FOR UPDATE',
        [userId]
      );
      const current = mapRewardProgress(existingRes.rows[0]);

      if (current.dailyClaimed) {
        return { alreadyClaimed: true, progress: current };
      }

      const updatedRes = await client.query(
        `UPDATE reward_progress
         SET xp = xp + 25,
             streak_days = streak_days + 1,
             last_daily_claim_at = NOW(),
             updated_at = NOW()
         WHERE user_id = $1
         RETURNING *`,
        [userId]
      );

      const activityRes = await client.query(
        `INSERT INTO activity_events
          (user_id, event_type, title_key, counterparty, counterparty_key, amount, symbol, status)
         VALUES ($1, 'reward', 'reward', '', 'dailyCheckIn', 10, 'MILEV', 'demo_completed')
         RETURNING *`,
        [userId]
      );

      return {
        alreadyClaimed: false,
        progress: mapRewardProgress(updatedRes.rows[0]),
        activityEvent: mapActivity(activityRes.rows[0]),
      };
    });
  }

  public async completeRewardTask(
    userId: string,
    taskId: string,
    rewardAmount: number,
    platform: string
  ): Promise<{
    alreadyCompleted: boolean;
    progress: RewardProgressRecord;
    activityEvent?: ActivityEventRecord;
  }> {
    return this.withTransaction(async (client) => {
      await client.query(
        `INSERT INTO reward_progress (user_id, achievements)
         VALUES ($1, $2::jsonb)
         ON CONFLICT (user_id) DO NOTHING`,
        [userId, JSON.stringify(DEFAULT_ACHIEVEMENTS)]
      );

      const existingRes = await client.query(
        'SELECT * FROM reward_progress WHERE user_id = $1 FOR UPDATE',
        [userId]
      );
      const current = mapRewardProgress(existingRes.rows[0]);

      if (current.completedTaskIds.includes(taskId)) {
        return { alreadyCompleted: true, progress: current };
      }

      const nextTaskIds = [...current.completedTaskIds, taskId];
      const updatedRes = await client.query(
        `UPDATE reward_progress
         SET xp = xp + 20,
             completed_task_ids = $2::jsonb,
             updated_at = NOW()
         WHERE user_id = $1
         RETURNING *`,
        [userId, JSON.stringify(nextTaskIds)]
      );

      const activityRes = await client.query(
        `INSERT INTO activity_events
          (user_id, event_type, title_key, counterparty, counterparty_key, task_platform, amount, symbol, status)
         VALUES ($1, 'reward', 'reward', '', 'taskBonus', $2, $3, 'MILEV', 'demo_completed')
         RETURNING *`,
        [userId, platform.toUpperCase(), rewardAmount]
      );

      return {
        alreadyCompleted: false,
        progress: mapRewardProgress(updatedRes.rows[0]),
        activityEvent: mapActivity(activityRes.rows[0]),
      };
    });
  }

  public async listCommunityPosts(
    viewerUserId: string,
    limit = 30
  ): Promise<CommunityPostRecord[]> {
    const safeLimit = Math.min(Math.max(1, limit), 50);
    const postsRes = await this.pool.query(
      `SELECT
         p.*,
         EXISTS (
           SELECT 1 FROM community_post_likes l
           WHERE l.post_id = p.id AND l.user_id = $1
         ) AS liked_by_me
       FROM community_posts p
       ORDER BY p.created_at DESC
       LIMIT $2`,
      [viewerUserId, safeLimit]
    );

    const postIds = postsRes.rows.map((r) => String(r.id));
    const commentsByPost = new Map<string, CommunityCommentRecord[]>();

    if (postIds.length > 0) {
      const commentsRes = await this.pool.query(
        `SELECT * FROM community_post_comments
         WHERE post_id = ANY($1::uuid[])
         ORDER BY created_at ASC`,
        [postIds]
      );
      for (const row of commentsRes.rows) {
        const postId = String(row.post_id);
        const list = commentsByPost.get(postId) ?? [];
        list.push({
          id: String(row.id),
          postId,
          authorUserId: row.author_user_id ? String(row.author_user_id) : null,
          authorName: String(row.author_name),
          authorHandle: String(row.author_handle),
          text: String(row.text),
          textKey: row.text_key ? String(row.text_key) : null,
          createdAt: new Date(String(row.created_at)).toISOString(),
        });
        commentsByPost.set(postId, list);
      }
    }

    return postsRes.rows.map((row) => {
      const id = String(row.id);
      return {
        id,
        authorUserId: row.author_user_id ? String(row.author_user_id) : null,
        authorName: String(row.author_name),
        authorHandle: String(row.author_handle),
        authorVerified: Boolean(row.author_verified),
        authorRoleKey: row.author_role_key as CommunityPostRecord['authorRoleKey'],
        content: String(row.content),
        contentKey: row.content_key ? String(row.content_key) : null,
        likesCount: Number(row.likes_count),
        likedByMe: Boolean(row.liked_by_me),
        sharesCount: Number(row.shares_count),
        createdAt: new Date(String(row.created_at)).toISOString(),
        comments: commentsByPost.get(id) ?? [],
      };
    });
  }

  public async createCommunityPost(userId: string, content: string): Promise<CommunityPostRecord> {
    const user = await this.getUserById(userId);
    if (!user) {
      throw new NotFoundError('USER_NOT_FOUND', 'User not found.');
    }
    const authorName = [user.firstName, user.lastName].filter(Boolean).join(' ');
    const authorHandle = user.username ? `@${user.username}` : `tg_${user.telegramUserId}`;

    const res = await this.pool.query(
      `INSERT INTO community_posts
        (author_user_id, author_name, author_handle, author_verified, author_role_key, content, likes_count, shares_count)
       VALUES ($1, $2, $3, FALSE, 'pioneerMember', $4, 0, 0)
       RETURNING *`,
      [user.id, authorName, authorHandle, content]
    );
    const row = res.rows[0];
    return {
      id: String(row.id),
      authorUserId: String(row.author_user_id),
      authorName: String(row.author_name),
      authorHandle: String(row.author_handle),
      authorVerified: Boolean(row.author_verified),
      authorRoleKey: 'pioneerMember',
      content: String(row.content),
      contentKey: null,
      likesCount: 0,
      likedByMe: false,
      sharesCount: 0,
      createdAt: new Date(String(row.created_at)).toISOString(),
      comments: [],
    };
  }

  public async toggleCommunityPostLike(
    userId: string,
    postId: string
  ): Promise<{ likedByMe: boolean; likesCount: number }> {
    return this.withTransaction(async (client) => {
      const postCheck = await client.query('SELECT id FROM community_posts WHERE id = $1', [postId]);
      if (postCheck.rowCount === 0) {
        throw new NotFoundError('POST_NOT_FOUND', 'Community post not found.');
      }

      const deleted = await client.query(
        'DELETE FROM community_post_likes WHERE post_id = $1 AND user_id = $2',
        [postId, userId]
      );

      let likedByMe: boolean;
      if ((deleted.rowCount ?? 0) > 0) {
        likedByMe = false;
        await client.query(
          'UPDATE community_posts SET likes_count = GREATEST(0, likes_count - 1) WHERE id = $1',
          [postId]
        );
      } else {
        likedByMe = true;
        await client.query(
          'INSERT INTO community_post_likes (post_id, user_id) VALUES ($1, $2)',
          [postId, userId]
        );
        await client.query('UPDATE community_posts SET likes_count = likes_count + 1 WHERE id = $1', [
          postId,
        ]);
      }

      const updated = await client.query<{ likes_count: number }>(
        'SELECT likes_count FROM community_posts WHERE id = $1',
        [postId]
      );

      return {
        likedByMe,
        likesCount: Number(updated.rows[0].likes_count),
      };
    });
  }

  public async addCommunityPostComment(
    userId: string,
    postId: string,
    text: string
  ): Promise<CommunityCommentRecord> {
    const user = await this.getUserById(userId);
    if (!user) {
      throw new NotFoundError('USER_NOT_FOUND', 'User not found.');
    }
    const postCheck = await this.pool.query('SELECT id FROM community_posts WHERE id = $1', [
      postId,
    ]);
    if (postCheck.rowCount === 0) {
      throw new NotFoundError('POST_NOT_FOUND', 'Community post not found.');
    }

    const authorName = [user.firstName, user.lastName].filter(Boolean).join(' ');
    const authorHandle = user.username ? `@${user.username}` : `tg_${user.telegramUserId}`;

    const res = await this.pool.query(
      `INSERT INTO community_post_comments
        (post_id, author_user_id, author_name, author_handle, text)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [postId, user.id, authorName, authorHandle, text]
    );
    const row = res.rows[0];
    return {
      id: String(row.id),
      postId: String(row.post_id),
      authorUserId: String(row.author_user_id),
      authorName: String(row.author_name),
      authorHandle: String(row.author_handle),
      text: String(row.text),
      textKey: null,
      createdAt: new Date(String(row.created_at)).toISOString(),
    };
  }

  public async close(): Promise<void> {
    await this.pool.end();
  }
}

export function buildPgPoolConfig(databaseUrl: string): PoolConfig {
  const parsed = new URL(databaseUrl);
  const hostname = parsed.hostname.toLowerCase();
  const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();

  const isLocalHost =
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  const requiresSsl =
    sslMode === 'require' ||
    sslMode === 'verify-ca' ||
    sslMode === 'verify-full' ||
    (!isLocalHost && sslMode !== 'disable');

  const isNeonHost = hostname.endsWith('.neon.tech');
  const isNeonPooled = isNeonHost && hostname.includes('-pooler');

  // Strip query sslmode only when we explicitly manage TLS via PoolConfig.ssl
  // so pg does not downgrade certificate verification behavior.
  const sanitizedUrl = new URL(databaseUrl);
  if (requiresSsl) {
    sanitizedUrl.searchParams.delete('sslmode');
    sanitizedUrl.searchParams.delete('channel_binding');
  }

  return {
    connectionString: sanitizedUrl.toString(),
    ssl: requiresSsl ? { rejectUnauthorized: true } : undefined,
    max: isNeonPooled ? 10 : 10,
    min: 0,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 15_000,
    query_timeout: 15_000,
    allowExitOnIdle: false,
  };
}

export function createPgPool(databaseUrl: string): Pool {
  const pool = new Pool(buildPgPoolConfig(databaseUrl));

  pool.on('error', (err) => {
    logger.error('PostgreSQL idle pool client error', {
      error: err.message,
    });
  });

  return pool;
}
