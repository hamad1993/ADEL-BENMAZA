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
  readJsonBody,
  sendError,
  sendJson,
  type ServerlessRequest,
  type ServerlessResponse,
} from '../_lib/http.js';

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

    const segments = getRouteSegments(req, '/api/community');

    if (segments.length === 1 && segments[0] === 'posts') {
      if (req.method === 'GET') {
        const auth = await authenticateServerlessRequest(req, runtime);
        const posts = await runtime.repo.listCommunityPosts(auth.user.id, 30);
        sendJson(res, 200, { posts });
        return;
      }

      if (req.method === 'POST') {
        const auth = await authenticateServerlessRequest(req, runtime);
        assertVerifiedEmail(auth);
        assertCookieCsrfIfApplicable(req, auth, runtime.config.sessionSecret);
        const { content } = await readJsonBody(req, createPostSchema);
        const post = await runtime.repo.createCommunityPost(auth.user.id, content);
        sendJson(res, 201, { post });
        return;
      }

      throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
    }

    if (segments.length === 3 && segments[0] === 'posts' && segments[2] === 'like') {
      if (req.method !== 'POST') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      assertVerifiedEmail(auth);
      assertCookieCsrfIfApplicable(req, auth, runtime.config.sessionSecret);

      const parsedId = uuidParamSchema.safeParse(segments[1]);
      if (!parsedId.success) {
        throw new BadRequestError('INVALID_POST_ID', 'Invalid post identifier.');
      }

      const result = await runtime.repo.toggleCommunityPostLike(auth.user.id, parsedId.data);
      sendJson(res, 200, result);
      return;
    }

    if (segments.length === 3 && segments[0] === 'posts' && segments[2] === 'comments') {
      if (req.method !== 'POST') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      assertVerifiedEmail(auth);
      assertCookieCsrfIfApplicable(req, auth, runtime.config.sessionSecret);

      const parsedId = uuidParamSchema.safeParse(segments[1]);
      if (!parsedId.success) {
        throw new BadRequestError('INVALID_POST_ID', 'Invalid post identifier.');
      }

      const { text } = await readJsonBody(req, createCommentSchema);
      const comment = await runtime.repo.addCommunityPostComment(
        auth.user.id,
        parsedId.data,
        text
      );
      sendJson(res, 201, { comment });
      return;
    }

    throw new NotFoundError('ENDPOINT_NOT_FOUND', 'Community endpoint not found.');
  } catch (err) {
    sendError(req, res, err);
  }
}
