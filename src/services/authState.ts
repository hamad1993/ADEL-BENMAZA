import type { AuthSessionState, BackendAuthStatus } from '../types';
import type { BackendAuthResponse } from './apiClient';

export interface SessionRestoreDeps {
  getAuthMe: () => Promise<BackendAuthResponse>;
}

export interface FirebaseSessionSyncDeps {
  syncFirebaseSession: () => Promise<BackendAuthResponse>;
}

export function createDefaultAuthSessionState(): AuthSessionState {
  return {
    isServerVerified: false,
    verificationMode: 'development_fallback',
    displayUser: {
      displayName: 'Benmaza Mourad',
      handle: '@MILEV240731',
      isPremiumDemo: true,
      sourceLabelKey: 'fallbackSource',
    },
  };
}

export function formatUserHandle(user: BackendAuthResponse['user']): string {
  if (user.username) return `@${user.username}`;
  if (user.email) return user.email;
  return `@milev_${user.id.slice(0, 6)}`;
}

export function resolveSourceLabelKey(
  user: BackendAuthResponse['user']
): AuthSessionState['displayUser']['sourceLabelKey'] {
  if (user.authProvider === 'google.com') {
    return 'firebaseGoogleSource';
  }
  return 'firebaseEmailSource';
}

export function buildVerifiedAuthSession(auth: BackendAuthResponse): AuthSessionState {
  const fullName = [auth.user.firstName, auth.user.lastName].filter(Boolean).join(' ');
  const emailVerified = auth.emailVerified ?? auth.user.emailVerified ?? false;
  return {
    isServerVerified: true,
    verificationMode: 'server_verified',
    displayUser: {
      displayName: fullName || auth.user.email?.split('@')[0] || 'MILEV Pioneer',
      handle: formatUserHandle(auth.user),
      isPremiumDemo: auth.user.isPremium,
      sourceLabelKey: resolveSourceLabelKey(auth.user),
      email: auth.user.email,
      emailVerified,
      authProvider: auth.user.authProvider,
      role: auth.user.role,
    },
  };
}

export function buildUnauthenticatedAuthSession(
  baseAuth: AuthSessionState = createDefaultAuthSessionState(),
  mode: 'development_fallback' | 'auth_error' = 'development_fallback'
): AuthSessionState {
  return {
    ...baseAuth,
    isServerVerified: false,
    verificationMode: mode,
  };
}

/**
 * Synchronizes a signed-in Firebase Auth user against /api/auth/session.
 * Email verification is optional and does not block workspace access.
 */
export async function resolveFirebaseSessionSync(
  deps: FirebaseSessionSyncDeps,
  _firebaseUserMeta: {
    emailVerified: boolean;
    providerId?: string | null;
  },
  baseAuth: AuthSessionState = createDefaultAuthSessionState()
): Promise<{
  status: BackendAuthStatus;
  error: string | null;
  auth: BackendAuthResponse | null;
  authSession: AuthSessionState;
}> {
  try {
    const auth = await deps.syncFirebaseSession();
    return {
      status: 'authenticated',
      error: null,
      auth,
      authSession: buildVerifiedAuthSession(auth),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to verify server session.';
    return {
      status: 'error',
      error: message,
      auth: null,
      authSession: buildUnauthenticatedAuthSession(baseAuth, 'auth_error'),
    };
  }
}

/**
 * Verifies an existing Firebase Bearer session via GET /api/auth/me when needed.
 */
export async function resolveInitialSessionRestore(
  deps: SessionRestoreDeps,
  baseAuth: AuthSessionState = createDefaultAuthSessionState()
): Promise<{
  status: BackendAuthStatus;
  error: string | null;
  auth: BackendAuthResponse | null;
  authSession: AuthSessionState;
}> {
  try {
    const auth = await deps.getAuthMe();
    return {
      status: 'authenticated',
      error: null,
      auth,
      authSession: buildVerifiedAuthSession(auth),
    };
  } catch (err) {
    const statusCode =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status: unknown }).status)
        : 0;
    const message = err instanceof Error ? err.message : null;

    if (statusCode === 401) {
      return {
        status: 'unauthenticated',
        error: null,
        auth: null,
        authSession: buildUnauthenticatedAuthSession(baseAuth, 'development_fallback'),
      };
    }

    return {
      status: 'unauthenticated',
      error: statusCode === 0 ? null : message,
      auth: null,
      authSession: buildUnauthenticatedAuthSession(baseAuth, 'development_fallback'),
    };
  }
}

export function resolveDevDemoTransition(
  isDev: boolean,
  baseAuth: AuthSessionState = createDefaultAuthSessionState()
): { allowed: boolean; status: BackendAuthStatus; authSession: AuthSessionState } {
  if (!isDev) {
    return {
      allowed: false,
      status: 'unauthenticated',
      authSession: buildUnauthenticatedAuthSession(baseAuth),
    };
  }
  return {
    allowed: true,
    status: 'dev_demo_fallback',
    authSession: buildUnauthenticatedAuthSession(baseAuth, 'development_fallback'),
  };
}
