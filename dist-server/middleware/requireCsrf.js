import { hashSecretToken, timingSafeEqualHex } from '../security/session.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';
export function createRequireCsrfMiddleware(config) {
    const allowedOrigins = new Set(config.appOrigins);
    return (req, _res, next) => {
        if (!req.auth) {
            next(new UnauthorizedError('SESSION_MISSING', 'Authentication required.'));
            return;
        }
        const originHeader = req.headers.origin;
        if (originHeader) {
            const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
            const rawHost = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
            const hostValue = typeof rawHost === 'string' ? rawHost.split(',')[0].trim() : undefined;
            const sameHostAllowed = typeof hostValue === 'string' &&
                hostValue.length > 0 &&
                (originHeader === `https://${hostValue}` ||
                    (config.nodeEnv !== 'production' && originHeader === `http://${hostValue}`));
            if (!allowedOrigins.has(originHeader) && !sameHostAllowed) {
                next(new ForbiddenError('CSRF_ORIGIN_MISMATCH', 'Origin header validation failed.'));
                return;
            }
        }
        if (req.auth.authType === 'firebase') {
            next();
            return;
        }
        if (!req.auth.session) {
            next(new UnauthorizedError('SESSION_MISSING', 'Active session is required.'));
            return;
        }
        const csrfToken = req.headers['x-csrf-token'];
        if (typeof csrfToken !== 'string' || csrfToken.length < 20 || csrfToken.length > 256) {
            next(new ForbiddenError('CSRF_TOKEN_MISSING', 'Missing CSRF protection token.'));
            return;
        }
        const providedHash = hashSecretToken(csrfToken, config.sessionSecret);
        if (!timingSafeEqualHex(providedHash, req.auth.session.csrfTokenHash)) {
            next(new ForbiddenError('CSRF_TOKEN_INVALID', 'Invalid CSRF protection token.'));
            return;
        }
        next();
    };
}
