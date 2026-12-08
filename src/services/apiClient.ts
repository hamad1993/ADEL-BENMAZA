import type { AppSettings, Language, ThemePreference } from '../types';

export interface BackendPublicUser {
  id: string;
  firebaseUid: string | null;
  telegramUserId: string | null;
  email: string | null;
  emailVerified: boolean | null;
  authProvider: string;
  photoUrl: string | null;
  legacyLinkedAt: string | null;
  username: string | null;
  firstName: string;
  lastName: string | null;
  languageCode: string | null;
  isPremium: boolean;
  role: string;
  createdAt: string;
  lastLoginAt: string;
}

export interface BackendPreferences {
  theme: ThemePreference;
  language: Language;
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  batterySaver: boolean;
  hideBalances: boolean;
  updatedAt?: string;
}

export interface BackendAuthResponse {
  verificationMode: 'server_verified';
  authMethod?: 'firebase' | 'cookie_session';
  emailVerified?: boolean;
  user: BackendPublicUser;
  preferences: BackendPreferences;
  csrfToken: string | null;
  summary?: {
    xp: number;
    streakDays: number;
    milevBalance?: number;
    referralCode?: string;
  };
}

export interface BackendActivityItem {
  id: string;
  userId: string;
  eventType: 'receive' | 'send' | 'reward' | 'swap' | 'marketplace';
  titleKey: string;
  counterparty: string;
  counterpartyKey: 'dailyCheckIn' | 'rewardsCenter' | 'taskBonus' | null;
  taskPlatform: string | null;
  amount: number;
  symbol: string;
  status: string;
  createdAt: string;
}

export interface BackendRewardProgress {
  userId: string;
  xp: number;
  streakDays: number;
  lastDailyClaimAt: string | null;
  dailyClaimed: boolean;
  completedTaskIds: string[];
  achievements: Array<{
    id: string;
    titleKey: string;
    descriptionKey: string;
    unlocked: boolean;
    progress: number;
    target: number;
    badgeColor: 'gold' | 'purple' | 'emerald' | 'blue';
  }>;
  updatedAt: string;
}

export interface BackendCommunityComment {
  id: string;
  postId: string;
  authorUserId: string | null;
  authorName: string;
  authorHandle: string;
  text: string;
  textKey: string | null;
  createdAt: string;
}

export interface BackendCommunityPost {
  id: string;
  authorUserId: string | null;
  authorName: string;
  authorHandle: string;
  authorVerified: boolean;
  authorRoleKey: 'ecosystemTeam' | 'architecture' | 'pioneerMember';
  content: string;
  contentKey: string | null;
  likesCount: number;
  likedByMe: boolean;
  sharesCount: number;
  createdAt: string;
  comments: BackendCommunityComment[];
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

// Unified Vercel deployment hosts both SPA and /api/* Serverless Functions on same origin
export const DEFAULT_PRODUCTION_API_BASE_URL = '';

export function resolveApiBaseUrl(env?: {
  VITE_API_BASE_URL?: string;
  PROD?: boolean;
}): string {
  const rawEnvUrl =
    env !== undefined
      ? env.VITE_API_BASE_URL
      : typeof import.meta.env !== 'undefined'
        ? import.meta.env.VITE_API_BASE_URL
        : undefined;
  const isProd =
    env !== undefined
      ? Boolean(env.PROD)
      : typeof import.meta.env !== 'undefined'
        ? Boolean(import.meta.env.PROD)
        : false;

  const trimmed = typeof rawEnvUrl === 'string' ? rawEnvUrl.trim() : '';
  if (trimmed) {
    const normalized = trimmed.replace(/\/+$/, '');
    if (normalized.startsWith('/')) {
      return normalized;
    }
    try {
      const parsed = new URL(normalized);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
        return `${parsed.origin}${cleanPath}`;
      }
    } catch {
      // Handled below
    }
    throw new Error('Invalid VITE_API_BASE_URL: expected an http(s) URL or relative path.');
  }

  return isProd ? DEFAULT_PRODUCTION_API_BASE_URL : '';
}

export function buildApiUrl(path: string, baseUrl: string = resolveApiBaseUrl()): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return baseUrl ? `${baseUrl}${normalizedPath}` : normalizedPath;
}

// Held strictly in JS memory (never persisted in localStorage/sessionStorage)
let memoryCsrfToken: string | null = null;
let idTokenProvider: ((forceRefresh?: boolean) => Promise<string | null>) | null = null;

export function setMemoryCsrfToken(token: string | null): void {
  memoryCsrfToken = token;
}

export function setIdTokenProvider(
  provider: ((forceRefresh?: boolean) => Promise<string | null>) | null
): void {
  idTokenProvider = provider;
}

