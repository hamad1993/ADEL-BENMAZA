import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { MilevRepository } from '../../database/types.js';
import { validateBody } from '../../middleware/validate.js';
import { BadRequestError } from '../../utils/errors.js';

const createPostSchema = z
  .object({
    content: z.string().trim().min(1, 'Post content cannot be empty.').max(1000),
  })
  .strict();

const createCommentSchema = z
  .object({
    text: z.string().trim().min(1, 'Comment cannot be empty.').max(500),
  })
  .strict();

const uuidParamSchema = z.string().uuid();

export function createCommunityRouter(deps: {
  repo: MilevRepository;
  requireAuth: RequestHandler;
  requireVerifiedEmail?: RequestHandler;
  requireCsrf: RequestHandler;
}): Router {
  const router = Router();
  const verifiedEmailMiddleware: RequestHandler =
    deps.requireVerifiedEmail ?? ((_req, _res, next) => next());

  router.get('/posts', deps.requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const posts = await deps.repo.listCommunityPosts(userId, 30);
      res.status(200).json({ posts });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/posts',
    deps.requireAuth,
    verifiedEmailMiddleware,
    deps.requireCsrf,
    validateBody(createPostSchema),
    async (req, res, next) => {
      try {
        const userId = req.auth!.user.id;
        const { content } = req.body as z.infer<typeof createPostSchema>;
        const post = await deps.repo.createCommunityPost(userId, content);
        res.status(201).json({ post });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/posts/:postId/like',
    deps.requireAuth,
    verifiedEmailMiddleware,
    deps.requireCsrf,
    async (req, res, next) => {
      try {
        const parsedId = uuidParamSchema.safeParse(req.params.postId);
        if (!parsedId.success) {
          throw new BadRequestError('INVALID_POST_ID', 'Invalid post identifier.');
        }
        const userId = req.auth!.user.id;
        const result = await deps.repo.toggleCommunityPostLike(userId, parsedId.data);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/posts/:postId/comments',
    deps.requireAuth,
    verifiedEmailMiddleware,
    deps.requireCsrf,
    validateBody(createCommentSchema),
    async (req, res, next) => {
      try {
        const parsedId = uuidParamSchema.safeParse(req.params.postId);
        if (!parsedId.success) {
          throw new BadRequestError('INVALID_POST_ID', 'Invalid post identifier.');
        }
        const userId = req.auth!.user.id;
        const { text } = req.body as z.infer<typeof createCommentSchema>;
        const comment = await deps.repo.addCommunityPostComment(userId, parsedId.data, text);
        res.status(201).json({ comment });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

