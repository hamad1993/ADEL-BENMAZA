import type { BackendAuthStatus, TelegramAuthState } from '../types';
import type { BackendAuthResponse } from './apiClient';

export interface AuthMachineState {
  backendAuthStatus: BackendAuthStatus;
  backendError: string | null;
  telegramAuth: TelegramAuthState;
  csrfToken: string | null;
}

export interface SessionRestoreDeps {
  getAuthMe: () => Promise<BackendAuthResponse>;
}

export interface TelegramSignInDeps {
  authTelegram: (initData: string) => Promise<BackendAuthResponse>;
}

export function buildVerifiedTelegramAuth(
  auth: BackendAuthResponse,
  rawInitDataPresent: boolean
): TelegramAuthState {
  const fullName = [auth.user.firstName, auth.user.lastName].filter(Boolean).join(' ');
  return {
    isInsideTelegram: true,
    isServerVerified: true,
    verificationMode: 'server_verified',
    rawInitDataPresent,
    displayUser: {
      displayName: fullName || 'MILEV Pioneer',
      handle: auth.user.username ? `@${auth.user.username}` : `tg_${auth.user.telegramUserId}`,
      isPremiumDemo: auth.user.isPremium,
      sourceLabelKey: 'telegramSource',
    },
  };
}

export function buildUnauthenticatedTelegramAuth(
  baseAuth: TelegramAuthState,
  mode: 'unverified_telegram_init_data' | 'development_fallback' | 'auth_error' = baseAuth.rawInitDataPresent
    ? 'unverified_telegram_init_data'
    : 'development_fallback'
): TelegramAuthState {
  return {
    ...baseAuth,
    isServerVerified: false,
    verificationMode: mode,
  };
}

/**
 * Attempts to restore an active HttpOnly server session via GET /api/auth/me.
 * Never fabricates a Telegram identity when no valid session cookie exists.
 */
export async function resolveInitialSessionRestore(
  deps: SessionRestoreDeps,
  baseTelegramAuth: TelegramAuthState
): Promise<{
  status: BackendAuthStatus;
  error: string | null;
  auth: BackendAuthResponse | null;
  telegramAuth: TelegramAuthState;
}> {
  try {
    const auth = await deps.getAuthMe();
    return {
      status: 'authenticated',
      error: null,
      auth,
      telegramAuth: buildVerifiedTelegramAuth(auth, baseTelegramAuth.rawInitDataPresent),
    };
  } catch (err) {
    const statusCode =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status: unknown }).status)
        : 0;
    const message = err instanceof Error ? err.message : null;

    // 401 simply means no valid cookie yet (first-time visitor, expired, or logged out)
    if (statusCode === 401) {
      return {
        status: 'unauthenticated',
        error: null,
        auth: null,
        telegramAuth: buildUnauthenticatedTelegramAuth(baseTelegramAuth),
      };
    }

    // Network unreachable or server error
    return {
      status: baseTelegramAuth.rawInitDataPresent ? 'error' : 'unauthenticated',
      error: statusCode === 0 ? null : message,
      auth: null,
      telegramAuth: buildUnauthenticatedTelegramAuth(
        baseTelegramAuth,
        baseTelegramAuth.rawInitDataPresent ? 'auth_error' : 'development_fallback'
      ),
    };
  }
}

/**
 * Exchanges genuine Telegram WebApp initData with POST /api/auth/telegram.
 * Never trusts initDataUnsafe; requires server HMAC-SHA256 verification.
 */
export async function resolveTelegramSignIn(
  deps: TelegramSignInDeps,
  rawInitData: string,
  baseTelegramAuth: TelegramAuthState
): Promise<{
  status: BackendAuthStatus;
  error: string | null;
  auth: BackendAuthResponse | null;
  telegramAuth: TelegramAuthState;
}> {
  const trimmed = rawInitData.trim();
  if (!trimmed) {
    return {
      status: 'unauthenticated',
      error: null,
      auth: null,
      telegramAuth: buildUnauthenticatedTelegramAuth(baseTelegramAuth, 'development_fallback'),
    };
  }

  try {
    const auth = await deps.authTelegram(trimmed);
    return {
      status: 'authenticated',
      error: null,
      auth,
      telegramAuth: buildVerifiedTelegramAuth(auth, true),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Telegram verification failed.';
    return {
      status: 'error',
      error: message,
      auth: null,
      telegramAuth: buildUnauthenticatedTelegramAuth(baseTelegramAuth, 'auth_error'),
    };
  }
}

export function resolveDevDemoTransition(
  isDev: boolean,
  baseTelegramAuth: TelegramAuthState
): { allowed: boolean; status: BackendAuthStatus; telegramAuth: TelegramAuthState } {
  if (!isDev) {
    return {
      allowed: false,
      status: 'unauthenticated',
      telegramAuth: buildUnauthenticatedTelegramAuth(baseTelegramAuth),
    };
  }
  return {
    allowed: true,
    status: 'dev_demo_fallback',
    telegramAuth: buildUnauthenticatedTelegramAuth(baseTelegramAuth, 'development_fallback'),
  };
}
