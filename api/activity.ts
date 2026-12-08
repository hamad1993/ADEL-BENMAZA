import { MethodNotAllowedError } from '../backend/src/utils/errors.js';
import { authenticateServerlessRequest } from './_lib/auth.js';
import { getServerlessRuntime } from './_lib/firebase.js';
import {
  applyCorsAndPreflight,
  applySecurityHeaders,
  getRequestUrl,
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

    if (req.method !== 'GET') {
      throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
    }

    const auth = await authenticateServerlessRequest(req, runtime);
    const url = getRequestUrl(req);
    const rawLimitStr = url.searchParams.get('limit');
    const rawLimit = rawLimitStr ? Number.parseInt(rawLimitStr, 10) : 50;
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(1, rawLimit), 100) : 50;

    const items = await runtime.repo.listActivityForUser(auth.user.id, limit);
    sendJson(res, 200, { items });
  } catch (err) {
    sendError(req, res, err);
  }
}
