import { z } from 'zod';
import { MethodNotAllowedError, NotFoundError } from '../../backend/src/utils/errors.js';
import {
  assertCookieCsrfIfApplicable,
  assertVerifiedEmail,
  authenticateServerlessRequest,
} from '../_lib/auth.js';
import { getServerlessRuntime } from '../_lib/firebase.js';
import {
  applyCorsAndPreflight,
  applySecurityHeaders,
  getRouteSegments,
  readJsonBody,
  sendError,
  sendJson,
  type ServerlessRequest,
  type ServerlessResponse,
} from '../_lib/http.js';

const applyReferralSchema = z
  .object({
    referralCode: z.string().trim().min(3).max(32),
  })
  .strict();

export default async function handler(
  req: ServerlessRequest,
  res: ServerlessResponse
): Promise<void> {
  applySecurityHeaders(res);

  try {
    const runtime = await getServerlessRuntime();
    if (applyCorsAndPreflight(req, res, runtime.config)) {
      return;
    }

    const segments = getRouteSegments(req, '/api/referrals');

    if (segments.length === 1 && segments[0] === 'me') {
      if (req.method !== 'GET') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      if (!runtime.repo.getReferralSummary) {
        throw new NotFoundError('FEATURE_UNAVAILABLE', 'Referrals are not enabled on this store.');
      }

      const summary = await runtime.repo.getReferralSummary(auth.user.id);
      sendJson(res, 200, { summary });
      return;
    }

    if (segments.length === 1 && segments[0] === 'apply') {
      if (req.method !== 'POST') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      assertVerifiedEmail(auth);
      assertCookieCsrfIfApplicable(req, auth, runtime.config.sessionSecret);

      if (!runtime.repo.applyReferralCode) {
        throw new NotFoundError('FEATURE_UNAVAILABLE', 'Referrals are not enabled on this store.');
      }

      const { referralCode } = await readJsonBody(req, applyReferralSchema);
      const result = await runtime.repo.applyReferralCode(auth.user.id, referralCode);
      sendJson(res, 200, result);
      return;
    }

    throw new NotFoundError('ENDPOINT_NOT_FOUND', 'Referrals endpoint not found.');
  } catch (err) {
    sendError(req, res, err);
  }
}
