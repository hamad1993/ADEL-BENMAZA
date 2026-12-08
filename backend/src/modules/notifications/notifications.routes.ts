import { Router, type RequestHandler } from 'express';
import type { MilevRepository } from '../../database/types.js';

export function createNotificationsRouter(deps: {
  repo: MilevRepository;
  requireAuth: RequestHandler;
  requireCsrf: RequestHandler;
}): Router {
  const router = Router();

  router.get('/', deps.requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const items = deps.repo.listNotifications
        ? await deps.repo.listNotifications(userId, 30)
        : [];
      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post('/read-all', deps.requireAuth, deps.requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const updatedCount = deps.repo.markAllNotificationsRead
        ? await deps.repo.markAllNotificationsRead(userId)
        : 0;
      res.status(200).json({ ok: true, updatedCount });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
