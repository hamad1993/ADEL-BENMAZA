import { MethodNotAllowedError, NotFoundError } from '../backend/src/utils/errors.js';
import { assertCookieCsrfIfApplicable, authenticateServerlessRequest } from './_lib/auth.js';
import { getServerlessRuntime } from './_lib/firebase.js';
import {
  applyCorsAndPreflight,
  applySecurityHeaders,
  getRequestUrl,
  getRouteSegments,
  sendError,
  sendJson,
  type ServerlessRequest,
  type ServerlessResponse,
} from './_lib/http.js';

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

    const url = getRequestUrl(req);
    const segments = getRouteSegments(req, '/api/notifications');
    const action = url.searchParams.get('action') || segments[0] || '';

    if (!action) {
      if (req.method !== 'GET') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      const items = runtime.repo.listNotifications
        ? await runtime.repo.listNotifications(auth.user.id, 30)
        : [];
      sendJson(res, 200, { items });
      return;
    }

    if (action === 'read-all' && segments.length <= 1) {
      if (req.method !== 'POST') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      assertCookieCsrfIfApplicable(req, auth, runtime.config.sessionSecret);
      const updatedCount = runtime.repo.markAllNotificationsRead
        ? await runtime.repo.markAllNotificationsRead(auth.user.id)
        : 0;
      sendJson(res, 200, { ok: true, updatedCount });
      return;
    }

    throw new NotFoundError('ENDPOINT_NOT_FOUND', 'Notifications endpoint not found.');
  } catch (err) {
    sendError(req, res, err);
  }
}
