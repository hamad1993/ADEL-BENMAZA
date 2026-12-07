import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../config/env.js';
import type { MilevRepository, SessionRecord, UserRecord } from '../database/types.js';
import { hashSecretToken, parseCookieHeader, SESSION_COOKIE_NAME } from '../security/session.js';
import { UnauthorizedError } from '../utils/errors.js';

export interface AuthContext {
  user: UserRecord;
  session: SessionRecord;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function createRequireAuthMiddleware(config: AppConfig, repo: MilevRepository) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const cookies = parseCookieHeader(req.headers.cookie);
      const rawToken = cookies[SESSION_COOKIE_NAME];
      if (!rawToken || rawToken.length < 20 || rawToken.length > 256) {
        throw new UnauthorizedError('SESSION_MISSING', 'Active session is required.');
      }

      const tokenHash = hashSecretToken(rawToken, config.sessionSecret);
      const active = await repo.findActiveSessionByTokenHash(tokenHash);
      if (!active) {
        throw new UnauthorizedError('SESSION_INVALID', 'Session is invalid or expired.');
      }

      req.auth = active;
      void repo.touchSession(active.session.id).catch(() => {
        // Non-fatal touch failure
      });
      next();
    } catch (err) {
      next(err);
    }
  };
}
