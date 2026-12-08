import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../config/env.js';
import { ForbiddenError } from '../utils/errors.js';

export function createCorsMiddleware(config: AppConfig) {
  const allowSet = new Set(config.appOrigins);

  return (req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('Vary', 'Origin');
    const origin = req.headers.origin;
    if (origin) {
      const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
      const rawHost = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
      const hostValue = typeof rawHost === 'string' ? rawHost.split(',')[0].trim() : undefined;
      const isSameOrigin =
        typeof hostValue === 'string' &&
        hostValue.length > 0 &&
        (origin === `https://${hostValue}` ||
          (config.nodeEnv !== 'production' && origin === `http://${hostValue}`));

      if (!allowSet.has(origin) && !isSameOrigin) {
        next(new ForbiddenError('ORIGIN_NOT_ALLOWED', 'Cross-origin request blocked.'));
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-CSRF-Token, X-Requested-With'
      );
      res.setHeader('Access-Control-Max-Age', '86400');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  };
}
