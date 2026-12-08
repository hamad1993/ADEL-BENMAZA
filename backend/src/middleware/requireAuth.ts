import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { AppConfig } from '../config/env.js';
import {
  verifyFirebaseIdToken,
  type VerifiedFirebaseToken,
} from '../database/firebaseAdmin.js';
import type { MilevRepository, SessionRecord, UserRecord } from '../database/types.js';
import { hashSecretToken, parseCookieHeader, SESSION_COOKIE_NAME } from '../security/session.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

export type FirebaseIdTokenVerifier = (idToken: string) => Promise<VerifiedFirebaseToken>;

export interface AuthContext {
  authType: 'firebase' | 'cookie_session';
  user: UserRecord;
  session?: SessionRecord;
  firebaseUid?: string;
  emailVerified?: boolean;
  customClaims?: Record<string, unknown>;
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
      if (bearerToken) {
        if (bearerToken.length < 16 || bearerToken.length > 8192) {
          throw new UnauthorizedError('INVALID_ID_TOKEN', 'Invalid authentication token.');
        }

        let decoded: VerifiedFirebaseToken;
        try {
          decoded = await verifyToken(bearerToken);
        } catch {
          throw new UnauthorizedError('INVALID_ID_TOKEN', 'Authentication token is invalid or expired.');
        }

        if (!repo.upsertFirebaseUser) {
          throw new UnauthorizedError('AUTH_STORE_UNSUPPORTED', 'Firebase user store is unavailable.');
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
        return;
      }

      const cookies = parseCookieHeader(req.headers.cookie);
      const rawToken = cookies[SESSION_COOKIE_NAME];
      if (!rawToken || rawToken.length < 20 || rawToken.length > 256) {
        throw new UnauthorizedError('SESSION_MISSING', 'Active authentication token is required.');
      }

      const tokenHash = hashSecretToken(rawToken, config.sessionSecret);
      const active = await repo.findActiveSessionByTokenHash(tokenHash);
      if (!active) {
        throw new UnauthorizedError('SESSION_INVALID', 'Session is invalid or expired.');
      }

      req.auth = {
        authType: 'cookie_session',
        user: active.user,
        session: active.session,
      };
      void repo.touchSession(active.session.id).catch(() => {
        // Non-fatal touch failure
      });
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function createRequireVerifiedEmailMiddleware(): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new UnauthorizedError('SESSION_MISSING', 'Authentication is required.'));
      return;
    }
    if (req.auth.authType === 'firebase' && req.auth.emailVerified === false) {
      next(
        new ForbiddenError(
          'EMAIL_NOT_VERIFIED',
          'Please verify your email address before performing this action.'
        )
      );
      return;
    }
    next();
  };
}
