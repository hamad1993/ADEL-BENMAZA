import 'dotenv/config';
import { createApp } from './backend/src/app.js';
import { loadConfig, resolveActiveStorageBackend } from './backend/src/config/env.js';
import { DevMemoryRepository } from './backend/src/database/devMemoryRepository.js';
import { getFirebaseFirestore } from './backend/src/database/firebaseAdmin.js';
import {
  createAdminFirestoreAdapter,
  FirestoreRepository,
} from './backend/src/database/firestoreRepository.js';
import { runMigrations } from './backend/src/database/migrations.js';
import { createPgPool, PostgresRepository } from './backend/src/database/postgresRepository.js';
import type { MilevRepository } from './backend/src/database/types.js';
import { logger } from './backend/src/utils/logger.js';

function resolvePort(nodeEnv: string): number {
  const portFlagIndex = process.argv.indexOf('--port');
  if (portFlagIndex !== -1 && process.argv[portFlagIndex + 1]) {
    const cliPort = Number(process.argv[portFlagIndex + 1]);
    if (Number.isInteger(cliPort) && cliPort > 0 && cliPort <= 65535) {
      return cliPort;
    }
  }
  if (nodeEnv === 'production' && process.env.PORT) {
    const envPort = Number(process.env.PORT);
    if (Number.isInteger(envPort) && envPort > 0 && envPort <= 65535) {
      return envPort;
    }
  }
  return 3000;
}

async function startServer(): Promise<void> {
  const port = resolvePort(process.env.NODE_ENV || 'development');
  const config = loadConfig({
    ...process.env,
    PORT: String(port),
  });
  const activeBackend = resolveActiveStorageBackend(config);

  let repo: MilevRepository;
  if (activeBackend === 'firestore') {
    const db = getFirebaseFirestore(config);
    const firestoreRepo = new FirestoreRepository(createAdminFirestoreAdapter(db));
    await firestoreRepo.seedSystemCommunityPosts();
    repo = firestoreRepo;
    logger.info('Connected to Firebase Cloud Firestore storage', {
      projectId: config.firebaseProjectId,
    });
  } else if (activeBackend === 'postgres' && config.databaseUrl) {
    const pool = createPgPool(config.databaseUrl);
    await runMigrations(pool);
    const pgRepo = new PostgresRepository(pool);
    await pgRepo.seedSystemCommunityPosts();
    repo = pgRepo;
    logger.info('Connected to PostgreSQL storage');
  } else {
    if (config.nodeEnv === 'production') {
      throw new Error(
        'Production database is not configured (Firebase Admin credentials or DATABASE_URL required).'
      );
    }
    repo = new DevMemoryRepository();
    logger.warn(
      'No Firebase Admin credentials or DATABASE_URL set — running with development-only in-memory repository (data resets on restart).'
    );
  }

  let viteMiddleware: import('express').RequestHandler | undefined;
  if (config.nodeEnv !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    viteMiddleware = vite.middlewares;
  }

  const app = createApp({
    config,
    repo,
    serveStaticDist: config.nodeEnv === 'production',
    extraMiddleware: viteMiddleware,
  });

  const server = app.listen(port, '0.0.0.0', () => {
    logger.info('MILEV full-stack server listening', {
      port,
      nodeEnv: config.nodeEnv,
      storage: repo.kind,
      telegramConfigured: Boolean(config.telegramBotToken),
    });
  });

  const shutdown = async (signal: string) => {
    logger.info('Shutting down MILEV server', { signal });
    server.close(async () => {
      if (repo.close) {
        await repo.close();
      }
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

startServer().catch((err) => {
  logger.error('Failed to start MILEV server', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
