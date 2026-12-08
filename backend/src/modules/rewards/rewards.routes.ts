import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { MilevRepository } from '../../database/types.js';
import { BadRequestError } from '../../utils/errors.js';

const ALLOWED_TASKS: Record<string, { rewardAmount: number; platform: string }> = {
  'task-yt': { rewardAmount: 5, platform: 'youtube' },
  'task-x': { rewardAmount: 5, platform: 'x' },
  'task-tg': { rewardAmount: 5, platform: 'telegram' },
  'task-share': { rewardAmount: 10, platform: 'share' },
};

const taskIdSchema = z.string().trim().min(1).max(32);

export function createRewardsRouter(deps: {
  repo: MilevRepository;
  requireAuth: RequestHandler;
  requireVerifiedEmail?: RequestHandler;
  requireCsrf: RequestHandler;
}): Router {
  const router = Router();
  const verifiedEmailMiddleware: RequestHandler =
    deps.requireVerifiedEmail ?? ((_req, _res, next) => next());

  router.get('/progress', deps.requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const progress = await deps.repo.getRewardProgress(userId);
      res.status(200).json({ progress });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/daily-claim',
    deps.requireAuth,
    verifiedEmailMiddleware,
    deps.requireCsrf,
    async (req, res, next) => {
      try {
        const userId = req.auth!.user.id;
        const result = await deps.repo.claimDailyBonus(userId);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/tasks/:taskId/complete',
    deps.requireAuth,
    verifiedEmailMiddleware,
    deps.requireCsrf,
    async (req, res, next) => {
      try {
        const parsedId = taskIdSchema.safeParse(req.params.taskId);
        if (!parsedId.success) {
          throw new BadRequestError('INVALID_TASK_ID', 'Invalid task identifier.');
        }

        const taskMeta = ALLOWED_TASKS[parsedId.data];
        if (!taskMeta) {
          throw new BadRequestError('UNKNOWN_TASK', 'Requested reward task does not exist.');
        }

        const userId = req.auth!.user.id;
        const result = await deps.repo.completeRewardTask(
          userId,
          parsedId.data,
          taskMeta.rewardAmount,
          taskMeta.platform
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

