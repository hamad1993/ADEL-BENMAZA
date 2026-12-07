import crypto from 'node:crypto';
import { NotFoundError } from '../utils/errors.js';
import { DEFAULT_ACHIEVEMENTS, isSameUtcDay, } from './types.js';
/**
 * Explicitly development/test-only in-memory repository.
 * Used ONLY when NODE_ENV !== 'production' and DATABASE_URL is absent.
 * Never reachable in production.
 */
export class DevMemoryRepository {
    kind = 'memory';
    usersById = new Map();
    userIdByTelegramId = new Map();
    preferencesByUserId = new Map();
    sessionsById = new Map();
    sessionIdByTokenHash = new Map();
    activitiesByUserId = new Map();
    rewardsByUserId = new Map();
    posts = [];
    postLikes = new Map();
    constructor() {
        this.seedInitialCommunityPosts();
    }
    seedInitialCommunityPosts() {
        const now = new Date().toISOString();
        const post1Id = '00000000-0000-4000-8000-000000000001';
        const post2Id = '00000000-0000-4000-8000-000000000002';
        this.posts.push({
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
        }, {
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
        });
    }
    async healthCheck() {
        return true;
    }
    async upsertTelegramUser(input) {
        const now = new Date().toISOString();
        const existingId = this.userIdByTelegramId.get(input.telegramUserId);
        if (existingId) {
            const existing = this.usersById.get(existingId);
            const updated = {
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
        const user = {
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
        const initialLang = input.languageCode === 'ar' || input.languageCode === 'fr' ? input.languageCode : 'en';
        const preferences = {
            userId: id,
            theme: 'dark',
            language: initialLang,
            notificationsEnabled: true,
            soundEnabled: false,
            batterySaver: false,
            hideBalances: false,
            updatedAt: now,
        };
        this.usersById.set(id, user);
        this.userIdByTelegramId.set(input.telegramUserId, id);
        this.preferencesByUserId.set(id, preferences);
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
    async getUserById(userId) {
        return this.usersById.get(userId) ?? null;
    }
    async createSession(input) {
        const now = new Date().toISOString();
        const session = {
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
    async findActiveSessionByTokenHash(tokenHash) {
        const sessionId = this.sessionIdByTokenHash.get(tokenHash);
        if (!sessionId)
            return null;
        const session = this.sessionsById.get(sessionId);
        if (!session || session.revokedAt)
            return null;
        if (new Date(session.expiresAt).getTime() <= Date.now())
            return null;
        const user = this.usersById.get(session.userId);
        if (!user)
            return null;
        return { session, user };
    }
    async touchSession(sessionId) {
        const session = this.sessionsById.get(sessionId);
        if (session) {
            this.sessionsById.set(sessionId, {
                ...session,
                lastSeenAt: new Date().toISOString(),
            });
        }
    }
    async revokeSession(sessionId) {
        const session = this.sessionsById.get(sessionId);
        if (session && !session.revokedAt) {
            this.sessionsById.set(sessionId, {
                ...session,
                revokedAt: new Date().toISOString(),
            });
        }
    }
    async getPreferences(userId) {
        const existing = this.preferencesByUserId.get(userId);
        if (existing)
            return existing;
        const created = {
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
    async updatePreferences(userId, patch) {
        const current = await this.getPreferences(userId);
        const updated = {
            ...current,
            ...patch,
            updatedAt: new Date().toISOString(),
        };
        this.preferencesByUserId.set(userId, updated);
        return updated;
    }
    async listActivityForUser(userId, limit = 50) {
        const list = this.activitiesByUserId.get(userId) ?? [];
        return list.slice(0, Math.min(Math.max(1, limit), 100));
    }
    async getRewardProgress(userId) {
        const existing = this.rewardsByUserId.get(userId);
        if (existing) {
            return {
                ...existing,
                dailyClaimed: isSameUtcDay(existing.lastDailyClaimAt),
            };
        }
        const created = {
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
    async claimDailyBonus(userId) {
        const current = await this.getRewardProgress(userId);
        if (current.dailyClaimed) {
            return { alreadyClaimed: true, progress: current };
        }
        const now = new Date().toISOString();
        const updated = {
            ...current,
            xp: current.xp + 25,
            streakDays: current.streakDays + 1,
            lastDailyClaimAt: now,
            dailyClaimed: true,
            updatedAt: now,
        };
        this.rewardsByUserId.set(userId, updated);
        const event = {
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
    async completeRewardTask(userId, taskId, rewardAmount, platform) {
        const current = await this.getRewardProgress(userId);
        if (current.completedTaskIds.includes(taskId)) {
            return { alreadyCompleted: true, progress: current };
        }
        const now = new Date().toISOString();
        const updated = {
            ...current,
            xp: current.xp + 20,
            completedTaskIds: [...current.completedTaskIds, taskId],
            updatedAt: now,
        };
        this.rewardsByUserId.set(userId, updated);
        const event = {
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
    async listCommunityPosts(viewerUserId, limit = 30) {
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
    async createCommunityPost(userId, content) {
        const user = await this.getUserById(userId);
        if (!user) {
            throw new NotFoundError('USER_NOT_FOUND', 'User not found.');
        }
        const authorName = [user.firstName, user.lastName].filter(Boolean).join(' ');
        const authorHandle = user.username ? `@${user.username}` : `tg_${user.telegramUserId}`;
        const post = {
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
    async toggleCommunityPostLike(userId, postId) {
        const post = this.posts.find((p) => p.id === postId);
        if (!post) {
            throw new NotFoundError('POST_NOT_FOUND', 'Community post not found.');
        }
        let likers = this.postLikes.get(postId);
        if (!likers) {
            likers = new Set();
            this.postLikes.set(postId, likers);
        }
        let likedByMe;
        if (likers.has(userId)) {
            likers.delete(userId);
            post.likesCount = Math.max(0, post.likesCount - 1);
            likedByMe = false;
        }
        else {
            likers.add(userId);
            post.likesCount += 1;
            likedByMe = true;
        }
        return { likedByMe, likesCount: post.likesCount };
    }
    async addCommunityPostComment(userId, postId, text) {
        const user = await this.getUserById(userId);
        if (!user) {
            throw new NotFoundError('USER_NOT_FOUND', 'User not found.');
        }
        const post = this.posts.find((p) => p.id === postId);
        if (!post) {
            throw new NotFoundError('POST_NOT_FOUND', 'Community post not found.');
        }
        const authorName = [user.firstName, user.lastName].filter(Boolean).join(' ');
        const authorHandle = user.username ? `@${user.username}` : `tg_${user.telegramUserId}`;
        const comment = {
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
}
