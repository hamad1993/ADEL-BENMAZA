import { extractBearerToken, type AuthContext } from '../../backend/src/middleware/requireAuth.js';
import { ForbiddenError, UnauthorizedError } from '../../backend/src/utils/errors.js';
import type { ServerlessRuntime } from './firebase.js';
import type { ServerlessRequest } from './http.js';

export async function authenticateServerlessRequest(
  req: ServerlessRequest,
  runtime: ServerlessRuntime
): Promise<AuthContext> {
  const bearerToken = extractBearerToken(req.headers.authorization);
  if (!bearerToken) {
    throw new UnauthorizedError('SESSION_MISSING', 'Active authentication token is required.');
  }

  if (bearerToken.length < 16 || bearerToken.length > 8192) {
    throw new UnauthorizedError('INVALID_ID_TOKEN', 'Invalid authentication token.');
  }

  let decoded;
  try {
    decoded = await runtime.verifyIdToken(bearerToken);
  } catch {
    throw new UnauthorizedError('INVALID_ID_TOKEN', 'Authentication token is invalid or expired.');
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

export function assertAdminAuth(auth: AuthContext): void {
  const claims = auth.customClaims ?? {};
  const hasAdminClaim = claims.admin === true || claims.role === 'admin';
  if (!hasAdminClaim) {
    throw new ForbiddenError(
      'ADMIN_CLAIM_REQUIRED',
      'Firebase administrator custom claim is required.'
    );
  }
}
