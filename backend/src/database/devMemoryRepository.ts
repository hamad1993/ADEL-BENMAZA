import crypto from 'node:crypto';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js';
import {
  DEFAULT_ACHIEVEMENTS,
  isSameUtcDay,
  type ActivityEventRecord,
  type AdminAuditLogRecord,
  type ApplyReferralResult,
  type BalanceTransferResult,
  type CommunityCommentRecord,
  type CommunityPostRecord,
  type CreateSessionInput,
  type LanguagePreference,
  type LegacyRecoveryCodeIssueResult,
  type LinkLegacyAccountResult,
  type MilevRepository,
  type NotificationRecord,
  type ReferralRecord,
  type ReferralSummaryRecord,
  type RewardProgressRecord,
  type SessionRecord,
  type SystemConfigRecord,
  type UpdatePreferencesInput,
  type UpsertFirebaseUserInput,
  type UpsertFirebaseUserResult,
  type UpsertTelegramUserInput,
  type UpsertTelegramUserResult,
  type UserBalanceRecord,
  type UserPreferencesRecord,
  type UserRecord,
} from './types.js';

function formatDevHandle(user: UserRecord): string {
  if (user.username && user.username.trim().length > 0) return `@${user.username.trim()}`;
  if (typeof user.telegramUserId === 'number' && Number.isFinite(user.telegramUserId)) {
    return `tg_${user.telegramUserId}`;
  }
  if (user.email && user.email.includes('@')) {
    return `@${user.email.split('@')[0].slice(0, 18)}`;
  }
  return `@pioneer_${user.id.slice(0, 6)}`;
}

/**
 * Explicitly development/test-only in-memory repository.
 * Used ONLY when NODE_ENV !== 'production' and neither Firebase Admin nor DATABASE_URL is configured.
 * Never reachable in production.
 */
export class DevMemoryRepository implements MilevRepository {
  public readonly kind = 'memory' as const;

  private readonly usersById = new Map<string, UserRecord>();
  private readonly userIdByTelegramId = new Map<number, string>();
  private readonly userIdByFirebaseUid = new Map<string, string>();
  private readonly legacyRecoveryCodes = new Map<
    string,
    {
      codeHash: string;
      targetUserId: string;
      telegramUserId: number;
      expiresAt: string;
      usedAt: string | null;
      usedByFirebaseUid: string | null;
    }
  >();
  private readonly preferencesByUserId = new Map<string, UserPreferencesRecord>();
  private readonly sessionsById = new Map<string, SessionRecord>();
  private readonly sessionIdByTokenHash = new Map<string, string>();
  private readonly activitiesByUserId = new Map<string, ActivityEventRecord[]>();
  private readonly rewardsByUserId = new Map<string, RewardProgressRecord>();
  private readonly balancesByUserId = new Map<string, UserBalanceRecord>();
  private readonly referralCodeByUserId = new Map<string, string>();
  private readonly userIdByReferralCode = new Map<string, string>();
  private readonly referralByUserId = new Map<string, ReferralRecord>();
  private readonly referralStatsByUserId = new Map<string, { count: number; earnedMilev: number }>();
  private readonly transferLedger = new Map<string, BalanceTransferResult>();
  private readonly notificationsByUserId = new Map<string, NotificationRecord[]>();
  private readonly auditLogs: AdminAuditLogRecord[] = [];
  private systemConfig: SystemConfigRecord = {
    key: 'global',
    maintenanceMode: false,
    dailyBonusMilev: 10,
    dailyBonusXp: 25,
    referralRewardMilev: 25,
    updatedByUserId: null,
    updatedAt: new Date().toISOString(),
  };
  private readonly posts: CommunityPostRecord[] = [];
  private readonly postLikes = new Map<string, Set<string>>();

  constructor() {
    this.seedInitialCommunityPosts();
  }

  private seedInitialCommunityPosts(): void {
    const now = new Date().toISOString();
    const post1Id = '00000000-0000-4000-8000-000000000001';
    const post2Id = '00000000-0000-4000-8000-000000000002';

    this.posts.push(
      {
        id: post1Id,
        authorUserId: null,
        authorName: 'MILEV Official',
        authorHandle: '@MILEV_HQ',
        authorVerified: true,
        authorRoleKey: 'ecosystemTeam',
        content: '',
        contentKey: 'official1',
        likesCount: 1254,
        likedByMe: false,
        sharesCount: 321,
        createdAt: now,
        comments: [
          {
            id: '00000000-0000-4000-8000-000000000101',
            postId: post1Id,
            authorUserId: null,
            authorName: 'Sami Tech',
            authorHandle: '@sami_dev',
            text: '',
            textKey: 'comment1',
            createdAt: now,
          },
          {
            id: '00000000-0000-4000-8000-000000000102',
            postId: post1Id,
            authorUserId: null,
            authorName: 'Clara M.',
            authorHandle: '@clara_ux',
            text: '',
            textKey: 'comment2',
            createdAt: now,
          },
        ],
      },
      {
        id: post2Id,
        authorUserId: null,
        authorName: 'Tech MILEV',
        authorHandle: '@TechMILEV',
        authorVerified: true,
        authorRoleKey: 'architecture',
        content: '',
        contentKey: 'tech2',
        likesCount: 482,
        likedByMe: false,
        sharesCount: 64,
        createdAt: now,
        comments: [],
      }
    );
  }

