import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';
export function isAuthorizedAdminContext(auth) {
    if (auth.authType === 'firebase') {
        const claims = auth.customClaims;
        return Boolean(claims && (claims.admin === true || claims.role === 'admin'));
    }
    return auth.user.role === 'admin';
}
export function createRequireAdminMiddleware() {
    return (req, _res, next) => {
        if (!req.auth) {
            next(new UnauthorizedError('SESSION_MISSING', 'Active authentication is required.'));
            return;
        }
        if (!isAuthorizedAdminContext(req.auth)) {
            next(new ForbiddenError('ADMIN_REQUIRED', 'Administrator privileges are required.'));
            return;
        }
        next();
    };
}
