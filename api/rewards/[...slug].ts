import { z } from 'zod';
import {
  BadRequestError,
  MethodNotAllowedError,
  NotFoundError,
} from '../../backend/src/utils/errors.js';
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
  sendError,
  sendJson,
  type ServerlessRequest,
  type ServerlessResponse,
} from '../_lib/http.js';

const ALLOWED_TASKS: Record<string, { rewardAmount: number; platform: string }> = {
  'task-yt': { rewardAmount: 5, platform: 'youtube' },
  'task-x': { rewardAmount: 5, platform: 'x' },
  'task-tg': { rewardAmount: 5, platform: 'telegram' },
  'task-share': { rewardAmount: 10, platform: 'share' },
};

const taskIdSchema = z.string().trim().min(1).max(32);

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

    const segments = getRouteSegments(req, '/api/rewards');

    if (segments.length === 1 && segments[0] === 'progress') {
      if (req.method !== 'GET') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      const progress = await runtime.repo.getRewardProgress(auth.user.id);
      sendJson(res, 200, { progress });
      return;
    }

    if (segments.length === 1 && segments[0] === 'daily-claim') {
      if (req.method !== 'POST') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      assertVerifiedEmail(auth);
      assertCookieCsrfIfApplicable(req, auth, runtime.config.sessionSecret);
      const result = await runtime.repo.claimDailyBonus(auth.user.id);
      sendJson(res, 200, result);
      return;
    }

    if (segments.length === 3 && segments[0] === 'tasks' && segments[2] === 'complete') {
      if (req.method !== 'POST') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      assertVerifiedEmail(auth);
      assertCookieCsrfIfApplicable(req, auth, runtime.config.sessionSecret);

      const parsedId = taskIdSchema.safeParse(segments[1]);
      if (!parsedId.success) {
        throw new BadRequestError('INVALID_TASK_ID', 'Invalid task identifier.');
      }

      const taskMeta = ALLOWED_TASKS[parsedId.data];
      if (!taskMeta) {
        throw new BadRequestError('UNKNOWN_TASK', 'Requested reward task does not exist.');
      }

      const result = await runtime.repo.completeRewardTask(
        auth.user.id,
        parsedId.data,
        taskMeta.rewardAmount,
        taskMeta.platform
      );
      sendJson(res, 200, result);
      return;
    }

    throw new NotFoundError('ENDPOINT_NOT_FOUND', 'Rewards endpoint not found.');
  } catch (err) {
    sendError(req, res, err);
  }
}