  public async healthCheck(): Promise<boolean> {
    return true;
  }

  public async upsertTelegramUser(
    input: UpsertTelegramUserInput
  ): Promise<UpsertTelegramUserResult> {
    const now = new Date().toISOString();
    const existingId = this.userIdByTelegramId.get(input.telegramUserId);

    if (existingId) {
      const existing = this.usersById.get(existingId)!;
      const updated: UserRecord = {
        ...existing,
        username: input.username,
        firstName: input.firstName,
        lastName: input.lastName,
        languageCode: input.languageCode,
        isPremium: input.isPremium,
        updatedAt: now,
        lastLoginAt: now,
      };
      this.usersById.set(existing.id, updated);
      const preferences = await this.getPreferences(existing.id);
      return { user: updated, preferences, isNewUser: false };
    }

    const id = crypto.randomUUID();
    const user: UserRecord = {
      id,
      telegramUserId: input.telegramUserId,
      username: input.username,
      firstName: input.firstName,
      lastName: input.lastName,
      languageCode: input.languageCode,
      isPremium: input.isPremium,
      role: 'pioneer',
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
    };

    const initialLang: LanguagePreference =
      input.languageCode === 'ar' || input.languageCode === 'fr' ? input.languageCode : 'en';

    const preferences: UserPreferencesRecord = {
      userId: id,
      theme: 'dark',
      language: initialLang,
      notificationsEnabled: true,
      soundEnabled: false,
      batterySaver: false,
      hideBalances: false,
      updatedAt: now,
    };

    const referralCode = `MILEV-${crypto
      .createHash('sha256')
      .update(id)
      .digest('hex')
      .slice(0, 8)
      .toUpperCase()}`;

    this.usersById.set(id, user);
    this.userIdByTelegramId.set(input.telegramUserId, id);
    this.preferencesByUserId.set(id, preferences);
    this.balancesByUserId.set(id, { userId: id, milevBalance: 150, updatedAt: now });
    this.referralCodeByUserId.set(id, referralCode);
    this.userIdByReferralCode.set(referralCode, id);
    this.referralStatsByUserId.set(id, { count: 0, earnedMilev: 0 });
    this.notificationsByUserId.set(id, [
      {
        id: crypto.randomUUID(),
        userId: id,
        titleKey: 'welcome',
        bodyKey: 'welcomeBody',
        category: 'system',
        read: false,
        createdAt: now,
      },
    ]);
    this.rewardsByUserId.set(id, {
      userId: id,
      xp: 320,
      streakDays: 5,
      lastDailyClaimAt: null,
      dailyClaimed: false,
      completedTaskIds: [],
      achievements: DEFAULT_ACHIEVEMENTS.map((a) => ({ ...a })),
      updatedAt: now,
    });
    this.activitiesByUserId.set(id, [
      {
        id: crypto.randomUUID(),
        userId: id,
        eventType: 'receive',
        titleKey: 'receive',
        counterparty: '@user_123',
        counterpartyKey: null,
        taskPlatform: null,
        amount: 50,
        symbol: 'MILEV',
        status: 'demo_completed',
        createdAt: now,
      },
      {
        id: crypto.randomUUID(),
        userId: id,
        eventType: 'reward',
        titleKey: 'reward',
        counterparty: '',
        counterpartyKey: 'rewardsCenter',
        taskPlatform: null,
        amount: 100,
        symbol: 'MILEV',
        status: 'demo_completed',
        createdAt: now,
      },
    ]);

    return { user, preferences, isNewUser: true };
  }

