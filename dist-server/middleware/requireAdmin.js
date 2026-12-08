import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';
export function createRequireAdminMiddleware() {
    return (req, _res, next) => {
        if (!req.auth) {
            next(new UnauthorizedError('SESSION_MISSING', 'Active session is required.'));
            return;
        }
        if (req.auth.user.role !== 'admin') {
            next(new ForbiddenError('ADMIN_REQUIRED', 'Administrator privileges are required.'));
            return;
        }
        next();
    };
}
