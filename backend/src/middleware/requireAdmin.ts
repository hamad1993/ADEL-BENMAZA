import type { NextFunction, Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

export function isAuthorizedAdminContext(auth: NonNullable<Request['auth']>): boolean {
  const claims = auth.customClaims;
  return Boolean(claims && (claims.admin === true || claims.role === 'admin'));
}

export function createRequireAdminMiddleware() {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new UnauthorizedError('SESSION_MISSING', 'Active authentication is required.'));
      return;
    }

    if (!isAuthorizedAdminContext(req.auth)) {
      next(new ForbiddenError('ADMIN_CLAIM_REQUIRED', 'Firebase administrator custom claim is required.'));
      return;
    }

    next();
  };
}