  public async upsertFirebaseUser(
    input: UpsertFirebaseUserInput
  ): Promise<UpsertFirebaseUserResult> {
    const now = new Date().toISOString();
    const existingId = this.userIdByFirebaseUid.get(input.firebaseUid);
    if (existingId) {
      const existing = this.usersById.get(existingId);
      if (existing) {
        const updated: UserRecord = {
          ...existing,
          firebaseUid: input.firebaseUid,
          email: input.email ?? existing.email ?? null,
          emailVerified: input.emailVerified,
          authProvider: input.signInProvider ?? existing.authProvider ?? 'firebase',
          photoUrl: input.photoUrl ?? existing.photoUrl ?? null,
          updatedAt: now,
          lastLoginAt: now,
        };
        this.usersById.set(existing.id, updated);
        const preferences = await this.getPreferences(existing.id);
        return { user: updated, preferences, isNewUser: false };
      }
    }

    const id = input.firebaseUid;
    const rawName = (input.displayName || '').trim();
    const nameParts = rawName
      ? rawName.split(/\s+/)
      : [input.email ? input.email.split('@')[0] : 'MILEV Pioneer'];
    const user: UserRecord = {
      id,
      firebaseUid: input.firebaseUid,
      telegramUserId: null,
      username: null,
      email: input.email,
      emailVerified: input.emailVerified,
      authProvider: input.signInProvider ?? 'password',
      photoUrl: input.photoUrl,
      firstName: nameParts[0] || 'Pioneer',
      lastName: nameParts.length > 1 ? nameParts.slice(1).join(' ') : null,
      languageCode: input.languageCode ?? null,
      isPremium: false,
      role: 'pioneer',
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
    };

    const initialLang: LanguagePreference =
      input.languageCode === 'ar' || input.languageCode === 'fr' ? input.languageCode : 'en';
    const preferences: UserPreferencesRecord = {
      userId: id,
      theme: 'dark',
      language: initialLang,
      notificationsEnabled: true,
      soundEnabled: false,
      batterySaver: false,
      hideBalances: false,
      updatedAt: now,
    };

    const referralCode = `MILEV-${crypto
      .createHash('sha256')
      .update(id)
      .digest('hex')
      .slice(0, 8)
      .toUpperCase()}`;

    this.usersById.set(id, user);
    this.userIdByFirebaseUid.set(input.firebaseUid, id);
    this.preferencesByUserId.set(id, preferences);
    this.balancesByUserId.set(id, { userId: id, milevBalance: 150, updatedAt: now });
    this.referralCodeByUserId.set(id, referralCode);
    this.userIdByReferralCode.set(referralCode, id);
    this.referralStatsByUserId.set(id, { count: 0, earnedMilev: 0 });
    this.notificationsByUserId.set(id, [
      {
        id: crypto.randomUUID(),
        userId: id,
        titleKey: 'welcome',
        bodyKey: 'welcomeBody',
        category: 'system',
        read: false,
        createdAt: now,
      },
    ]);
    this.rewardsByUserId.set(id, {
      userId: id,
      xp: 320,
      streakDays: 5,
      lastDailyClaimAt: null,
      dailyClaimed: false,
      completedTaskIds: [],
      achievements: DEFAULT_ACHIEVEMENTS.map((a) => ({ ...a })),
      updatedAt: now,
    });
    this.activitiesByUserId.set(id, [
      {
        id: crypto.randomUUID(),
        userId: id,
        eventType: 'receive',
        titleKey: 'receive',
        counterparty: '@user_123',
        counterpartyKey: null,
        taskPlatform: null,
        amount: 50,
        symbol: 'MILEV',
        status: 'demo_completed',
        createdAt: now,
      },
      {
        id: crypto.randomUUID(),
        userId: id,
        eventType: 'reward',
        titleKey: 'reward',
        counterparty: '',
        counterpartyKey: 'rewardsCenter',
        taskPlatform: null,
        amount: 100,
        symbol: 'MILEV',
        status: 'demo_completed',
        createdAt: now,
      },
    ]);

    return { user, preferences, isNewUser: true };
  }

