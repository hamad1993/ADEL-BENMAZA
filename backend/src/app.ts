import express, { type Express } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AppConfig } from './config/env.js';
import { setFirebaseUserCustomClaims } from './database/firebaseAdmin.js';
import type { MilevRepository } from './database/types.js';
import { createCorsMiddleware } from './middleware/cors.js';
import { createErrorHandlerMiddleware } from './middleware/errorHandler.js';
import { createRateLimitMiddleware } from './middleware/rateLimit.js';
import { createRequireAdminMiddleware } from './middleware/requireAdmin.js';
import {
  createRequireAuthMiddleware,
  createRequireVerifiedEmailMiddleware,
  type FirebaseIdTokenVerifier,
} from './middleware/requireAuth.js';
import { createRequireCsrfMiddleware } from './middleware/requireCsrf.js';
import { createSecurityHeadersMiddleware } from './middleware/securityHeaders.js';
import { createActivityRouter } from './modules/activity/activity.routes.js';
import { createAdminRouter } from './modules/admin/admin.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createCommunityRouter } from './modules/community/community.routes.js';
import { createNotificationsRouter } from './modules/notifications/notifications.routes.js';
import { createPreferencesRouter } from './modules/preferences/preferences.routes.js';
import { createReferralsRouter } from './modules/referrals/referrals.routes.js';
import { createRewardsRouter } from './modules/rewards/rewards.routes.js';
import { createUsersRouter } from './modules/users/users.routes.js';
import { NotFoundError } from './utils/errors.js';

export interface CreateAppOptions {
  config: AppConfig;
  repo: MilevRepository;
  enableRateLimit?: boolean;
  serveStaticDist?: boolean;
  extraMiddleware?: express.RequestHandler;
  verifyIdToken?: FirebaseIdTokenVerifier;
}

export function createApp(options: CreateAppOptions): Express {
  const { config, repo } = options;
  const app = express();

  app.disable('x-powered-by');
  if (config.trustProxy) {
    app.set('trust proxy', 1);
  }

  app.use(createSecurityHeadersMiddleware(config));
  app.use(createCorsMiddleware(config));
  app.use(express.json({ limit: '32kb', strict: true }));

  const rateLimitEnabled = options.enableRateLimit ?? config.nodeEnv !== 'test';
  const globalLimiter = createRateLimitMiddleware({
    windowMs: 60_000,
    maxRequests: 120,
    keyPrefix: 'api',
    enabled: rateLimitEnabled,
  });
  const authLimiter = createRateLimitMiddleware({
    windowMs: 60_000,
    maxRequests: 25,
    keyPrefix: 'auth',
    enabled: rateLimitEnabled,
  });

  app.use('/api', globalLimiter);

  const requireAuth = createRequireAuthMiddleware(config, repo, {
    verifyIdToken: options.verifyIdToken,
  });
  const requireVerifiedEmail = createRequireVerifiedEmailMiddleware();
  const requireAdmin = createRequireAdminMiddleware();
  const requireCsrf = createRequireCsrfMiddleware(config);

  const hasFirebaseAdminConfig = Boolean(
    config.firebaseServiceAccountJson ||
      (config.firebaseClientEmail && config.firebasePrivateKey) ||
      config.firebaseUseAdc
  );

  app.get('/api/health', async (_req, res, next) => {
    try {
      const dbOk = await repo.healthCheck();
      const dbMeta =
        repo.kind === 'firestore'
          ? {
              connected: dbOk,
              type: 'firestore',
              provider: 'firebase-cloud-firestore',
              projectId: config.firebaseProjectId,
            }
          : repo.kind === 'postgres'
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

      res.status(dbOk ? 200 : 503).json({
        status: dbOk ? 'ok' : 'degraded',
        environment: config.nodeEnv,
        storage: repo.kind,
        database: dbMeta,
        authMode: 'firebase-auth',
        telegramConfigured: Boolean(config.telegramBotToken),
      });
    } catch (err) {
      next(err);
    }
  });

  app.use(
    '/api/auth',
    createAuthRouter({
      config,
      repo,
      requireAuth,
      requireVerifiedEmail,
      requireCsrf,
      authRateLimit: authLimiter,
    })
  );

  app.use('/api/users', createUsersRouter({ repo, requireAuth, requireVerifiedEmail, requireCsrf }));
  app.use('/api/users', createPreferencesRouter({ repo, requireAuth, requireCsrf }));
  app.use('/api/activity', createActivityRouter({ repo, requireAuth }));
  app.use('/api/rewards', createRewardsRouter({ repo, requireAuth, requireVerifiedEmail, requireCsrf }));
  app.use('/api/referrals', createReferralsRouter({ repo, requireAuth, requireVerifiedEmail, requireCsrf }));
  app.use('/api/notifications', createNotificationsRouter({ repo, requireAuth, requireCsrf }));
  app.use('/api/community', createCommunityRouter({ repo, requireAuth, requireVerifiedEmail, requireCsrf }));
  app.use(
    '/api/admin',
    createAdminRouter({
      repo,
      requireAuth,
      requireAdmin,
      requireCsrf,
      onRoleUpdated: hasFirebaseAdminConfig
        ? (firebaseUid, role) => setFirebaseUserCustomClaims(config, firebaseUid, role)
        : undefined,
    })
  );

  app.use('/api', (_req, _res, next) => {
    next(new NotFoundError('ENDPOINT_NOT_FOUND', 'API endpoint not found.'));
  });

  if (options.extraMiddleware) {
    app.use(options.extraMiddleware);
  } else if (options.serveStaticDist) {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const distDir = [
      path.resolve(currentDir, '../dist'),
      path.resolve(currentDir, '../../dist'),
      path.resolve(process.cwd(), 'dist'),
    ].find((candidate) => fs.existsSync(candidate));
    if (distDir) {
      app.use(express.static(distDir, { index: false }));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.use(createErrorHandlerMiddleware(config));

  return app;
}