async function request<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    timeoutMs?: number;
    retriedAuth?: boolean;
  } = {}
): Promise<T> {
  const method = options.method ?? 'GET';
  const timeoutMs = options.timeoutMs ?? 20000;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (idTokenProvider) {
    const idToken = await idTokenProvider(Boolean(options.retriedAuth));
    if (idToken) {
      headers.Authorization = `Bearer ${idToken}`;
    }
  }
  if (method !== 'GET' && memoryCsrfToken) {
    headers['X-CSRF-Token'] = memoryCsrfToken;
  }

  try {
    const response = await fetch(buildApiUrl(path), {
      method,
      headers,
      credentials: 'include',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    if (response.status === 401 && !options.retriedAuth && idTokenProvider) {
      const refreshedToken = await idTokenProvider(true);
      if (refreshedToken) {
        window.clearTimeout(timer);
        return await request<T>(path, { ...options, retriedAuth: true });
      }
    }

    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const payload = isJson ? ((await response.json()) as Record<string, unknown>) : null;

    if (!response.ok) {
      const errObj =
        payload && typeof payload.error === 'object' && payload.error !== null
          ? (payload.error as { code?: string; message?: string })
          : null;
      throw new ApiClientError(
        response.status,
        errObj?.code || `HTTP_${response.status}`,
        errObj?.message || 'Request could not be completed.'
      );
    }

    return (payload ?? {}) as T;
  } catch (err) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiClientError(408, 'REQUEST_TIMEOUT', 'Backend request timed out.');
    }
    throw new ApiClientError(0, 'NETWORK_UNAVAILABLE', 'Backend service is unreachable.');
  } finally {
    window.clearTimeout(timer);
  }
}

export const apiClient = {
  syncFirebaseSession: () =>
    request<BackendAuthResponse>('/api/auth/session', {
      method: 'POST',
    }),

  linkLegacyAccount: (payload: { recoveryCode?: string; telegramInitData?: string }) =>
    request<{
      linked: boolean;
      alreadyLinked: boolean;
      user: BackendPublicUser;
      preferences: BackendPreferences;
      milevBalance: number;
    }>('/api/auth/link-legacy', {
      method: 'POST',
      body: payload,
    }),

  authTelegram: (initData: string) =>
    request<BackendAuthResponse>('/api/auth/telegram', {
      method: 'POST',
      body: { initData },
    }),

  getAuthMe: () => request<BackendAuthResponse>('/api/auth/me'),

  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  getUserMe: () =>
    request<{
      user: BackendPublicUser;
      preferences: BackendPreferences;
      summary: {
        xp: number;
        streakDays: number;
        actionsCount: number;
        milevBalance?: number;
        referralCode?: string;
      };
    }>('/api/users/me'),

  getBalance: () =>
    request<{
      balance: { userId: string; milevBalance: number; updatedAt: string };
    }>('/api/users/me/balance'),

  transferMilev: (payload: { recipient: string; amount: number; idempotencyKey: string }) =>
    request<{
      alreadyProcessed: boolean;
      balance: { userId: string; milevBalance: number; updatedAt: string };
      senderEvent: BackendActivityItem;
    }>('/api/users/me/transfers', {
      method: 'POST',
      body: payload,
    }),

  updatePreferences: (patch: Partial<AppSettings>) =>
    request<{ preferences: BackendPreferences }>('/api/users/me/preferences', {
      method: 'PATCH',
      body: patch,
    }),

  getActivity: () => request<{ items: BackendActivityItem[] }>('/api/activity'),

  getRewardsProgress: () =>
    request<{ progress: BackendRewardProgress }>('/api/rewards/progress'),

  claimDailyBonus: () =>
    request<{
      alreadyClaimed: boolean;
      progress: BackendRewardProgress;
      activityEvent?: BackendActivityItem;
    }>('/api/rewards/daily-claim', { method: 'POST' }),

  completeRewardTask: (taskId: string) =>
    request<{
      alreadyCompleted: boolean;
      progress: BackendRewardProgress;
      activityEvent?: BackendActivityItem;
    }>(`/api/rewards/tasks/${encodeURIComponent(taskId)}/complete`, { method: 'POST' }),

  getReferralSummary: () =>
    request<{
      summary: {
        referralCode: string;
        referredByUserId: string | null;
        totalReferrals: number;
        totalEarnedMilev: number;
      };
    }>('/api/referrals/me'),

  applyReferralCode: (referralCode: string) =>
    request<{
      alreadyApplied: boolean;
      referral: {
        referredUserId: string;
        referrerUserId: string;
        referralCode: string;
        rewardMilev: number;
        rewardXp: number;
        createdAt: string;
      };
      balance: { userId: string; milevBalance: number; updatedAt: string };
      progress: BackendRewardProgress;
    }>('/api/referrals/apply', {
      method: 'POST',
      body: { referralCode },
    }),

  getNotifications: () =>
    request<{
      items: Array<{
        id: string;
        userId: string;
        titleKey: string;
        bodyKey: string;
        category: 'reward' | 'security' | 'referral' | 'system';
        read: boolean;
        createdAt: string;
      }>;
    }>('/api/notifications'),

  markAllNotificationsRead: () =>
    request<{ ok: boolean; updatedCount: number }>('/api/notifications/read-all', {
      method: 'POST',
    }),

  getCommunityPosts: () =>
    request<{ posts: BackendCommunityPost[] }>('/api/community/posts'),

  createCommunityPost: (content: string) =>
    request<{ post: BackendCommunityPost }>('/api/community/posts', {
      method: 'POST',
      body: { content },
    }),

  togglePostLike: (postId: string) =>
    request<{ likedByMe: boolean; likesCount: number }>(
      `/api/community/posts/${encodeURIComponent(postId)}/like`,
      { method: 'POST' }
    ),

  addPostComment: (postId: string, text: string) =>
    request<{ comment: BackendCommunityComment }>(
      `/api/community/posts/${encodeURIComponent(postId)}/comments`,
      {
        method: 'POST',
        body: { text },
      }
    ),
};
