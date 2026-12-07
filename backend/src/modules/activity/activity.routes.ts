import { Router, type RequestHandler } from 'express';
import type { MilevRepository } from '../../database/types.js';

export function createActivityRouter(deps: {
  repo: MilevRepository;
  requireAuth: RequestHandler;
}): Router {
  const router = Router();

  router.get('/', deps.requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const rawLimit = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 50;
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(1, rawLimit), 100) : 50;

      const items = await deps.repo.listActivityForUser(userId, limit);
      res.status(200).json({
        items,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
