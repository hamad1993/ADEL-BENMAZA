import { verifyFirebaseIdToken, } from '../database/firebaseAdmin.js';
import { UnauthorizedError } from '../utils/errors.js';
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
            if (!bearerToken) {
                throw new UnauthorizedError('SESSION_MISSING', 'Active authentication token is required.');
            }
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
        }
        catch (err) {
            next(err);
        }
    };
}
