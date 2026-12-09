import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../config/env.js';
import {
  verifyFirebaseIdToken,
  type VerifiedFirebaseToken,
} from '../database/firebaseAdmin.js';
import type { MilevRepository, UserRecord } from '../database/types.js';
import { UnauthorizedError } from '../utils/errors.js';

export type FirebaseIdTokenVerifier = (idToken: string) => Promise<VerifiedFirebaseToken>;

export interface AuthContext {
  authType: 'firebase';
  user: UserRecord;
  firebaseUid: string;
  emailVerified: boolean;
  customClaims: Record<string, unknown>;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function extractBearerToken(authorizationHeader?: string | string[]): string | null {
  const raw = Array.isArray(authorizationHeader) ? authorizationHeader[0] : authorizationHeader;
  if (!raw || typeof raw !== 'string') return null;
  const match = /^Bearer\s+([^\s]+)$/i.exec(raw.trim());
  return match ? match[1] : null;
}

export function createRequireAuthMiddleware(
  config: AppConfig,
  repo: MilevRepository,
  options?: { verifyIdToken?: FirebaseIdTokenVerifier }
) {
  const verifyToken: FirebaseIdTokenVerifier =
    options?.verifyIdToken ?? ((token) => verifyFirebaseIdToken(config, token));

  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const bearerToken = extractBearerToken(req.headers.authorization);
      if (!bearerToken) {
        throw new UnauthorizedError('SESSION_MISSING', 'Active authentication token is required.');
      }

      if (bearerToken.length < 16 || bearerToken.length > 8192) {
        throw new UnauthorizedError('INVALID_ID_TOKEN', 'Invalid authentication token.');
      }

      let decoded: VerifiedFirebaseToken;
      try {
        decoded = await verifyToken(bearerToken);
      } catch {
        throw new UnauthorizedError('INVALID_ID_TOKEN', 'Authentication token is invalid or expired.');
      }

      const { user } = await repo.upsertFirebaseUser({
        firebaseUid: decoded.uid,
        email: decoded.email,
        emailVerified: decoded.emailVerified,
        displayName: decoded.name,
        photoUrl: decoded.picture,
        signInProvider: decoded.signInProvider,
      });

      req.auth = {
        authType: 'firebase',
        user,
        firebaseUid: decoded.uid,
        emailVerified: decoded.emailVerified,
        customClaims: decoded.customClaims,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}
