import crypto from 'node:crypto';
import { BadRequestError, ConflictError, NotFoundError, } from '../utils/errors.js';
import { DEFAULT_ACHIEVEMENTS, isSameUtcDay, } from './types.js';
const ADMIN_REF_SYMBOL = Symbol('adminRawRef');
function wrapAdminQuery(query) {
    return {
        where: (field, op, value) => wrapAdminQuery(query.where(field, op, value)),
        orderBy: (field, direction) => wrapAdminQuery(query.orderBy(field, direction)),
        limit: (count) => wrapAdminQuery(query.limit(count)),
        get: async () => {
            const snap = await query.get();
            return {
                empty: snap.empty,
                docs: snap.docs.map((d) => ({
                    id: d.id,
                    exists: d.exists,
                    data: () => d.data(),
                })),
            };
        },
    };
}
function wrapAdminDocRef(ref) {
    return {
        [ADMIN_REF_SYMBOL]: ref,
        id: ref.id,
        path: ref.path,
        collection: (name) => wrapAdminCollectionRef(ref.collection(name)),
        get: async () => {
            const snap = await ref.get();
            return {
                id: snap.id,
                exists: snap.exists,
                data: () => snap.data(),
            };
        },
        set: async (data, options) => {
            if (options?.merge) {
                await ref.set(data, { merge: true });
            }
            else {
                await ref.set(data);
            }
        },
        update: async (data) => {
            await ref.update(data);
        },
        delete: async () => {
            await ref.delete();
        },
    };
}
function wrapAdminCollectionRef(col) {
    const baseQuery = wrapAdminQuery(col);
    return {
        ...baseQuery,
        doc: (id) => wrapAdminDocRef(id ? col.doc(id) : col.doc(crypto.randomUUID())),
    };
}
function unwrapAdminDocRef(ref) {
    return ref[ADMIN_REF_SYMBOL];
}
export function createAdminFirestoreAdapter(db) {
    return {
        collection: (name) => wrapAdminCollectionRef(db.collection(name)),
        doc: (path) => wrapAdminDocRef(db.doc(path)),
        runTransaction: async (fn) => {
            return db.runTransaction(async (adminTx) => {
                const wrappedTx = {
                    get: async (ref) => {
                        const snap = await adminTx.get(unwrapAdminDocRef(ref));
                        return {
                            id: snap.id,
                            exists: snap.exists,
                            data: () => snap.data(),
                        };
                    },
                    set: (ref, data, options) => {
                        if (options?.merge) {
                            adminTx.set(unwrapAdminDocRef(ref), data, { merge: true });
                        }
                        else {
                            adminTx.set(unwrapAdminDocRef(ref), data);
                        }
                    },
                    update: (ref, data) => {
                        adminTx.update(unwrapAdminDocRef(ref), data);
                    },
                    delete: (ref) => {
                        adminTx.delete(unwrapAdminDocRef(ref));
                    },
                };
                return fn(wrappedTx);
            });
        },
    };
}
const DEFAULT_SYSTEM_CONFIG = {
    key: 'global',
    maintenanceMode: false,
    dailyBonusMilev: 10,
    dailyBonusXp: 25,
    referralRewardMilev: 25,
    updatedByUserId: null,
    updatedAt: new Date(0).toISOString(),
};
const INITIAL_STARTER_BALANCE = 150;
const REFERRAL_REWARD_XP = 50;
function toIsoString(value, fallback = new Date().toISOString()) {
    if (typeof value === 'string' && value.length > 0) {
        const d = new Date(value);
        if (!Number.isNaN(d.getTime())) {
            return d.toISOString();
        }
    }
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        return value.toISOString();
    }
    if (value &&
        typeof value === 'object' &&
        'toDate' in value &&
        typeof value.toDate === 'function') {
        return value.toDate().toISOString();
    }
    return fallback;
}
function roundAmount(value) {
    return Math.round(value * 10000) / 10000;
}
function deriveReferralCode(userId) {
    const digest = crypto.createHash('sha256').update(userId).digest('hex').slice(0, 8).toUpperCase();
    return `MILEV-${digest}`;
}
function formatPublicHandle(user) {
    if (user.username && user.username.trim().length > 0) {
        return `@${user.username.trim()}`;
    }
    if (typeof user.telegramUserId === 'number' && Number.isFinite(user.telegramUserId)) {
        return `tg_${user.telegramUserId}`;
    }
    if (user.email && user.email.includes('@')) {
        const local = user.email.split('@')[0].replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 18);
        if (local.length >= 2) {
            return `@${local}`;
        }
    }
    return `@pioneer_${user.id.slice(0, 6)}`;
}
function splitDisplayName(displayName, email) {
    const clean = (displayName || '').trim();
    if (clean.length > 0) {
        const parts = clean.split(/\s+/);
        return {
            firstName: parts[0].slice(0, 128),
            lastName: parts.length > 1 ? parts.slice(1).join(' ').slice(0, 128) : null,
        };
    }
    if (email && email.includes('@')) {
        return {
            firstName: email.split('@')[0].slice(0, 64) || 'Pioneer',
            lastName: null,
        };
    }
    return { firstName: 'MILEV Pioneer', lastName: null };
}
function mapUserDoc(id, data) {
    const now = new Date().toISOString();
    const rawTgId = data.telegramUserId;
    const telegramUserId = typeof rawTgId === 'number' && Number.isFinite(rawTgId)
        ? rawTgId
        : typeof rawTgId === 'string' && /^\d+$/.test(rawTgId)
            ? Number(rawTgId)
            : null;
    return {
        id,
        firebaseUid: typeof data.firebaseUid === 'string' ? data.firebaseUid : null,
        telegramUserId,
        username: typeof data.username === 'string' ? data.username : null,
        email: typeof data.email === 'string' ? data.email : null,
        emailVerified: typeof data.emailVerified === 'boolean' ? data.emailVerified : undefined,
        authProvider: typeof data.authProvider === 'string' ? data.authProvider : null,
        photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : null,
        firstName: String(data.firstName ?? 'Pioneer'),
        lastName: typeof data.lastName === 'string' ? data.lastName : null,
        languageCode: typeof data.languageCode === 'string' ? data.languageCode : null,
        isPremium: Boolean(data.isPremium),
        role: typeof data.role === 'string' ? data.role : 'pioneer',
        legacyLinkedAt: typeof data.legacyLinkedAt === 'string' ? data.legacyLinkedAt : null,
        createdAt: toIsoString(data.createdAt, now),
        updatedAt: toIsoString(data.updatedAt, now),
        lastLoginAt: toIsoString(data.lastLoginAt, now),
    };
}
function mapPreferencesDoc(userId, data) {
    const theme = data.theme === 'auto' || data.theme === 'light' || data.theme === 'dark'
        ? data.theme
        : 'dark';
    const language = data.language === 'ar' || data.language === 'fr' || data.language === 'en'
        ? data.language
        : 'en';
    return {
        userId,
        theme,
        language,
        notificationsEnabled: typeof data.notificationsEnabled === 'boolean' ? data.notificationsEnabled : true,
        soundEnabled: typeof data.soundEnabled === 'boolean' ? data.soundEnabled : false,
        batterySaver: typeof data.batterySaver === 'boolean' ? data.batterySaver : false,
        hideBalances: typeof data.hideBalances === 'boolean' ? data.hideBalances : false,
        updatedAt: toIsoString(data.updatedAt),
    };
}
function mapSessionDoc(data) {
    return {
        id: String(data.id),
        userId: String(data.userId),
        tokenHash: String(data.tokenHash),
        csrfTokenHash: String(data.csrfTokenHash),
        userAgent: typeof data.userAgent === 'string' ? data.userAgent : null,
        ipHash: typeof data.ipHash === 'string' ? data.ipHash : null,
        expiresAt: toIsoString(data.expiresAt),
        revokedAt: data.revokedAt ? toIsoString(data.revokedAt) : null,
        createdAt: toIsoString(data.createdAt),
        lastSeenAt: toIsoString(data.lastSeenAt),
    };
}
function mapActivityDoc(id, userId, data) {
    return {
        id,
        userId,
        eventType: data.eventType ?? 'reward',
        titleKey: String(data.titleKey ?? 'reward'),
        counterparty: String(data.counterparty ?? ''),
        counterpartyKey: typeof data.counterpartyKey === 'string' ? data.counterpartyKey : null,
        taskPlatform: typeof data.taskPlatform === 'string' ? data.taskPlatform : null,
        amount: Number(data.amount ?? 0),
        symbol: String(data.symbol ?? 'MILEV'),
        status: String(data.status ?? 'demo_completed'),
        createdAt: toIsoString(data.createdAt),
    };
}
function mapRewardProgressDoc(userId, data) {
    const lastDailyClaimAt = data.lastDailyClaimAt ? toIsoString(data.lastDailyClaimAt) : null;
    const completedTaskIds = Array.isArray(data.completedTaskIds)
        ? data.completedTaskIds.map((v) => String(v))
        : [];
    const achievements = Array.isArray(data.achievements) && data.achievements.length > 0
        ? data.achievements
        : DEFAULT_ACHIEVEMENTS.map((a) => ({ ...a }));
    return {
        userId,
        xp: Number(data.xp ?? 320),
        streakDays: Number(data.streakDays ?? 5),
        lastDailyClaimAt,
        dailyClaimed: isSameUtcDay(lastDailyClaimAt),
        completedTaskIds,
        achievements,
        updatedAt: toIsoString(data.updatedAt),
    };
}
function mapSystemConfigDoc(data) {
    if (!data) {
        return { ...DEFAULT_SYSTEM_CONFIG, updatedAt: new Date().toISOString() };
    }
    return {
        key: 'global',
        maintenanceMode: Boolean(data.maintenanceMode),
        dailyBonusMilev: typeof data.dailyBonusMilev === 'number'
            ? data.dailyBonusMilev
            : DEFAULT_SYSTEM_CONFIG.dailyBonusMilev,
        dailyBonusXp: typeof data.dailyBonusXp === 'number' ? data.dailyBonusXp : DEFAULT_SYSTEM_CONFIG.dailyBonusXp,
        referralRewardMilev: typeof data.referralRewardMilev === 'number'
            ? data.referralRewardMilev
            : DEFAULT_SYSTEM_CONFIG.referralRewardMilev,
        updatedByUserId: typeof data.updatedByUserId === 'string' ? data.updatedByUserId : null,
        updatedAt: toIsoString(data.updatedAt),
    };
}
export class FirestoreRepository {
    kind = 'firestore';
    db;
    constructor(db) {
        this.db = db;
    }
    async healthCheck() {
        await this.db.collection('system_config').doc('global').get();
        return true;
    }
    async seedSystemCommunityPosts() {
        const seedRef = this.db.collection('system_config').doc('community_seed');
        const postsCol = this.db.collection('community_posts');
        await this.db.runTransaction(async (tx) => {
            const seedSnap = await tx.get(seedRef);
            if (seedSnap.exists && seedSnap.data()?.seeded === true) {
                return;
            }
            const now = new Date().toISOString();
            const post1Id = '00000000-0000-4000-8000-000000000001';
            const post2Id = '00000000-0000-4000-8000-000000000002';
            const post1Ref = postsCol.doc(post1Id);
            const post2Ref = postsCol.doc(post2Id);
            const existing1 = await tx.get(post1Ref);
            const existing2 = await tx.get(post2Ref);
            if (!existing1.exists) {
                tx.set(post1Ref, {
                    id: post1Id,
                    authorUserId: null,
                    authorName: 'MILEV Official',
                    authorHandle: '@MILEV_HQ',
                    authorVerified: true,
                    authorRoleKey: 'ecosystemTeam',
                    content: '',
                    contentKey: 'official1',
                    likesCount: 1254,
                    sharesCount: 321,
                    createdAt: now,
                });
                const c1Id = '00000000-0000-4000-8000-000000000101';
                const c2Id = '00000000-0000-4000-8000-000000000102';
                tx.set(post1Ref.collection('comments').doc(c1Id), {
                    id: c1Id,
                    postId: post1Id,
                    authorUserId: null,
                    authorName: 'Sami Tech',
                    authorHandle: '@sami_dev',
                    text: '',
                    textKey: 'comment1',
                    createdAt: now,
                });
                tx.set(post1Ref.collection('comments').doc(c2Id), {
                    id: c2Id,
                    postId: post1Id,
                    authorUserId: null,
                    authorName: 'Clara M.',
                    authorHandle: '@clara_ux',
                    text: '',
                    textKey: 'comment2',
                    createdAt: new Date(Date.now() + 1).toISOString(),
                });
            }
            if (!existing2.exists) {
                tx.set(post2Ref, {
                    id: post2Id,
                    authorUserId: null,
                    authorName: 'Tech MILEV',
                    authorHandle: '@TechMILEV',
                    authorVerified: true,
                    authorRoleKey: 'architecture',
                    content: '',
                    contentKey: 'tech2',
                    likesCount: 482,
                    sharesCount: 64,
                    createdAt: new Date(Date.now() + 2).toISOString(),
                });
            }
            tx.set(seedRef, {
                seeded: true,
                updatedAt: now,
            });
        });
    }
    async upsertTelegramUser(input) {
        const telegramUsersCol = this.db.collection('telegram_users');
        const usersCol = this.db.collection('users');
        const prefsCol = this.db.collection('user_preferences');
        const rewardsCol = this.db.collection('reward_progress');
        const referralCodesCol = this.db.collection('referral_codes');
        const usernamesCol = this.db.collection('usernames');
        const telegramDocRef = telegramUsersCol.doc(String(input.telegramUserId));
        const normalizedNewUsername = input.username ? input.username.trim().toLowerCase() : null;
        return this.db.runTransaction(async (tx) => {
            const now = new Date().toISOString();
            const mapSnap = await tx.get(telegramDocRef);
            if (mapSnap.exists && typeof mapSnap.data()?.userId === 'string') {
                const userId = String(mapSnap.data().userId);
                const userRef = usersCol.doc(userId);
                const prefRef = prefsCol.doc(userId);
                const rewardRef = rewardsCol.doc(userId);
                const [userSnap, prefSnap, rewardSnap] = await Promise.all([
                    tx.get(userRef),
                    tx.get(prefRef),
                    tx.get(rewardRef),
                ]);
                const existingData = userSnap.data();
                if (userSnap.exists && existingData) {
                    const oldUsername = typeof existingData.username === 'string'
                        ? existingData.username.trim().toLowerCase()
                        : null;
                    const referralCode = typeof existingData.referralCode === 'string' && existingData.referralCode.length > 0
                        ? existingData.referralCode
                        : deriveReferralCode(userId);
                    const oldUsernameSnap = oldUsername && oldUsername !== normalizedNewUsername
                        ? await tx.get(usernamesCol.doc(oldUsername))
                        : null;
                    const newUsernameSnap = normalizedNewUsername
                        ? await tx.get(usernamesCol.doc(normalizedNewUsername))
                        : null;
                    const referralCodeSnap = await tx.get(referralCodesCol.doc(referralCode));
                    const updatedDoc = {
                        ...existingData,
                        id: userId,
                        telegramUserId: input.telegramUserId,
                        username: input.username,
                        firstName: input.firstName,
                        lastName: input.lastName,
                        languageCode: input.languageCode,
                        isPremium: input.isPremium,
                        referralCode,
                        milevBalance: typeof existingData.milevBalance === 'number'
                            ? existingData.milevBalance
                            : INITIAL_STARTER_BALANCE,
                        updatedAt: now,
                        lastLoginAt: now,
                    };
                    tx.set(userRef, updatedDoc);
                    if (!referralCodeSnap.exists) {
                        tx.set(referralCodesCol.doc(referralCode), {
                            userId,
                            code: referralCode,
                            createdAt: now,
                        });
                    }
                    if (oldUsernameSnap?.exists && oldUsernameSnap.data()?.userId === userId && oldUsername) {
                        tx.delete(usernamesCol.doc(oldUsername));
                    }
                    if (normalizedNewUsername &&
                        (!newUsernameSnap?.exists || newUsernameSnap.data()?.userId === userId)) {
                        tx.set(usernamesCol.doc(normalizedNewUsername), {
                            userId,
                            username: normalizedNewUsername,
                            updatedAt: now,
                        });
                    }
                    let preferences;
                    if (prefSnap.exists && prefSnap.data()) {
                        preferences = mapPreferencesDoc(userId, prefSnap.data());
                    }
                    else {
                        const initialLang = input.languageCode === 'ar' || input.languageCode === 'fr'
                            ? input.languageCode
                            : 'en';
                        preferences = {
                            userId,
                            theme: 'dark',
                            language: initialLang,
                            notificationsEnabled: true,
                            soundEnabled: false,
                            batterySaver: false,
                            hideBalances: false,
                            updatedAt: now,
                        };
                        tx.set(prefRef, { ...preferences });
                    }
                    if (!rewardSnap.exists) {
                        tx.set(rewardRef, {
                            userId,
                            xp: 320,
                            streakDays: 5,
                            lastDailyClaimAt: null,
                            completedTaskIds: [],
                            achievements: DEFAULT_ACHIEVEMENTS.map((a) => ({ ...a })),
                            updatedAt: now,
                        });
                    }
                    return {
                        user: mapUserDoc(userId, updatedDoc),
                        preferences,
                        isNewUser: false,
                    };
                }
            }
            // New user creation
            const userId = crypto.randomUUID();
            const referralCode = deriveReferralCode(userId);
            const userRef = usersCol.doc(userId);
            const prefRef = prefsCol.doc(userId);
            const rewardRef = rewardsCol.doc(userId);
            const usernameSnap = normalizedNewUsername
                ? await tx.get(usernamesCol.doc(normalizedNewUsername))
                : null;
            const userData = {
                id: userId,
                telegramUserId: input.telegramUserId,
                username: input.username,
                firstName: input.firstName,
                lastName: input.lastName,
                languageCode: input.languageCode,
                isPremium: input.isPremium,
                role: 'pioneer',
                referralCode,
                referredByUserId: null,
                referralCount: 0,
                referralEarnedMilev: 0,
                milevBalance: INITIAL_STARTER_BALANCE,
                createdAt: now,
                updatedAt: now,
                lastLoginAt: now,
            };
            const initialLang = input.languageCode === 'ar' || input.languageCode === 'fr' ? input.languageCode : 'en';
            const preferences = {
                userId,
                theme: 'dark',
                language: initialLang,
                notificationsEnabled: true,
                soundEnabled: false,
                batterySaver: false,
                hideBalances: false,
                updatedAt: now,
            };
            tx.set(telegramDocRef, {
                userId,
                telegramUserId: input.telegramUserId,
                updatedAt: now,
            });
            tx.set(userRef, userData);
            tx.set(referralCodesCol.doc(referralCode), {
                userId,
                code: referralCode,
                createdAt: now,
            });
            if (normalizedNewUsername && !usernameSnap?.exists) {
                tx.set(usernamesCol.doc(normalizedNewUsername), {
                    userId,
                    username: normalizedNewUsername,
                    updatedAt: now,
                });
            }
            tx.set(prefRef, { ...preferences });
            tx.set(rewardRef, {
                userId,
                xp: 320,
                streakDays: 5,
                lastDailyClaimAt: null,
                completedTaskIds: [],
                achievements: DEFAULT_ACHIEVEMENTS.map((a) => ({ ...a })),
                updatedAt: now,
            });
            const evt1Id = crypto.randomUUID();
            const evt2Id = crypto.randomUUID();
            tx.set(userRef.collection('activity_events').doc(evt1Id), {
                id: evt1Id,
                userId,
                eventType: 'receive',
                titleKey: 'receive',
                counterparty: '@user_123',
                counterpartyKey: null,
                taskPlatform: null,
                amount: 50,
                symbol: 'MILEV',
                status: 'demo_completed',
                createdAt: now,
            });
            tx.set(userRef.collection('activity_events').doc(evt2Id), {
                id: evt2Id,
                userId,
                eventType: 'reward',
                titleKey: 'reward',
                counterparty: '',
                counterpartyKey: 'rewardsCenter',
                taskPlatform: null,
                amount: 100,
                symbol: 'MILEV',
                status: 'demo_completed',
                createdAt: new Date(Date.now() + 1).toISOString(),
            });
            const welcomeNotifId = crypto.randomUUID();
            tx.set(userRef.collection('notifications').doc(welcomeNotifId), {
                id: welcomeNotifId,
                userId,
                titleKey: 'welcome',
                bodyKey: 'welcomeBody',
                category: 'system',
                read: false,
                createdAt: now,
            });
            return {
                user: mapUserDoc(userId, userData),
                preferences,
                isNewUser: true,
            };
        });
    }
    async upsertFirebaseUser(input) {
        const firebaseUsersCol = this.db.collection('firebase_users');
        const usersCol = this.db.collection('users');
        const prefsCol = this.db.collection('user_preferences');
        const rewardsCol = this.db.collection('reward_progress');
        const referralCodesCol = this.db.collection('referral_codes');
        const firebaseDocRef = firebaseUsersCol.doc(input.firebaseUid);
        const nameParts = splitDisplayName(input.displayName, input.email);
        return this.db.runTransaction(async (tx) => {
            const now = new Date().toISOString();
            const mapSnap = await tx.get(firebaseDocRef);
            if (mapSnap.exists && typeof mapSnap.data()?.userId === 'string') {
                const userId = String(mapSnap.data().userId);
                const userRef = usersCol.doc(userId);
                const prefRef = prefsCol.doc(userId);
                const rewardRef = rewardsCol.doc(userId);
                const [userSnap, prefSnap, rewardSnap] = await Promise.all([
                    tx.get(userRef),
                    tx.get(prefRef),
                    tx.get(rewardRef),
                ]);
                const existingData = userSnap.data();
                if (userSnap.exists && existingData) {
                    const referralCode = typeof existingData.referralCode === 'string' && existingData.referralCode.length > 0
                        ? existingData.referralCode
                        : deriveReferralCode(userId);
                    const referralCodeSnap = await tx.get(referralCodesCol.doc(referralCode));
                    const updatedDoc = {
                        ...existingData,
                        id: userId,
                        firebaseUid: input.firebaseUid,
                        email: input.email ?? existingData.email ?? null,
                        emailVerified: input.emailVerified,
                        authProvider: input.signInProvider ?? existingData.authProvider ?? 'firebase',
                        photoUrl: input.photoUrl ?? existingData.photoUrl ?? null,
                        firstName: existingData.firstName && String(existingData.firstName) !== 'Pioneer'
                            ? existingData.firstName
                            : nameParts.firstName,
                        lastName: existingData.lastName ?? nameParts.lastName,
                        referralCode,
                        milevBalance: typeof existingData.milevBalance === 'number'
                            ? existingData.milevBalance
                            : INITIAL_STARTER_BALANCE,
                        updatedAt: now,
                        lastLoginAt: now,
                    };
                    tx.set(userRef, updatedDoc);
                    if (!referralCodeSnap.exists) {
                        tx.set(referralCodesCol.doc(referralCode), {
                            userId,
                            code: referralCode,
                            createdAt: now,
                        });
                    }
                    let preferences;
                    if (prefSnap.exists && prefSnap.data()) {
                        preferences = mapPreferencesDoc(userId, prefSnap.data());
                    }
                    else {
                        const initialLang = input.languageCode === 'ar' || input.languageCode === 'fr'
                            ? input.languageCode
                            : 'en';
                        preferences = {
                            userId,
                            theme: 'dark',
                            language: initialLang,
                            notificationsEnabled: true,
                            soundEnabled: false,
                            batterySaver: false,
                            hideBalances: false,
                            updatedAt: now,
                        };
                        tx.set(prefRef, { ...preferences });
                    }
                    if (!rewardSnap.exists) {
                        tx.set(rewardRef, {
                            userId,
                            xp: 320,
                            streakDays: 5,
                            lastDailyClaimAt: null,
                            completedTaskIds: [],
                            achievements: DEFAULT_ACHIEVEMENTS.map((a) => ({ ...a })),
                            updatedAt: now,
                        });
                    }
                    return {
                        user: mapUserDoc(userId, updatedDoc),
                        preferences,
                        isNewUser: false,
                    };
                }
            }
            // Brand-new web user — NEVER auto-links to legacy Telegram accounts by email or username
            const userId = input.firebaseUid;
            const referralCode = deriveReferralCode(userId);
            const userRef = usersCol.doc(userId);
            const prefRef = prefsCol.doc(userId);
            const rewardRef = rewardsCol.doc(userId);
            const userData = {
                id: userId,
                firebaseUid: input.firebaseUid,
                telegramUserId: null,
                username: null,
                email: input.email,
                emailVerified: input.emailVerified,
                authProvider: input.signInProvider ?? 'password',
                photoUrl: input.photoUrl,
                firstName: nameParts.firstName,
                lastName: nameParts.lastName,
                languageCode: input.languageCode ?? null,
                isPremium: false,
                role: 'pioneer',
                referralCode,
                referredByUserId: null,
                referralCount: 0,
                referralEarnedMilev: 0,
                milevBalance: INITIAL_STARTER_BALANCE,
                createdAt: now,
                updatedAt: now,
                lastLoginAt: now,
            };
            const initialLang = input.languageCode === 'ar' || input.languageCode === 'fr' ? input.languageCode : 'en';
            const preferences = {
                userId,
                theme: 'dark',
                language: initialLang,
                notificationsEnabled: true,
                soundEnabled: false,
                batterySaver: false,
                hideBalances: false,
                updatedAt: now,
            };
            tx.set(firebaseDocRef, {
                userId,
                firebaseUid: input.firebaseUid,
                createdAt: now,
                updatedAt: now,
            });
            tx.set(userRef, userData);
            tx.set(referralCodesCol.doc(referralCode), {
                userId,
                code: referralCode,
                createdAt: now,
            });
            tx.set(prefRef, { ...preferences });
            tx.set(rewardRef, {
                userId,
                xp: 320,
                streakDays: 5,
                lastDailyClaimAt: null,
                completedTaskIds: [],
                achievements: DEFAULT_ACHIEVEMENTS.map((a) => ({ ...a })),
                updatedAt: now,
            });
            const evt1Id = crypto.randomUUID();
            const evt2Id = crypto.randomUUID();
            tx.set(userRef.collection('activity_events').doc(evt1Id), {
                id: evt1Id,
                userId,
                eventType: 'receive',
                titleKey: 'receive',
                counterparty: '@user_123',
                counterpartyKey: null,
                taskPlatform: null,
                amount: 50,
                symbol: 'MILEV',
                status: 'demo_completed',
                createdAt: now,
            });
            tx.set(userRef.collection('activity_events').doc(evt2Id), {
                id: evt2Id,
                userId,
                eventType: 'reward',
                titleKey: 'reward',
                counterparty: '',
                counterpartyKey: 'rewardsCenter',
                taskPlatform: null,
                amount: 100,
                symbol: 'MILEV',
                status: 'demo_completed',
                createdAt: new Date(Date.now() + 1).toISOString(),
            });
            const welcomeNotifId = crypto.randomUUID();
            tx.set(userRef.collection('notifications').doc(welcomeNotifId), {
                id: welcomeNotifId,
                userId,
                titleKey: 'welcome',
                bodyKey: 'welcomeBody',
                category: 'system',
                read: false,
                createdAt: now,
            });
            return {
                user: mapUserDoc(userId, userData),
                preferences,
                isNewUser: true,
            };
        });
    }
    async issueLegacyRecoveryCode(actorUserId, targetUserIdOrTelegramId, ttlMinutes = 30) {
        let targetUserId = null;
        if (typeof targetUserIdOrTelegramId === 'number' || /^\d+$/.test(String(targetUserIdOrTelegramId))) {
            const tgSnap = await this.db
                .collection('telegram_users')
                .doc(String(targetUserIdOrTelegramId))
                .get();
            if (tgSnap.exists && typeof tgSnap.data()?.userId === 'string') {
                targetUserId = String(tgSnap.data().userId);
            }
        }
        else {
            targetUserId = String(targetUserIdOrTelegramId).trim();
        }
        if (!targetUserId) {
            throw new NotFoundError('LEGACY_USER_NOT_FOUND', 'Target legacy account was not found.');
        }
        const userSnap = await this.db.collection('users').doc(targetUserId).get();
        if (!userSnap.exists || !userSnap.data()) {
            throw new NotFoundError('LEGACY_USER_NOT_FOUND', 'Target legacy account was not found.');
        }
        const tgId = userSnap.data().telegramUserId;
        if (typeof tgId !== 'number' || !Number.isFinite(tgId)) {
            throw new BadRequestError('NOT_A_LEGACY_ACCOUNT', 'Target account does not have a legacy Telegram ID.');
        }
        const rawBytes = crypto.randomBytes(6).toString('hex').toUpperCase();
        const code = `MLV-${rawBytes.slice(0, 4)}-${rawBytes.slice(4, 8)}-${rawBytes.slice(8, 12)}`;
        const codeHash = crypto.createHash('sha256').update(code).digest('hex');
        const now = new Date();
        const expiresAt = new Date(now.getTime() + Math.max(5, ttlMinutes) * 60_000).toISOString();
        await this.db.runTransaction(async (tx) => {
            tx.set(this.db.collection('legacy_recovery_codes').doc(codeHash), {
                codeHash,
                targetUserId: targetUserId,
                telegramUserId: tgId,
                createdByUserId: actorUserId,
                createdAt: now.toISOString(),
                expiresAt,
                usedAt: null,
                usedByFirebaseUid: null,
            });
            const logId = crypto.randomUUID();
            tx.set(this.db.collection('admin_audit_logs').doc(logId), {
                id: logId,
                actorUserId,
                action: 'ISSUE_LEGACY_RECOVERY_CODE',
                targetType: 'user',
                targetId: targetUserId,
                metadata: { telegramUserId: tgId, expiresAt },
                createdAt: now.toISOString(),
            });
        });
        return {
            code,
            codeHash,
            targetUserId,
            telegramUserId: tgId,
            expiresAt,
        };
    }
    async linkLegacyTelegramAccount(firebaseUid, proof) {
        const cleanCode = proof.recoveryCode?.trim().toUpperCase();
        const codeHash = cleanCode
            ? crypto.createHash('sha256').update(cleanCode).digest('hex')
            : null;
        if (!codeHash && (typeof proof.verifiedTelegramUserId !== 'number' || !Number.isFinite(proof.verifiedTelegramUserId))) {
            throw new BadRequestError('LEGACY_PROOF_REQUIRED', 'A valid recovery code or verified Telegram proof is required to link a legacy account.');
        }
        const firebaseMapRef = this.db.collection('firebase_users').doc(firebaseUid);
        return this.db.runTransaction(async (tx) => {
            const now = new Date().toISOString();
            const mapSnap = await tx.get(firebaseMapRef);
            if (!mapSnap.exists || typeof mapSnap.data()?.userId !== 'string') {
                throw new NotFoundError('USER_NOT_FOUND', 'Active Firebase account profile not found.');
            }
            const currentUserId = String(mapSnap.data().userId);
            const currentUserRef = this.db.collection('users').doc(currentUserId);
            const currentRewardRef = this.db.collection('reward_progress').doc(currentUserId);
            const currentPrefRef = this.db.collection('user_preferences').doc(currentUserId);
            const codeRef = codeHash ? this.db.collection('legacy_recovery_codes').doc(codeHash) : null;
            const tgRef = typeof proof.verifiedTelegramUserId === 'number'
                ? this.db.collection('telegram_users').doc(String(proof.verifiedTelegramUserId))
                : null;
            const [currentUserSnap, currentRewardSnap, codeSnap, tgSnap] = await Promise.all([
                tx.get(currentUserRef),
                tx.get(currentRewardRef),
                codeRef ? tx.get(codeRef) : Promise.resolve(null),
                tgRef ? tx.get(tgRef) : Promise.resolve(null),
            ]);
            let legacyUserId = null;
            if (codeSnap) {
                if (!codeSnap.exists || !codeSnap.data()) {
                    throw new NotFoundError('INVALID_RECOVERY_CODE', 'Recovery code is invalid or expired.');
                }
                const cData = codeSnap.data();
                if (cData.usedAt) {
                    throw new ConflictError('RECOVERY_CODE_USED', 'This recovery code has already been used.');
                }
                if (typeof cData.expiresAt === 'string' && new Date(cData.expiresAt).getTime() <= Date.now()) {
                    throw new BadRequestError('RECOVERY_CODE_EXPIRED', 'This recovery code has expired.');
                }
                legacyUserId = String(cData.targetUserId);
            }
            else if (tgSnap) {
                if (!tgSnap.exists || typeof tgSnap.data()?.userId !== 'string') {
                    throw new NotFoundError('LEGACY_USER_NOT_FOUND', 'No legacy Telegram account matches that verification.');
                }
                legacyUserId = String(tgSnap.data().userId);
            }
            if (!legacyUserId) {
                throw new NotFoundError('LEGACY_USER_NOT_FOUND', 'Target legacy account not found.');
            }
            const legacyUserRef = this.db.collection('users').doc(legacyUserId);
            const legacyPrefRef = this.db.collection('user_preferences').doc(legacyUserId);
            const legacyUserSnap = await tx.get(legacyUserRef);
            const legacyPrefSnap = await tx.get(legacyPrefRef);
            if (!legacyUserSnap.exists || !legacyUserSnap.data()) {
                throw new NotFoundError('LEGACY_USER_NOT_FOUND', 'Target legacy account no longer exists.');
            }
            const legacyData = legacyUserSnap.data();
            const existingClaimant = typeof legacyData.firebaseUid === 'string' ? legacyData.firebaseUid : null;
            if (existingClaimant && existingClaimant !== firebaseUid) {
                throw new ConflictError('LEGACY_ACCOUNT_ALREADY_LINKED', 'This legacy account is already linked to another login.');
            }
            const legacyBalance = typeof legacyData.milevBalance === 'number'
                ? legacyData.milevBalance
                : INITIAL_STARTER_BALANCE;
            if (currentUserId === legacyUserId) {
                if (codeRef) {
                    tx.update(codeRef, { usedAt: now, usedByFirebaseUid: firebaseUid });
                }
                const prefs = legacyPrefSnap.exists && legacyPrefSnap.data()
                    ? mapPreferencesDoc(legacyUserId, legacyPrefSnap.data())
                    : await this.getPreferences(legacyUserId);
                return {
                    linked: true,
                    alreadyLinked: true,
                    user: mapUserDoc(legacyUserId, legacyData),
                    preferences: prefs,
                    milevBalance: legacyBalance,
                };
            }
            const currentData = currentUserSnap.data();
            if (currentData) {
                if (typeof currentData.telegramUserId === 'number' && Number.isFinite(currentData.telegramUserId)) {
                    throw new ConflictError('ACCOUNT_ALREADY_LINKED', 'Your current account is already linked to a legacy Telegram profile.');
                }
                const currentBalance = typeof currentData.milevBalance === 'number'
                    ? currentData.milevBalance
                    : INITIAL_STARTER_BALANCE;
                const rewardData = currentRewardSnap.exists ? currentRewardSnap.data() : null;
                const hasTasksOrClaim = Boolean(rewardData?.lastDailyClaimAt) ||
                    (Array.isArray(rewardData?.completedTaskIds) && rewardData.completedTaskIds.length > 0);
                if (currentBalance !== INITIAL_STARTER_BALANCE || currentData.referredByUserId || hasTasksOrClaim) {
                    throw new ConflictError('ACCOUNT_HAS_EXISTING_ACTIVITY', 'Cannot overwrite an account with existing rewards, referrals, or transfers. Sign in with a fresh account to recover your legacy balance.');
                }
            }
            const updatedLegacyDoc = {
                ...legacyData,
                firebaseUid,
                email: currentData?.email ?? legacyData.email ?? null,
                emailVerified: Boolean(currentData?.emailVerified ?? true),
                authProvider: currentData?.authProvider ?? legacyData.authProvider ?? 'firebase',
                photoUrl: currentData?.photoUrl ?? legacyData.photoUrl ?? null,
                legacyLinkedAt: now,
                updatedAt: now,
                lastLoginAt: now,
            };
            // Atomically re-point firebaseUid -> legacyUserId, preserving 100% of legacy subcollections & balance
            tx.set(firebaseMapRef, {
                userId: legacyUserId,
                firebaseUid,
                linkedLegacyUserId: legacyUserId,
                updatedAt: now,
            });
            tx.set(legacyUserRef, updatedLegacyDoc);
            if (codeRef) {
                tx.update(codeRef, {
                    usedAt: now,
                    usedByFirebaseUid: firebaseUid,
                });
            }
            // Clean up unused temporary empty starter shell for new Firebase signup
            if (currentData && typeof currentData.referralCode === 'string') {
                tx.delete(this.db.collection('referral_codes').doc(currentData.referralCode));
            }
            if (currentUserSnap.exists)
                tx.delete(currentUserRef);
            if (currentRewardSnap.exists)
                tx.delete(currentRewardRef);
            tx.delete(currentPrefRef);
            const logId = crypto.randomUUID();
            tx.set(this.db.collection('admin_audit_logs').doc(logId), {
                id: logId,
                actorUserId: legacyUserId,
                action: 'LINK_LEGACY_TELEGRAM_ACCOUNT',
                targetType: 'user',
                targetId: legacyUserId,
                metadata: {
                    firebaseUid,
                    previousShellUserId: currentUserId,
                    method: codeRef ? 'recovery_code' : 'telegram_init_data',
                    preservedBalance: legacyBalance,
                },
                createdAt: now,
            });
            const prefs = legacyPrefSnap.exists && legacyPrefSnap.data()
                ? mapPreferencesDoc(legacyUserId, legacyPrefSnap.data())
                : {
                    userId: legacyUserId,
                    theme: 'dark',
                    language: 'en',
                    notificationsEnabled: true,
                    soundEnabled: false,
                    batterySaver: false,
                    hideBalances: false,
                    updatedAt: now,
                };
            if (!legacyPrefSnap.exists) {
                tx.set(legacyPrefRef, { ...prefs });
            }
            return {
                linked: true,
                alreadyLinked: false,
                user: mapUserDoc(legacyUserId, updatedLegacyDoc),
                preferences: prefs,
                milevBalance: legacyBalance,
            };
        });
    }
    async getUserById(userId) {
        const snap = await this.db.collection('users').doc(userId).get();
        if (!snap.exists || !snap.data()) {
            return null;
        }
        return mapUserDoc(snap.id, snap.data());
    }
    async createSession(input) {
        const now = new Date().toISOString();
        const sessionId = crypto.randomUUID();
        const session = {
            id: sessionId,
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
        const sessionsCol = this.db.collection('user_sessions');
        const sessionIdsCol = this.db.collection('session_ids');
        await this.db.runTransaction(async (tx) => {
            tx.set(sessionsCol.doc(input.tokenHash), { ...session });
            tx.set(sessionIdsCol.doc(sessionId), {
                id: sessionId,
                tokenHash: input.tokenHash,
                userId: input.userId,
                createdAt: now,
            });
        });
        return session;
    }
    async findActiveSessionByTokenHash(tokenHash) {
        const sessionSnap = await this.db.collection('user_sessions').doc(tokenHash).get();
        if (!sessionSnap.exists || !sessionSnap.data()) {
            return null;
        }
        const session = mapSessionDoc(sessionSnap.data());
        if (session.revokedAt) {
            return null;
        }
        if (new Date(session.expiresAt).getTime() <= Date.now()) {
            return null;
        }
        const user = await this.getUserById(session.userId);
        if (!user) {
            return null;
        }
        return { session, user };
    }
    async touchSession(sessionId) {
        const indexSnap = await this.db.collection('session_ids').doc(sessionId).get();
        const tokenHash = indexSnap.data()?.tokenHash;
        if (typeof tokenHash !== 'string') {
            return;
        }
        const sessionRef = this.db.collection('user_sessions').doc(tokenHash);
        const sessionSnap = await sessionRef.get();
        if (!sessionSnap.exists) {
            return;
        }
        await sessionRef.update({
            lastSeenAt: new Date().toISOString(),
        });
    }
    async revokeSession(sessionId) {
        const indexRef = this.db.collection('session_ids').doc(sessionId);
        const sessionsCol = this.db.collection('user_sessions');
        await this.db.runTransaction(async (tx) => {
            const indexSnap = await tx.get(indexRef);
            const tokenHash = indexSnap.data()?.tokenHash;
            if (typeof tokenHash !== 'string') {
                return;
            }
            const sessionRef = sessionsCol.doc(tokenHash);
            const sessionSnap = await tx.get(sessionRef);
            if (!sessionSnap.exists || sessionSnap.data()?.revokedAt) {
                return;
            }
            tx.update(sessionRef, {
                revokedAt: new Date().toISOString(),
            });
        });
    }
    async getPreferences(userId) {
        const prefRef = this.db.collection('user_preferences').doc(userId);
        const snap = await prefRef.get();
        if (snap.exists && snap.data()) {
            return mapPreferencesDoc(userId, snap.data());
        }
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
        await prefRef.set({ ...created });
        return created;
    }
    async updatePreferences(userId, patch) {
        const prefRef = this.db.collection('user_preferences').doc(userId);
        return this.db.runTransaction(async (tx) => {
            const snap = await tx.get(prefRef);
            const current = snap.exists && snap.data()
                ? mapPreferencesDoc(userId, snap.data())
                : {
                    userId,
                    theme: 'dark',
                    language: 'en',
                    notificationsEnabled: true,
                    soundEnabled: false,
                    batterySaver: false,
                    hideBalances: false,
                    updatedAt: new Date().toISOString(),
                };
            const updated = {
                ...current,
                ...(patch.theme !== undefined ? { theme: patch.theme } : {}),
                ...(patch.language !== undefined ? { language: patch.language } : {}),
                ...(patch.notificationsEnabled !== undefined
                    ? { notificationsEnabled: patch.notificationsEnabled }
                    : {}),
                ...(patch.soundEnabled !== undefined ? { soundEnabled: patch.soundEnabled } : {}),
                ...(patch.batterySaver !== undefined ? { batterySaver: patch.batterySaver } : {}),
                ...(patch.hideBalances !== undefined ? { hideBalances: patch.hideBalances } : {}),
                updatedAt: new Date().toISOString(),
            };
            tx.set(prefRef, { ...updated });
            return updated;
        });
    }
    async listActivityForUser(userId, limit = 50) {
        const safeLimit = Math.min(Math.max(1, limit), 100);
        const snap = await this.db
            .collection('users')
            .doc(userId)
            .collection('activity_events')
            .orderBy('createdAt', 'desc')
            .limit(safeLimit)
            .get();
        return snap.docs.map((doc) => mapActivityDoc(doc.id, userId, doc.data() ?? {}));
    }
    async getRewardProgress(userId) {
        const rewardRef = this.db.collection('reward_progress').doc(userId);
        const snap = await rewardRef.get();
        if (snap.exists && snap.data()) {
            return mapRewardProgressDoc(userId, snap.data());
        }
        const now = new Date().toISOString();
        const created = {
            userId,
            xp: 320,
            streakDays: 5,
            lastDailyClaimAt: null,
            dailyClaimed: false,
            completedTaskIds: [],
            achievements: DEFAULT_ACHIEVEMENTS.map((a) => ({ ...a })),
            updatedAt: now,
        };
        await rewardRef.set({
            userId,
            xp: created.xp,
            streakDays: created.streakDays,
            lastDailyClaimAt: null,
            completedTaskIds: [],
            achievements: created.achievements,
            updatedAt: now,
        });
        return created;
    }
    async claimDailyBonus(userId) {
        const userRef = this.db.collection('users').doc(userId);
        const rewardRef = this.db.collection('reward_progress').doc(userId);
        const configRef = this.db.collection('system_config').doc('global');
        return this.db.runTransaction(async (tx) => {
            const [userSnap, rewardSnap, configSnap] = await Promise.all([
                tx.get(userRef),
                tx.get(rewardRef),
                tx.get(configRef),
            ]);
            const sysConfig = mapSystemConfigDoc(configSnap.data());
            const now = new Date().toISOString();
            const current = rewardSnap.exists && rewardSnap.data()
                ? mapRewardProgressDoc(userId, rewardSnap.data())
                : {
                    userId,
                    xp: 320,
                    streakDays: 5,
                    lastDailyClaimAt: null,
                    dailyClaimed: false,
                    completedTaskIds: [],
                    achievements: DEFAULT_ACHIEVEMENTS.map((a) => ({ ...a })),
                    updatedAt: now,
                };
            if (current.dailyClaimed) {
                return { alreadyClaimed: true, progress: current };
            }
            const updated = {
                ...current,
                xp: current.xp + sysConfig.dailyBonusXp,
                streakDays: current.streakDays + 1,
                lastDailyClaimAt: now,
                dailyClaimed: true,
                updatedAt: now,
            };
            tx.set(rewardRef, {
                userId,
                xp: updated.xp,
                streakDays: updated.streakDays,
                lastDailyClaimAt: updated.lastDailyClaimAt,
                completedTaskIds: updated.completedTaskIds,
                achievements: updated.achievements,
                updatedAt: now,
            });
            if (userSnap.exists) {
                const currentBalance = typeof userSnap.data()?.milevBalance === 'number'
                    ? userSnap.data().milevBalance
                    : INITIAL_STARTER_BALANCE;
                tx.update(userRef, {
                    milevBalance: roundAmount(currentBalance + sysConfig.dailyBonusMilev),
                    updatedAt: now,
                });
            }
            const eventId = crypto.randomUUID();
            const event = {
                id: eventId,
                userId,
                eventType: 'reward',
                titleKey: 'reward',
                counterparty: '',
                counterpartyKey: 'dailyCheckIn',
                taskPlatform: null,
                amount: sysConfig.dailyBonusMilev,
                symbol: 'MILEV',
                status: 'demo_completed',
                createdAt: now,
            };
            tx.set(userRef.collection('activity_events').doc(eventId), { ...event });
            const notifId = crypto.randomUUID();
            tx.set(userRef.collection('notifications').doc(notifId), {
                id: notifId,
                userId,
                titleKey: 'dailyBonusClaimed',
                bodyKey: 'dailyBonusClaimedBody',
                category: 'reward',
                read: false,
                createdAt: now,
            });
            return { alreadyClaimed: false, progress: updated, activityEvent: event };
        });
    }
    async completeRewardTask(userId, taskId, rewardAmount, platform) {
        const userRef = this.db.collection('users').doc(userId);
        const rewardRef = this.db.collection('reward_progress').doc(userId);
        return this.db.runTransaction(async (tx) => {
            const [userSnap, rewardSnap] = await Promise.all([tx.get(userRef), tx.get(rewardRef)]);
            const now = new Date().toISOString();
            const current = rewardSnap.exists && rewardSnap.data()
                ? mapRewardProgressDoc(userId, rewardSnap.data())
                : {
                    userId,
                    xp: 320,
                    streakDays: 5,
                    lastDailyClaimAt: null,
                    dailyClaimed: false,
                    completedTaskIds: [],
                    achievements: DEFAULT_ACHIEVEMENTS.map((a) => ({ ...a })),
                    updatedAt: now,
                };
            if (current.completedTaskIds.includes(taskId)) {
                return { alreadyCompleted: true, progress: current };
            }
            const updated = {
                ...current,
                xp: current.xp + 20,
                completedTaskIds: [...current.completedTaskIds, taskId],
                updatedAt: now,
            };
            tx.set(rewardRef, {
                userId,
                xp: updated.xp,
                streakDays: updated.streakDays,
                lastDailyClaimAt: updated.lastDailyClaimAt,
                completedTaskIds: updated.completedTaskIds,
                achievements: updated.achievements,
                updatedAt: now,
            });
            if (userSnap.exists) {
                const currentBalance = typeof userSnap.data()?.milevBalance === 'number'
                    ? userSnap.data().milevBalance
                    : INITIAL_STARTER_BALANCE;
                tx.update(userRef, {
                    milevBalance: roundAmount(currentBalance + rewardAmount),
                    updatedAt: now,
                });
            }
            const eventId = crypto.randomUUID();
            const event = {
                id: eventId,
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
            tx.set(userRef.collection('activity_events').doc(eventId), { ...event });
            return { alreadyCompleted: false, progress: updated, activityEvent: event };
        });
    }
    async listCommunityPosts(viewerUserId, limit = 30) {
        const safeLimit = Math.min(Math.max(1, limit), 50);
        const postsCol = this.db.collection('community_posts');
        const postsSnap = await postsCol.orderBy('createdAt', 'desc').limit(safeLimit).get();
        const results = await Promise.all(postsSnap.docs.map(async (postDoc) => {
            const postRef = postsCol.doc(postDoc.id);
            const [likeSnap, commentsSnap] = await Promise.all([
                postRef.collection('likes').doc(viewerUserId).get(),
                postRef.collection('comments').orderBy('createdAt', 'asc').limit(50).get(),
            ]);
            const d = postDoc.data() ?? {};
            const comments = commentsSnap.docs.map((c) => {
                const cd = c.data() ?? {};
                return {
                    id: c.id,
                    postId: postDoc.id,
                    authorUserId: typeof cd.authorUserId === 'string' ? cd.authorUserId : null,
                    authorName: String(cd.authorName ?? 'Pioneer'),
                    authorHandle: String(cd.authorHandle ?? '@milev'),
                    text: String(cd.text ?? ''),
                    textKey: typeof cd.textKey === 'string' ? cd.textKey : null,
                    createdAt: toIsoString(cd.createdAt),
                };
            });
            return {
                id: postDoc.id,
                authorUserId: typeof d.authorUserId === 'string' ? d.authorUserId : null,
                authorName: String(d.authorName ?? 'MILEV Pioneer'),
                authorHandle: String(d.authorHandle ?? '@milev'),
                authorVerified: Boolean(d.authorVerified),
                authorRoleKey: d.authorRoleKey ?? 'pioneerMember',
                content: String(d.content ?? ''),
                contentKey: typeof d.contentKey === 'string' ? d.contentKey : null,
                likesCount: Number(d.likesCount ?? 0),
                likedByMe: likeSnap.exists,
                sharesCount: Number(d.sharesCount ?? 0),
                createdAt: toIsoString(d.createdAt),
                comments,
            };
        }));
        return results;
    }
    async createCommunityPost(userId, content) {
        const user = await this.getUserById(userId);
        if (!user) {
            throw new NotFoundError('USER_NOT_FOUND', 'User not found.');
        }
        const id = crypto.randomUUID();
        const now = new Date().toISOString();
        const authorName = [user.firstName, user.lastName].filter(Boolean).join(' ');
        const authorHandle = formatPublicHandle(user);
        const docData = {
            id,
            authorUserId: user.id,
            authorName,
            authorHandle,
            authorVerified: false,
            authorRoleKey: 'pioneerMember',
            content,
            contentKey: null,
            likesCount: 0,
            sharesCount: 0,
            createdAt: now,
        };
        await this.db.collection('community_posts').doc(id).set(docData);
        return {
            ...docData,
            likedByMe: false,
            comments: [],
        };
    }
    async toggleCommunityPostLike(userId, postId) {
        const postRef = this.db.collection('community_posts').doc(postId);
        const likeRef = postRef.collection('likes').doc(userId);
        return this.db.runTransaction(async (tx) => {
            const [postSnap, likeSnap] = await Promise.all([tx.get(postRef), tx.get(likeRef)]);
            if (!postSnap.exists || !postSnap.data()) {
                throw new NotFoundError('POST_NOT_FOUND', 'Community post not found.');
            }
            const currentCount = Number(postSnap.data().likesCount ?? 0);
            if (likeSnap.exists) {
                const nextCount = Math.max(0, currentCount - 1);
                tx.delete(likeRef);
                tx.update(postRef, { likesCount: nextCount });
                return { likedByMe: false, likesCount: nextCount };
            }
            const nextCount = currentCount + 1;
            tx.set(likeRef, {
                userId,
                postId,
                createdAt: new Date().toISOString(),
            });
            tx.update(postRef, { likesCount: nextCount });
            return { likedByMe: true, likesCount: nextCount };
        });
    }
    async addCommunityPostComment(userId, postId, text) {
        const user = await this.getUserById(userId);
        if (!user) {
            throw new NotFoundError('USER_NOT_FOUND', 'User not found.');
        }
        const postRef = this.db.collection('community_posts').doc(postId);
        const postSnap = await postRef.get();
        if (!postSnap.exists) {
            throw new NotFoundError('POST_NOT_FOUND', 'Community post not found.');
        }
        const commentId = crypto.randomUUID();
        const now = new Date().toISOString();
        const authorName = [user.firstName, user.lastName].filter(Boolean).join(' ');
        const authorHandle = formatPublicHandle(user);
        const comment = {
            id: commentId,
            postId,
            authorUserId: user.id,
            authorName,
            authorHandle,
            text,
            textKey: null,
            createdAt: now,
        };
        await postRef.collection('comments').doc(commentId).set({ ...comment });
        return comment;
    }
    async getBalance(userId) {
        const snap = await this.db.collection('users').doc(userId).get();
        if (!snap.exists || !snap.data()) {
            throw new NotFoundError('USER_NOT_FOUND', 'User not found.');
        }
        const data = snap.data();
        return {
            userId,
            milevBalance: typeof data.milevBalance === 'number' ? data.milevBalance : INITIAL_STARTER_BALANCE,
            updatedAt: toIsoString(data.updatedAt),
        };
    }
    async transferMilev(fromUserId, recipientIdentifier, amount, idempotencyKey) {
        if (!Number.isFinite(amount) || amount <= 0) {
            throw new BadRequestError('INVALID_AMOUNT', 'Transfer amount must be greater than zero.');
        }
        const cleanAmount = roundAmount(amount);
        const trimmedTarget = recipientIdentifier.trim();
        if (!trimmedTarget) {
            throw new BadRequestError('INVALID_RECIPIENT', 'Recipient identifier is required.');
        }
        const cleanKey = idempotencyKey.trim();
        if (!cleanKey || cleanKey.length < 4 || cleanKey.length > 128) {
            throw new BadRequestError('INVALID_IDEMPOTENCY_KEY', 'Valid idempotencyKey is required.');
        }
        const ledgerId = crypto
            .createHash('sha256')
            .update(`${fromUserId}:${cleanKey}`)
            .digest('hex');
        const ledgerRef = this.db.collection('balance_ledger').doc(ledgerId);
        const senderRef = this.db.collection('users').doc(fromUserId);
        // Resolve recipient reference outside/before writes
        let resolvedRecipientUserId = null;
        const tgMatch = /^tg_(\d+)$/i.exec(trimmedTarget);
        if (tgMatch) {
            const tgSnap = await this.db.collection('telegram_users').doc(tgMatch[1]).get();
            if (tgSnap.exists && typeof tgSnap.data()?.userId === 'string') {
                resolvedRecipientUserId = String(tgSnap.data().userId);
            }
        }
        else if (trimmedTarget.startsWith('@')) {
            const unameSnap = await this.db
                .collection('usernames')
                .doc(trimmedTarget.slice(1).toLowerCase())
                .get();
            if (unameSnap.exists && typeof unameSnap.data()?.userId === 'string') {
                resolvedRecipientUserId = String(unameSnap.data().userId);
            }
        }
        else {
            const directSnap = await this.db.collection('users').doc(trimmedTarget).get();
            if (directSnap.exists) {
                resolvedRecipientUserId = directSnap.id;
            }
            else {
                const unameSnap = await this.db
                    .collection('usernames')
                    .doc(trimmedTarget.toLowerCase())
                    .get();
                if (unameSnap.exists && typeof unameSnap.data()?.userId === 'string') {
                    resolvedRecipientUserId = String(unameSnap.data().userId);
                }
            }
        }
        if (!resolvedRecipientUserId) {
            throw new NotFoundError('RECIPIENT_NOT_FOUND', 'Recipient user could not be found.');
        }
        if (resolvedRecipientUserId === fromUserId) {
            throw new BadRequestError('SELF_TRANSFER_NOT_ALLOWED', 'Cannot transfer MILEV to yourself.');
        }
        const recipientRef = this.db.collection('users').doc(resolvedRecipientUserId);
        return this.db.runTransaction(async (tx) => {
            const [ledgerSnap, senderSnap, recipientSnap] = await Promise.all([
                tx.get(ledgerRef),
                tx.get(senderRef),
                tx.get(recipientRef),
            ]);
            if (!senderSnap.exists || !senderSnap.data()) {
                throw new NotFoundError('USER_NOT_FOUND', 'Sender account not found.');
            }
            if (!recipientSnap.exists || !recipientSnap.data()) {
                throw new NotFoundError('RECIPIENT_NOT_FOUND', 'Recipient account not found.');
            }
            const senderData = senderSnap.data();
            const senderBalance = typeof senderData.milevBalance === 'number'
                ? senderData.milevBalance
                : INITIAL_STARTER_BALANCE;
            if (ledgerSnap.exists && ledgerSnap.data()) {
                const cachedSenderEvent = ledgerSnap.data().senderEvent;
                return {
                    alreadyProcessed: true,
                    balance: {
                        userId: fromUserId,
                        milevBalance: senderBalance,
                        updatedAt: toIsoString(senderData.updatedAt),
                    },
                    senderEvent: cachedSenderEvent,
                };
            }
            if (senderBalance < cleanAmount) {
                throw new BadRequestError('INSUFFICIENT_BALANCE', 'Insufficient MILEV balance.');
            }
            const recipientData = recipientSnap.data();
            const recipientBalance = typeof recipientData.milevBalance === 'number'
                ? recipientData.milevBalance
                : INITIAL_STARTER_BALANCE;
            const now = new Date().toISOString();
            const nextSenderBalance = roundAmount(senderBalance - cleanAmount);
            const nextRecipientBalance = roundAmount(recipientBalance + cleanAmount);
            const senderLabel = formatPublicHandle({
                id: fromUserId,
                username: typeof senderData.username === 'string' ? senderData.username : null,
                telegramUserId: typeof senderData.telegramUserId === 'number' ? senderData.telegramUserId : null,
                email: typeof senderData.email === 'string' ? senderData.email : null,
            });
            const recipientLabel = formatPublicHandle({
                id: resolvedRecipientUserId,
                username: typeof recipientData.username === 'string' ? recipientData.username : null,
                telegramUserId: typeof recipientData.telegramUserId === 'number' ? recipientData.telegramUserId : null,
                email: typeof recipientData.email === 'string' ? recipientData.email : null,
            });
            const senderEventId = crypto.randomUUID();
            const recipientEventId = crypto.randomUUID();
            const senderEvent = {
                id: senderEventId,
                userId: fromUserId,
                eventType: 'send',
                titleKey: 'send',
                counterparty: recipientLabel,
                counterpartyKey: null,
                taskPlatform: null,
                amount: cleanAmount,
                symbol: 'MILEV',
                status: 'completed',
                createdAt: now,
            };
            const recipientEvent = {
                id: recipientEventId,
                userId: resolvedRecipientUserId,
                eventType: 'receive',
                titleKey: 'receive',
                counterparty: senderLabel,
                counterpartyKey: null,
                taskPlatform: null,
                amount: cleanAmount,
                symbol: 'MILEV',
                status: 'completed',
                createdAt: now,
            };
            tx.update(senderRef, { milevBalance: nextSenderBalance, updatedAt: now });
            tx.update(recipientRef, { milevBalance: nextRecipientBalance, updatedAt: now });
            tx.set(senderRef.collection('activity_events').doc(senderEventId), { ...senderEvent });
            tx.set(recipientRef.collection('activity_events').doc(recipientEventId), {
                ...recipientEvent,
            });
            const notifId = crypto.randomUUID();
            tx.set(recipientRef.collection('notifications').doc(notifId), {
                id: notifId,
                userId: resolvedRecipientUserId,
                titleKey: 'transferReceived',
                bodyKey: 'transferReceivedBody',
                category: 'reward',
                read: false,
                createdAt: now,
            });
            tx.set(ledgerRef, {
                id: ledgerId,
                idempotencyKey: cleanKey,
                type: 'transfer',
                fromUserId,
                toUserId: resolvedRecipientUserId,
                amount: cleanAmount,
                senderEvent,
                createdAt: now,
            });
            return {
                alreadyProcessed: false,
                balance: {
                    userId: fromUserId,
                    milevBalance: nextSenderBalance,
                    updatedAt: now,
                },
                senderEvent,
                recipientEvent,
            };
        });
    }
    async getReferralSummary(userId) {
        const userRef = this.db.collection('users').doc(userId);
        const snap = await userRef.get();
        if (!snap.exists || !snap.data()) {
            throw new NotFoundError('USER_NOT_FOUND', 'User not found.');
        }
        const data = snap.data();
        const referralCode = typeof data.referralCode === 'string' && data.referralCode.length > 0
            ? data.referralCode
            : deriveReferralCode(userId);
        return {
            referralCode,
            referredByUserId: typeof data.referredByUserId === 'string' ? data.referredByUserId : null,
            totalReferrals: typeof data.referralCount === 'number' ? data.referralCount : 0,
            totalEarnedMilev: typeof data.referralEarnedMilev === 'number' ? data.referralEarnedMilev : 0,
        };
    }
    async applyReferralCode(userId, referralCode) {
        const normalizedCode = referralCode.trim().toUpperCase();
        if (!normalizedCode) {
            throw new BadRequestError('INVALID_REFERRAL_CODE', 'Referral code is required.');
        }
        const codeRef = this.db.collection('referral_codes').doc(normalizedCode);
        const referralRef = this.db.collection('referrals').doc(userId);
        const userRef = this.db.collection('users').doc(userId);
        const userRewardRef = this.db.collection('reward_progress').doc(userId);
        const configRef = this.db.collection('system_config').doc('global');
        return this.db.runTransaction(async (tx) => {
            const [codeSnap, existingReferralSnap, userSnap, userRewardSnap, configSnap] = await Promise.all([
                tx.get(codeRef),
                tx.get(referralRef),
                tx.get(userRef),
                tx.get(userRewardRef),
                tx.get(configRef),
            ]);
            if (!userSnap.exists || !userSnap.data()) {
                throw new NotFoundError('USER_NOT_FOUND', 'User not found.');
            }
            const userData = userSnap.data();
            const currentBalance = typeof userData.milevBalance === 'number'
                ? userData.milevBalance
                : INITIAL_STARTER_BALANCE;
            const currentProgress = userRewardSnap.exists && userRewardSnap.data()
                ? mapRewardProgressDoc(userId, userRewardSnap.data())
                : {
                    userId,
                    xp: 320,
                    streakDays: 5,
                    lastDailyClaimAt: null,
                    dailyClaimed: false,
                    completedTaskIds: [],
                    achievements: DEFAULT_ACHIEVEMENTS.map((a) => ({ ...a })),
                    updatedAt: new Date().toISOString(),
                };
            if (existingReferralSnap.exists && existingReferralSnap.data()) {
                const refData = existingReferralSnap.data();
                return {
                    alreadyApplied: true,
                    referral: {
                        referredUserId: userId,
                        referrerUserId: String(refData.referrerUserId),
                        referralCode: String(refData.referralCode),
                        rewardMilev: Number(refData.rewardMilev ?? 25),
                        rewardXp: Number(refData.rewardXp ?? REFERRAL_REWARD_XP),
                        createdAt: toIsoString(refData.createdAt),
                    },
                    balance: {
                        userId,
                        milevBalance: currentBalance,
                        updatedAt: toIsoString(userData.updatedAt),
                    },
                    progress: currentProgress,
                };
            }
            if (!codeSnap.exists || typeof codeSnap.data()?.userId !== 'string') {
                throw new NotFoundError('REFERRAL_CODE_NOT_FOUND', 'Referral code was not found.');
            }
            const referrerUserId = String(codeSnap.data().userId);
            if (referrerUserId === userId) {
                throw new BadRequestError('SELF_REFERRAL_NOT_ALLOWED', 'You cannot apply your own referral code.');
            }
            const referrerRef = this.db.collection('users').doc(referrerUserId);
            const referrerRewardRef = this.db.collection('reward_progress').doc(referrerUserId);
            const [referrerSnap, referrerRewardSnap] = await Promise.all([
                tx.get(referrerRef),
                tx.get(referrerRewardRef),
            ]);
            if (!referrerSnap.exists || !referrerSnap.data()) {
                throw new NotFoundError('REFERRER_NOT_FOUND', 'Referring account no longer exists.');
            }
            const sysConfig = mapSystemConfigDoc(configSnap.data());
            const rewardMilev = sysConfig.referralRewardMilev;
            const rewardXp = REFERRAL_REWARD_XP;
            const now = new Date().toISOString();
            const nextUserBalance = roundAmount(currentBalance + rewardMilev);
            const nextUserProgress = {
                ...currentProgress,
                xp: currentProgress.xp + rewardXp,
                updatedAt: now,
            };
            const referrerData = referrerSnap.data();
            const referrerBalance = typeof referrerData.milevBalance === 'number'
                ? referrerData.milevBalance
                : INITIAL_STARTER_BALANCE;
            const nextReferrerBalance = roundAmount(referrerBalance + rewardMilev);
            const nextReferrerCount = (typeof referrerData.referralCount === 'number' ? referrerData.referralCount : 0) + 1;
            const nextReferrerEarned = roundAmount((typeof referrerData.referralEarnedMilev === 'number'
                ? referrerData.referralEarnedMilev
                : 0) + rewardMilev);
            const referrerProgress = referrerRewardSnap.exists && referrerRewardSnap.data()
                ? mapRewardProgressDoc(referrerUserId, referrerRewardSnap.data())
                : {
                    userId: referrerUserId,
                    xp: 320,
                    streakDays: 5,
                    lastDailyClaimAt: null,
                    dailyClaimed: false,
                    completedTaskIds: [],
                    achievements: DEFAULT_ACHIEVEMENTS.map((a) => ({ ...a })),
                    updatedAt: now,
                };
            const referralRecord = {
                referredUserId: userId,
                referrerUserId,
                referralCode: normalizedCode,
                rewardMilev,
                rewardXp,
                createdAt: now,
            };
            tx.set(referralRef, { ...referralRecord });
            tx.update(userRef, {
                referredByUserId: referrerUserId,
                milevBalance: nextUserBalance,
                updatedAt: now,
            });
            tx.set(userRewardRef, {
                userId,
                xp: nextUserProgress.xp,
                streakDays: nextUserProgress.streakDays,
                lastDailyClaimAt: nextUserProgress.lastDailyClaimAt,
                completedTaskIds: nextUserProgress.completedTaskIds,
                achievements: nextUserProgress.achievements,
                updatedAt: now,
            });
            tx.update(referrerRef, {
                milevBalance: nextReferrerBalance,
                referralCount: nextReferrerCount,
                referralEarnedMilev: nextReferrerEarned,
                updatedAt: now,
            });
            tx.set(referrerRewardRef, {
                userId: referrerUserId,
                xp: referrerProgress.xp + rewardXp,
                streakDays: referrerProgress.streakDays,
                lastDailyClaimAt: referrerProgress.lastDailyClaimAt,
                completedTaskIds: referrerProgress.completedTaskIds,
                achievements: referrerProgress.achievements,
                updatedAt: now,
            });
            const userEvtId = crypto.randomUUID();
            tx.set(userRef.collection('activity_events').doc(userEvtId), {
                id: userEvtId,
                userId,
                eventType: 'reward',
                titleKey: 'reward',
                counterparty: normalizedCode,
                counterpartyKey: 'referralBonus',
                taskPlatform: null,
                amount: rewardMilev,
                symbol: 'MILEV',
                status: 'completed',
                createdAt: now,
            });
            const refEvtId = crypto.randomUUID();
            tx.set(referrerRef.collection('activity_events').doc(refEvtId), {
                id: refEvtId,
                userId: referrerUserId,
                eventType: 'reward',
                titleKey: 'reward',
                counterparty: normalizedCode,
                counterpartyKey: 'referralBonus',
                taskPlatform: null,
                amount: rewardMilev,
                symbol: 'MILEV',
                status: 'completed',
                createdAt: now,
            });
            const refNotifId = crypto.randomUUID();
            tx.set(referrerRef.collection('notifications').doc(refNotifId), {
                id: refNotifId,
                userId: referrerUserId,
                titleKey: 'referralJoined',
                bodyKey: 'referralJoinedBody',
                category: 'referral',
                read: false,
                createdAt: now,
            });
            return {
                alreadyApplied: false,
                referral: referralRecord,
                balance: {
                    userId,
                    milevBalance: nextUserBalance,
                    updatedAt: now,
                },
                progress: nextUserProgress,
            };
        });
    }
    async listNotifications(userId, limit = 30) {
        const safeLimit = Math.min(Math.max(1, limit), 100);
        const snap = await this.db
            .collection('users')
            .doc(userId)
            .collection('notifications')
            .orderBy('createdAt', 'desc')
            .limit(safeLimit)
            .get();
        return snap.docs.map((doc) => {
            const d = doc.data() ?? {};
            return {
                id: doc.id,
                userId,
                titleKey: String(d.titleKey ?? 'welcome'),
                bodyKey: String(d.bodyKey ?? 'welcomeBody'),
                category: d.category ?? 'system',
                read: Boolean(d.read),
                createdAt: toIsoString(d.createdAt),
            };
        });
    }
    async markAllNotificationsRead(userId) {
        const col = this.db.collection('users').doc(userId).collection('notifications');
        const unreadSnap = await col.where('read', '==', false).limit(100).get();
        if (unreadSnap.empty) {
            return 0;
        }
        await this.db.runTransaction(async (tx) => {
            for (const doc of unreadSnap.docs) {
                tx.update(col.doc(doc.id), { read: true });
            }
        });
        return unreadSnap.docs.length;
    }
    async getSystemConfig() {
        const snap = await this.db.collection('system_config').doc('global').get();
        return mapSystemConfigDoc(snap.data());
    }
    async updateSystemConfig(actorUserId, patch) {
        const configRef = this.db.collection('system_config').doc('global');
        const auditCol = this.db.collection('admin_audit_logs');
        return this.db.runTransaction(async (tx) => {
            const snap = await tx.get(configRef);
            const current = mapSystemConfigDoc(snap.data());
            const now = new Date().toISOString();
            const updated = {
                ...current,
                ...(patch.maintenanceMode !== undefined ? { maintenanceMode: patch.maintenanceMode } : {}),
                ...(patch.dailyBonusMilev !== undefined ? { dailyBonusMilev: patch.dailyBonusMilev } : {}),
                ...(patch.dailyBonusXp !== undefined ? { dailyBonusXp: patch.dailyBonusXp } : {}),
                ...(patch.referralRewardMilev !== undefined
                    ? { referralRewardMilev: patch.referralRewardMilev }
                    : {}),
                updatedByUserId: actorUserId,
                updatedAt: now,
            };
            const logId = crypto.randomUUID();
            tx.set(configRef, { ...updated });
            tx.set(auditCol.doc(logId), {
                id: logId,
                actorUserId,
                action: 'UPDATE_SYSTEM_CONFIG',
                targetType: 'system_config',
                targetId: 'global',
                metadata: { ...patch },
                createdAt: now,
            });
            return updated;
        });
    }
    async updateUserRole(actorUserId, targetUserId, role) {
        const userRef = this.db.collection('users').doc(targetUserId);
        const auditCol = this.db.collection('admin_audit_logs');
        return this.db.runTransaction(async (tx) => {
            const snap = await tx.get(userRef);
            if (!snap.exists || !snap.data()) {
                throw new NotFoundError('USER_NOT_FOUND', 'Target user not found.');
            }
            const now = new Date().toISOString();
            const prevRole = String(snap.data().role ?? 'pioneer');
            const updatedDoc = {
                ...snap.data(),
                role,
                updatedAt: now,
            };
            const logId = crypto.randomUUID();
            tx.update(userRef, { role, updatedAt: now });
            tx.set(auditCol.doc(logId), {
                id: logId,
                actorUserId,
                action: 'UPDATE_USER_ROLE',
                targetType: 'user',
                targetId: targetUserId,
                metadata: { previousRole: prevRole, nextRole: role },
                createdAt: now,
            });
            return mapUserDoc(targetUserId, updatedDoc);
        });
    }
    async listAuditLogs(limit = 50) {
        const safeLimit = Math.min(Math.max(1, limit), 100);
        const snap = await this.db
            .collection('admin_audit_logs')
            .orderBy('createdAt', 'desc')
            .limit(safeLimit)
            .get();
        return snap.docs.map((doc) => {
            const d = doc.data() ?? {};
            return {
                id: doc.id,
                actorUserId: String(d.actorUserId ?? ''),
                action: String(d.action ?? ''),
                targetType: String(d.targetType ?? ''),
                targetId: String(d.targetId ?? ''),
                metadata: d.metadata && typeof d.metadata === 'object'
                    ? d.metadata
                    : {},
                createdAt: toIsoString(d.createdAt),
            };
        });
    }
}
