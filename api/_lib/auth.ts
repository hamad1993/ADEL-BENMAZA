import { extractBearerToken, type AuthContext } from '../../backend/src/middleware/requireAuth.js';
import {
  hashSecretToken,
  parseCookieHeader,
  SESSION_COOKIE_NAME,
  timingSafeEqualHex,
} from '../../backend/src/security/session.js';
import { ForbiddenError, UnauthorizedError } from '../../backend/src/utils/errors.js';
import type { ServerlessRuntime } from './firebase.js';
import type { ServerlessRequest } from './http.js';

export async function authenticateServerlessRequest(
  req: ServerlessRequest,
  runtime: ServerlessRuntime
): Promise<AuthContext> {
  const bearerToken = extractBearerToken(req.headers.authorization);
  if (bearerToken) {
    if (bearerToken.length < 16 || bearerToken.length > 8192) {
      throw new UnauthorizedError('INVALID_ID_TOKEN', 'Invalid authentication token.');
    }

    let decoded;
    try {
      decoded = await runtime.verifyIdToken(bearerToken);
    } catch {
      throw new UnauthorizedError('INVALID_ID_TOKEN', 'Authentication token is invalid or expired.');
    }

    if (!runtime.repo.upsertFirebaseUser) {
      throw new UnauthorizedError('AUTH_STORE_UNSUPPORTED', 'Firebase user store is unavailable.');
    }

    const { user } = await runtime.repo.upsertFirebaseUser({
      firebaseUid: decoded.uid,
      email: decoded.email,
      emailVerified: decoded.emailVerified,
      displayName: decoded.name,
      photoUrl: decoded.picture,
      signInProvider: decoded.signInProvider,
    });

    return {
      authType: 'firebase',
      user,
      firebaseUid: decoded.uid,
      emailVerified: decoded.emailVerified,
      customClaims: decoded.customClaims,
    };
  }

  const cookies = parseCookieHeader(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken || rawToken.length < 20 || rawToken.length > 256) {
    throw new UnauthorizedError('SESSION_MISSING', 'Active authentication token is required.');
  }

  const tokenHash = hashSecretToken(rawToken, runtime.config.sessionSecret);
  const active = await runtime.repo.findActiveSessionByTokenHash(tokenHash);
  if (!active) {
    throw new UnauthorizedError('SESSION_INVALID', 'Session is invalid or expired.');
  }

  void runtime.repo.touchSession(active.session.id).catch(() => {
    // Non-fatal session activity timestamp update
  });

  return {
    authType: 'cookie_session',
    user: active.user,
    session: active.session,
  };
}

export function assertVerifiedEmail(auth: AuthContext): void {
  if (auth.authType === 'firebase' && auth.emailVerified === false) {
    throw new ForbiddenError(
      'EMAIL_NOT_VERIFIED',
      'Please verify your email address before performing this action.'
    );
  }
}

export function assertAdminAuth(auth: AuthContext): void {
  if (auth.user.role !== 'admin') {
    throw new ForbiddenError('ADMIN_REQUIRED', 'Administrator privileges are required.');
  }
  if (auth.authType === 'firebase') {
    const claims = auth.customClaims ?? {};
    const hasAdminClaim = claims.admin === true || claims.role === 'admin';
    if (!hasAdminClaim) {
      throw new ForbiddenError(
        'ADMIN_CLAIM_REQUIRED',
        'Firebase administrator custom claim is required.'
      );
    }
  }
}

export function assertCookieCsrfIfApplicable(
  req: ServerlessRequest,
  auth: AuthContext,
  sessionSecret: string
): void {
  // Stateless Authorization: Bearer requests do not rely on ambient cookies
  if (auth.authType === 'firebase' || !auth.session) {
    return;
  }
  const csrfHeader = req.headers['x-csrf-token'];
  const token = Array.isArray(csrfHeader) ? csrfHeader[0] : csrfHeader;
  if (typeof token !== 'string' || token.length < 20 || token.length > 256) {
    throw new ForbiddenError('CSRF_TOKEN_MISSING', 'Missing CSRF protection token.');
  }
  const providedHash = hashSecretToken(token, sessionSecret);
  if (!timingSafeEqualHex(providedHash, auth.session.csrfTokenHash)) {
    throw new ForbiddenError('CSRF_TOKEN_INVALID', 'Invalid CSRF protection token.');
  }
}
