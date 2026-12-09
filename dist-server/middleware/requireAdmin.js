import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';
export function isAuthorizedAdminContext(auth) {
    const claims = auth.customClaims;
    return Boolean(claims && (claims.admin === true || claims.role === 'admin'));
}
export function createRequireAdminMiddleware() {
    return (req, _res, next) => {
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