  public async issueLegacyRecoveryCode(
    actorUserId: string,
    targetUserIdOrTelegramId: string | number,
    ttlMinutes = 30
  ): Promise<LegacyRecoveryCodeIssueResult> {
    const targetId =
      typeof targetUserIdOrTelegramId === 'number' || /^\d+$/.test(String(targetUserIdOrTelegramId))
        ? this.userIdByTelegramId.get(Number(targetUserIdOrTelegramId))
        : String(targetUserIdOrTelegramId).trim();
    if (!targetId) {
      throw new NotFoundError('LEGACY_USER_NOT_FOUND', 'Target legacy account was not found.');
    }
    const targetUser = this.usersById.get(targetId);
    if (!targetUser || typeof targetUser.telegramUserId !== 'number') {
      throw new NotFoundError('LEGACY_USER_NOT_FOUND', 'Target legacy account was not found.');
    }
    const raw = crypto.randomBytes(6).toString('hex').toUpperCase();
    const code = `MLV-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + Math.max(5, ttlMinutes) * 60_000).toISOString();
    this.legacyRecoveryCodes.set(codeHash, {
      codeHash,
      targetUserId: targetId,
      telegramUserId: targetUser.telegramUserId,
      expiresAt,
      usedAt: null,
      usedByFirebaseUid: null,
    });
    this.auditLogs.unshift({
      id: crypto.randomUUID(),
      actorUserId,
      action: 'ISSUE_LEGACY_RECOVERY_CODE',
      targetType: 'user',
      targetId,
      metadata: { telegramUserId: targetUser.telegramUserId, expiresAt },
      createdAt: now.toISOString(),
    });
    return {
      code,
      codeHash,
      targetUserId: targetId,
      telegramUserId: targetUser.telegramUserId,
      expiresAt,
    };
  }

  public async linkLegacyTelegramAccount(
    firebaseUid: string,
    proof: { recoveryCode?: string; verifiedTelegramUserId?: number }
  ): Promise<LinkLegacyAccountResult> {
    const currentUserId = this.userIdByFirebaseUid.get(firebaseUid);
    if (!currentUserId) {
      throw new NotFoundError('USER_NOT_FOUND', 'Active Firebase account profile not found.');
    }
    const now = new Date().toISOString();
    let legacyUserId: string | undefined;
    let usedHash: string | null = null;

    if (proof.recoveryCode) {
      usedHash = crypto
        .createHash('sha256')
        .update(proof.recoveryCode.trim().toUpperCase())
        .digest('hex');
      const rec = this.legacyRecoveryCodes.get(usedHash);
      if (!rec) {
        throw new NotFoundError('INVALID_RECOVERY_CODE', 'Recovery code is invalid or expired.');
      }
      if (rec.usedAt) {
        throw new ConflictError('RECOVERY_CODE_USED', 'This recovery code has already been used.');
      }
      if (new Date(rec.expiresAt).getTime() <= Date.now()) {
        throw new BadRequestError('RECOVERY_CODE_EXPIRED', 'This recovery code has expired.');
      }
      legacyUserId = rec.targetUserId;
    } else if (typeof proof.verifiedTelegramUserId === 'number') {
      legacyUserId = this.userIdByTelegramId.get(proof.verifiedTelegramUserId);
    } else {
      throw new BadRequestError('LEGACY_PROOF_REQUIRED', 'Recovery proof is required.');
    }

    if (!legacyUserId) {
      throw new NotFoundError('LEGACY_USER_NOT_FOUND', 'Target legacy account not found.');
    }
    const legacyUser = this.usersById.get(legacyUserId);
    if (!legacyUser) {
      throw new NotFoundError('LEGACY_USER_NOT_FOUND', 'Target legacy account not found.');
    }
    if (legacyUser.firebaseUid && legacyUser.firebaseUid !== firebaseUid) {
      throw new ConflictError(
        'LEGACY_ACCOUNT_ALREADY_LINKED',
        'This legacy account is already linked to another login.'
      );
    }

    const legacyBalance = (await this.getBalance(legacyUserId)).milevBalance;
    if (currentUserId === legacyUserId) {
      if (usedHash) {
        const rec = this.legacyRecoveryCodes.get(usedHash)!;
        rec.usedAt = now;
        rec.usedByFirebaseUid = firebaseUid;
      }
      return {
        linked: true,
        alreadyLinked: true,
        user: legacyUser,
        preferences: await this.getPreferences(legacyUserId),
        milevBalance: legacyBalance,
      };
    }

    const currentUser = this.usersById.get(currentUserId);
    const currentBalance = (await this.getBalance(currentUserId)).milevBalance;
    const currentReward = await this.getRewardProgress(currentUserId);
    if (
      currentUser?.telegramUserId ||
      currentBalance !== 150 ||
      this.referralByUserId.has(currentUserId) ||
      Boolean(currentReward.lastDailyClaimAt) ||
      currentReward.completedTaskIds.length > 0
    ) {
      throw new ConflictError(
        'ACCOUNT_HAS_EXISTING_ACTIVITY',
        'Cannot overwrite an account with existing rewards, referrals, or transfers.'
      );
    }

    const updatedLegacy: UserRecord = {
      ...legacyUser,
      firebaseUid,
      email: currentUser?.email ?? legacyUser.email ?? null,
      emailVerified: currentUser?.emailVerified ?? true,
      authProvider: currentUser?.authProvider ?? legacyUser.authProvider ?? 'firebase',
      photoUrl: currentUser?.photoUrl ?? legacyUser.photoUrl ?? null,
      legacyLinkedAt: now,
      updatedAt: now,
      lastLoginAt: now,
    };
    this.usersById.set(legacyUserId, updatedLegacy);
    this.userIdByFirebaseUid.set(firebaseUid, legacyUserId);
    if (usedHash) {
      const rec = this.legacyRecoveryCodes.get(usedHash)!;
      rec.usedAt = now;
      rec.usedByFirebaseUid = firebaseUid;
    }

    const oldCode = this.referralCodeByUserId.get(currentUserId);
    if (oldCode) {
      this.userIdByReferralCode.delete(oldCode);
      this.referralCodeByUserId.delete(currentUserId);
    }
    this.usersById.delete(currentUserId);
    this.preferencesByUserId.delete(currentUserId);
    this.rewardsByUserId.delete(currentUserId);
    this.balancesByUserId.delete(currentUserId);
    this.activitiesByUserId.delete(currentUserId);

    this.auditLogs.unshift({
      id: crypto.randomUUID(),
      actorUserId: legacyUserId,
      action: 'LINK_LEGACY_TELEGRAM_ACCOUNT',
      targetType: 'user',
      targetId: legacyUserId,
      metadata: { firebaseUid, previousShellUserId: currentUserId, preservedBalance: legacyBalance },
      createdAt: now,
    });

    return {
      linked: true,
      alreadyLinked: false,
      user: updatedLegacy,
      preferences: await this.getPreferences(legacyUserId),
      milevBalance: legacyBalance,
    };
  }

  public async getUserById(userId: string): Promise<UserRecord | null> {
    return this.usersById.get(userId) ?? null;
  }

  public async createSession(input: CreateSessionInput): Promise<SessionRecord> {
    const now = new Date().toISOString();
    const session: SessionRecord = {
      id: crypto.randomUUID(),
      userId: input.userId,
      tokenHash: input.tokenHash,
      csrfTokenHash: input.csrfTokenHash,
      userAgent: input.userAgent,
      ipHash: input.ipHash,
      expiresAt: input.expiresAt.toISOString(),
      revokedAt: null,
      createdAt: now,
      lastSeenAt: now,
    };
    this.sessionsById.set(session.id, session);
    this.sessionIdByTokenHash.set(session.tokenHash, session.id);
    return session;
  }

  public async findActiveSessionByTokenHash(tokenHash: string): Promise<{
    session: SessionRecord;
    user: UserRecord;
  } | null> {
    const sessionId = this.sessionIdByTokenHash.get(tokenHash);
    if (!sessionId) return null;
    const session = this.sessionsById.get(sessionId);
    if (!session || session.revokedAt) return null;
    if (new Date(session.expiresAt).getTime() <= Date.now()) return null;
    const user = this.usersById.get(session.userId);
    if (!user) return null;
    return { session, user };
  }

  public async touchSession(sessionId: string): Promise<void> {
    const session = this.sessionsById.get(sessionId);
    if (session) {
      this.sessionsById.set(sessionId, {
        ...session,
        lastSeenAt: new Date().toISOString(),
      });
    }
  }

  public async revokeSession(sessionId: string): Promise<void> {
    const session = this.sessionsById.get(sessionId);
    if (session && !session.revokedAt) {
      this.sessionsById.set(sessionId, {
        ...session,
        revokedAt: new Date().toISOString(),
      });
    }
  }

  public async getPreferences(userId: string): Promise<UserPreferencesRecord> {
    const existing = this.preferencesByUserId.get(userId);
    if (existing) return existing;
    const created: UserPreferencesRecord = {
      userId,
      theme: 'dark',
      language: 'en',
      notificationsEnabled: true,
      soundEnabled: false,
      batterySaver: false,
      hideBalances: false,
      updatedAt: new Date().toISOString(),
    };
    this.preferencesByUserId.set(userId, created);
    return created;
  }

  public async updatePreferences(
    userId: string,
    patch: UpdatePreferencesInput
  ): Promise<UserPreferencesRecord> {
    const current = await this.getPreferences(userId);
    const updated: UserPreferencesRecord = {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.preferencesByUserId.set(userId, updated);
    return updated;
  }

  public async listActivityForUser(userId: string, limit = 50): Promise<ActivityEventRecord[]> {
    const list = this.activitiesByUserId.get(userId) ?? [];
    return list.slice(0, Math.min(Math.max(1, limit), 100));
  }

  public async getRewardProgress(userId: string): Promise<RewardProgressRecord> {
    const existing = this.rewardsByUserId.get(userId);
    if (existing) {
      return {
        ...existing,
        dailyClaimed: isSameUtcDay(existing.lastDailyClaimAt),
      };
    }
    const created: RewardProgressRecord = {
      userId,
      xp: 320,
      streakDays: 5,
      lastDailyClaimAt: null,
      dailyClaimed: false,
      completedTaskIds: [],
      achievements: DEFAULT_ACHIEVEMENTS.map((a) => ({ ...a })),
      updatedAt: new Date().toISOString(),
    };
    this.rewardsByUserId.set(userId, created);
    return created;
  }

  public async claimDailyBonus(userId: string): Promise<{
    alreadyClaimed: boolean;
    progress: RewardProgressRecord;
    activityEvent?: ActivityEventRecord;
  }> {
    const current = await this.getRewardProgress(userId);
    if (current.dailyClaimed) {
      return { alreadyClaimed: true, progress: current };
    }
    const now = new Date().toISOString();
    const updated: RewardProgressRecord = {
      ...current,
      xp: current.xp + 25,
      streakDays: current.streakDays + 1,
      lastDailyClaimAt: now,
      dailyClaimed: true,
      updatedAt: now,
    };
    this.rewardsByUserId.set(userId, updated);

    const event: ActivityEventRecord = {
      id: crypto.randomUUID(),
      userId,
      eventType: 'reward',
      titleKey: 'reward',
      counterparty: '',
      counterpartyKey: 'dailyCheckIn',
      taskPlatform: null,
      amount: 10,
      symbol: 'MILEV',
      status: 'demo_completed',
      createdAt: now,
    };
    const prev = this.activitiesByUserId.get(userId) ?? [];
    this.activitiesByUserId.set(userId, [event, ...prev]);

    return { alreadyClaimed: false, progress: updated, activityEvent: event };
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
    const current = await this.getRewardProgress(userId);
    if (current.completedTaskIds.includes(taskId)) {
      return { alreadyCompleted: true, progress: current };
    }
    const now = new Date().toISOString();
    const updated: RewardProgressRecord = {
      ...current,
      xp: current.xp + 20,
      completedTaskIds: [...current.completedTaskIds, taskId],
      updatedAt: now,
    };
    this.rewardsByUserId.set(userId, updated);

    const event: ActivityEventRecord = {
      id: crypto.randomUUID(),
      userId,
      eventType: 'reward',
      titleKey: 'reward',
      counterparty: '',
      counterpartyKey: 'taskBonus',
      taskPlatform: platform.toUpperCase(),
      amount: rewardAmount,
      symbol: 'MILEV',
      status: 'demo_completed',
      createdAt: now,
    };
    const prev = this.activitiesByUserId.get(userId) ?? [];
    this.activitiesByUserId.set(userId, [event, ...prev]);

    return { alreadyCompleted: false, progress: updated, activityEvent: event };
  }

  public async listCommunityPosts(
    viewerUserId: string,
    limit = 30
  ): Promise<CommunityPostRecord[]> {
    const safeLimit = Math.min(Math.max(1, limit), 50);
    return this.posts.slice(0, safeLimit).map((post) => {
      const likers = this.postLikes.get(post.id);
      return {
        ...post,
        likedByMe: Boolean(likers?.has(viewerUserId)),
        comments: post.comments.map((c) => ({ ...c })),
      };
    });
  }

  public async createCommunityPost(userId: string, content: string): Promise<CommunityPostRecord> {
    const user = await this.getUserById(userId);
    if (!user) {
      throw new NotFoundError('USER_NOT_FOUND', 'User not found.');
    }
    const authorName = [user.firstName, user.lastName].filter(Boolean).join(' ');
    const authorHandle = formatDevHandle(user);
    const post: CommunityPostRecord = {
      id: crypto.randomUUID(),
      authorUserId: user.id,
      authorName,
      authorHandle,
      authorVerified: false,
      authorRoleKey: 'pioneerMember',
      content,
      contentKey: null,
      likesCount: 0,
      likedByMe: false,
      sharesCount: 0,
      createdAt: new Date().toISOString(),
      comments: [],
    };
    this.posts.unshift(post);
    return { ...post };
  }

  public async toggleCommunityPostLike(
    userId: string,
    postId: string
  ): Promise<{ likedByMe: boolean; likesCount: number }> {
    const post = this.posts.find((p) => p.id === postId);
    if (!post) {
      throw new NotFoundError('POST_NOT_FOUND', 'Community post not found.');
    }
    let likers = this.postLikes.get(postId);
    if (!likers) {
      likers = new Set<string>();
      this.postLikes.set(postId, likers);
    }

    let likedByMe: boolean;
    if (likers.has(userId)) {
      likers.delete(userId);
      post.likesCount = Math.max(0, post.likesCount - 1);
      likedByMe = false;
    } else {
      likers.add(userId);
      post.likesCount += 1;
      likedByMe = true;
    }
    return { likedByMe, likesCount: post.likesCount };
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
    const post = this.posts.find((p) => p.id === postId);
    if (!post) {
      throw new NotFoundError('POST_NOT_FOUND', 'Community post not found.');
    }
    const authorName = [user.firstName, user.lastName].filter(Boolean).join(' ');
    const authorHandle = formatDevHandle(user);

    const comment: CommunityCommentRecord = {
      id: crypto.randomUUID(),
      postId,
      authorUserId: user.id,
      authorName,
      authorHandle,
      text,
      textKey: null,
      createdAt: new Date().toISOString(),
    };
    post.comments.push(comment);
    return { ...comment };
  }

  public async getBalance(userId: string): Promise<UserBalanceRecord> {
    if (!this.usersById.has(userId)) {
      throw new NotFoundError('USER_NOT_FOUND', 'User not found.');
    }
    return (
      this.balancesByUserId.get(userId) ?? {
        userId,
        milevBalance: 150,
        updatedAt: new Date().toISOString(),
      }
    );
  }

  public async transferMilev(
    fromUserId: string,
    recipientIdentifier: string,
    amount: number,
    idempotencyKey: string
  ): Promise<BalanceTransferResult> {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestError('INVALID_AMOUNT', 'Transfer amount must be greater than zero.');
    }
    const cleanKey = idempotencyKey.trim();
    const ledgerKey = `${fromUserId}:${cleanKey}`;
    const cached = this.transferLedger.get(ledgerKey);
    if (cached) {
      return {
        ...cached,
        alreadyProcessed: true,
        balance: await this.getBalance(fromUserId),
      };
    }

    const sender = this.usersById.get(fromUserId);
    if (!sender) {
      throw new NotFoundError('USER_NOT_FOUND', 'Sender not found.');
    }

    const targetTrimmed = recipientIdentifier.trim().replace(/^@/, '').toLowerCase();
    let recipient: UserRecord | undefined;
    for (const candidate of this.usersById.values()) {
      if (
        candidate.id === recipientIdentifier.trim() ||
        candidate.username?.toLowerCase() === targetTrimmed ||
        `tg_${candidate.telegramUserId}` === recipientIdentifier.trim().toLowerCase()
      ) {
        recipient = candidate;
        break;
      }
    }
    if (!recipient) {
      throw new NotFoundError('RECIPIENT_NOT_FOUND', 'Recipient user could not be found.');
    }
    if (recipient.id === fromUserId) {
      throw new BadRequestError('SELF_TRANSFER_NOT_ALLOWED', 'Cannot transfer MILEV to yourself.');
    }

    const senderBal = await this.getBalance(fromUserId);
    if (senderBal.milevBalance < amount) {
      throw new BadRequestError('INSUFFICIENT_BALANCE', 'Insufficient MILEV balance.');
    }
    const recipientBal = await this.getBalance(recipient.id);
    const now = new Date().toISOString();

    const nextSenderBal: UserBalanceRecord = {
      userId: fromUserId,
      milevBalance: Math.round((senderBal.milevBalance - amount) * 10000) / 10000,
      updatedAt: now,
    };
    const nextRecipientBal: UserBalanceRecord = {
      userId: recipient.id,
      milevBalance: Math.round((recipientBal.milevBalance + amount) * 10000) / 10000,
      updatedAt: now,
    };
    this.balancesByUserId.set(fromUserId, nextSenderBal);
    this.balancesByUserId.set(recipient.id, nextRecipientBal);

    const senderEvent: ActivityEventRecord = {
      id: crypto.randomUUID(),
      userId: fromUserId,
      eventType: 'send',
      titleKey: 'send',
      counterparty: formatDevHandle(recipient),
      counterpartyKey: null,
      taskPlatform: null,
      amount,
      symbol: 'MILEV',
      status: 'completed',
      createdAt: now,
    };
    const recipientEvent: ActivityEventRecord = {
      id: crypto.randomUUID(),
      userId: recipient.id,
      eventType: 'receive',
      titleKey: 'receive',
      counterparty: formatDevHandle(sender),
      counterpartyKey: null,
      taskPlatform: null,
      amount,
      symbol: 'MILEV',
      status: 'completed',
      createdAt: now,
    };

    this.activitiesByUserId.set(fromUserId, [
      senderEvent,
      ...(this.activitiesByUserId.get(fromUserId) ?? []),
    ]);
    this.activitiesByUserId.set(recipient.id, [
      recipientEvent,
      ...(this.activitiesByUserId.get(recipient.id) ?? []),
    ]);

    const result: BalanceTransferResult = {
      alreadyProcessed: false,
      balance: nextSenderBal,
      senderEvent,
      recipientEvent,
    };
    this.transferLedger.set(ledgerKey, result);
    return result;
  }

  public async getReferralSummary(userId: string): Promise<ReferralSummaryRecord> {
    if (!this.usersById.has(userId)) {
      throw new NotFoundError('USER_NOT_FOUND', 'User not found.');
    }
    const referralCode =
      this.referralCodeByUserId.get(userId) ??
      `MILEV-${crypto.createHash('sha256').update(userId).digest('hex').slice(0, 8).toUpperCase()}`;
    const referred = this.referralByUserId.get(userId);
    const stats = this.referralStatsByUserId.get(userId) ?? { count: 0, earnedMilev: 0 };
    return {
      referralCode,
      referredByUserId: referred?.referrerUserId ?? null,
      totalReferrals: stats.count,
      totalEarnedMilev: stats.earnedMilev,
    };
  }

  public async applyReferralCode(
    userId: string,
    referralCode: string
  ): Promise<ApplyReferralResult> {
    if (!this.usersById.has(userId)) {
      throw new NotFoundError('USER_NOT_FOUND', 'User not found.');
    }
    const existing = this.referralByUserId.get(userId);
    if (existing) {
      return {
        alreadyApplied: true,
        referral: existing,
        balance: await this.getBalance(userId),
        progress: await this.getRewardProgress(userId),
      };
    }

    const code = referralCode.trim().toUpperCase();
    const referrerUserId = this.userIdByReferralCode.get(code);
    if (!referrerUserId) {
      throw new NotFoundError('REFERRAL_CODE_NOT_FOUND', 'Referral code was not found.');
    }
    if (referrerUserId === userId) {
      throw new BadRequestError(
        'SELF_REFERRAL_NOT_ALLOWED',
        'You cannot apply your own referral code.'
      );
    }

    const now = new Date().toISOString();
    const rewardMilev = this.systemConfig.referralRewardMilev;
    const rewardXp = 50;
    const referral: ReferralRecord = {
      referredUserId: userId,
      referrerUserId,
      referralCode: code,
      rewardMilev,
      rewardXp,
      createdAt: now,
    };
    this.referralByUserId.set(userId, referral);

    const userBal = await this.getBalance(userId);
    const nextUserBal: UserBalanceRecord = {
      userId,
      milevBalance: userBal.milevBalance + rewardMilev,
      updatedAt: now,
    };
    this.balancesByUserId.set(userId, nextUserBal);

    const refBal = await this.getBalance(referrerUserId);
    this.balancesByUserId.set(referrerUserId, {
      userId: referrerUserId,
      milevBalance: refBal.milevBalance + rewardMilev,
      updatedAt: now,
    });

    const prevStats = this.referralStatsByUserId.get(referrerUserId) ?? { count: 0, earnedMilev: 0 };
    this.referralStatsByUserId.set(referrerUserId, {
      count: prevStats.count + 1,
      earnedMilev: prevStats.earnedMilev + rewardMilev,
    });

    const userProgress = await this.getRewardProgress(userId);
    const nextProgress: RewardProgressRecord = {
      ...userProgress,
      xp: userProgress.xp + rewardXp,
      updatedAt: now,
    };
    this.rewardsByUserId.set(userId, nextProgress);

    return {
      alreadyApplied: false,
      referral,
      balance: nextUserBal,
      progress: nextProgress,
    };
  }

  public async listNotifications(userId: string, limit = 30): Promise<NotificationRecord[]> {
    const items = this.notificationsByUserId.get(userId) ?? [];
    return items.slice(0, Math.min(Math.max(1, limit), 100));
  }

  public async markAllNotificationsRead(userId: string): Promise<number> {
    const items = this.notificationsByUserId.get(userId) ?? [];
    let count = 0;
    for (const item of items) {
      if (!item.read) {
        item.read = true;
        count += 1;
      }
    }
    return count;
  }

  public async getSystemConfig(): Promise<SystemConfigRecord> {
    return { ...this.systemConfig };
  }

  public async updateSystemConfig(
    actorUserId: string,
    patch: Partial<
      Pick<
        SystemConfigRecord,
        'maintenanceMode' | 'dailyBonusMilev' | 'dailyBonusXp' | 'referralRewardMilev'
      >
    >
  ): Promise<SystemConfigRecord> {
    const now = new Date().toISOString();
    this.systemConfig = {
      ...this.systemConfig,
      ...patch,
      updatedByUserId: actorUserId,
      updatedAt: now,
    };
    this.auditLogs.unshift({
      id: crypto.randomUUID(),
      actorUserId,
      action: 'UPDATE_SYSTEM_CONFIG',
      targetType: 'system_config',
      targetId: 'global',
      metadata: { ...patch },
      createdAt: now,
    });
    return { ...this.systemConfig };
  }

  public async updateUserRole(
    actorUserId: string,
    targetUserId: string,
    role: 'pioneer' | 'admin'
  ): Promise<UserRecord> {
    const user = this.usersById.get(targetUserId);
    if (!user) {
      throw new NotFoundError('USER_NOT_FOUND', 'Target user not found.');
    }
    const now = new Date().toISOString();
    const updated: UserRecord = { ...user, role, updatedAt: now };
    this.usersById.set(targetUserId, updated);
    this.auditLogs.unshift({
      id: crypto.randomUUID(),
      actorUserId,
      action: 'UPDATE_USER_ROLE',
      targetType: 'user',
      targetId: targetUserId,
      metadata: { previousRole: user.role, nextRole: role },
      createdAt: now,
    });
    return updated;
  }

  public async listAuditLogs(limit = 50): Promise<AdminAuditLogRecord[]> {
    return this.auditLogs.slice(0, Math.min(Math.max(1, limit), 100));
  }
}
