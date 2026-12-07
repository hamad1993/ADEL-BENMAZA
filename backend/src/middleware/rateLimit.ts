import type { NextFunction, Request, Response } from 'express';
import { TooManyRequestsError } from '../utils/errors.js';

interface WindowEntry {
  timestamps: number[];
}

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  enabled?: boolean;
}

export function createRateLimitMiddleware(options: RateLimitOptions) {
  const buckets = new Map<string, WindowEntry>();
  const enabled = options.enabled ?? true;

  return (req: Request, res: Response, next: NextFunction): void => {
    if (!enabled) {
      next();
      return;
    }

    const now = Date.now();
    const clientKey = `${options.keyPrefix}:${req.ip || 'unknown'}`;
    const windowStart = now - options.windowMs;

    const existing = buckets.get(clientKey);
    const activeTimestamps = existing
      ? existing.timestamps.filter((ts) => ts > windowStart)
      : [];

    if (activeTimestamps.length >= options.maxRequests) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((activeTimestamps[0] + options.windowMs - now) / 1000)
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      next(new TooManyRequestsError());
      return;
    }

    activeTimestamps.push(now);
    buckets.set(clientKey, { timestamps: activeTimestamps });

    // Opportunistic lazy cleanup to avoid unbounded map growth without background timers
    if (buckets.size > 2000) {
      for (const [key, entry] of buckets.entries()) {
        if (entry.timestamps.every((ts) => ts <= windowStart)) {
          buckets.delete(key);
        }
      }
    }

    next();
  };
}
