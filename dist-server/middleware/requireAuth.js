import { verifyFirebaseIdToken, } from '../database/firebaseAdmin.js';
import { hashSecretToken, parseCookieHeader, SESSION_COOKIE_NAME } from '../security/session.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';
export function extractBearerToken(authorizationHeader) {
    const raw = Array.isArray(authorizationHeader) ? authorizationHeader[0] : authorizationHeader;
    if (!raw || typeof raw !== 'string')
        return null;
    const match = /^Bearer\s+([^\s]+)$/i.exec(raw.trim());
    return match ? match[1] : null;
}
export function createRequireAuthMiddleware(config, repo, options) {
    const verifyToken = options?.verifyIdToken ?? ((token) => verifyFirebaseIdToken(config, token));
    return async (req, _res, next) => {
        try {
            const bearerToken = extractBearerToken(req.headers.authorization);
            if (bearerToken) {
                if (bearerToken.length < 16 || bearerToken.length > 8192) {
                    throw new UnauthorizedError('INVALID_ID_TOKEN', 'Invalid authentication token.');
                }
                let decoded;
                try {
                    decoded = await verifyToken(bearerToken);
                }
                catch {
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
        }
        catch (err) {
            next(err);
        }
    };
}
export function createRequireVerifiedEmailMiddleware() {
    return (req, _res, next) => {
        if (!req.auth) {
            next(new UnauthorizedError('SESSION_MISSING', 'Authentication is required.'));
            return;
        }
        if (req.auth.authType === 'firebase' && req.auth.emailVerified === false) {
            next(new ForbiddenError('EMAIL_NOT_VERIFIED', 'Please verify your email address before performing this action.'));
            return;
        }
        next();
    };
}
