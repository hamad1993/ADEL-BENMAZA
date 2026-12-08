import { getServerlessRuntime } from './_lib/firebase.js';
import {
  applyCorsAndPreflight,
  applySecurityHeaders,
  sendError,
  sendJson,
  type ServerlessRequest,
  type ServerlessResponse,
} from './_lib/http.js';
import { MethodNotAllowedError } from '../backend/src/utils/errors.js';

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

    const dbOk = await runtime.repo.healthCheck();
    const dbMeta =
      runtime.repo.kind === 'firestore'
        ? {
            connected: dbOk,
            type: 'firestore',
            provider: 'firebase-cloud-firestore',
            projectId: runtime.config.firebaseProjectId,
          }
        : runtime.repo.kind === 'postgres'
          ? {
              connected: dbOk,
              type: 'postgresql',
              provider: 'neon-compatible-pg',
            }
          : {
              connected: dbOk,
              type: 'memory-dev-fallback',
              provider: 'in-memory',
            };

    sendJson(res, dbOk ? 200 : 503, {
      status: dbOk ? 'ok' : 'degraded',
      environment: runtime.config.nodeEnv,
      storage: runtime.repo.kind,
      database: dbMeta,
      authMode: 'firebase-auth',
      telegramConfigured: Boolean(runtime.config.telegramBotToken),
    });
  } catch (err) {
    sendError(req, res, err);
  }
}
