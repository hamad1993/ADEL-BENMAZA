import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export function createErrorHandlerMiddleware(config: AppConfig) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    if (err instanceof AppError) {
      if (err.statusCode >= 500) {
        logger.error('Application error', {
          code: err.code,
          statusCode: err.statusCode,
          path: req.path,
          method: req.method,
        });
      }
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
      });
      return;
    }

    // Never leak internal DB error messages or stack traces to HTTP clients
    logger.error('Unhandled server error', {
      path: req.path,
      method: req.method,
      error: err instanceof Error ? err.message : String(err),
      ...(config.nodeEnv === 'development' && err instanceof Error ? { stack: err.stack } : {}),
    });

    res.status(500).json({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected server error occurred.',
      },
    });
  };
}
