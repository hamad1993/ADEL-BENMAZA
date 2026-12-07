import 'dotenv/config';
import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { DevMemoryRepository } from './database/devMemoryRepository.js';
import { runMigrations } from './database/migrations.js';
import { createPgPool, PostgresRepository } from './database/postgresRepository.js';
import { logger } from './utils/logger.js';
async function bootstrap() {
    const config = loadConfig();
    let repo;
    if (config.databaseUrl) {
        const pool = createPgPool(config.databaseUrl);
        await runMigrations(pool);
        const pgRepo = new PostgresRepository(pool);
        await pgRepo.seedSystemCommunityPosts();
        repo = pgRepo;
        logger.info('Connected to PostgreSQL storage');
    }
    else {
        if (config.nodeEnv === 'production') {
            throw new Error('DATABASE_URL is required in production mode.');
        }
        repo = new DevMemoryRepository();
        logger.warn('DATABASE_URL not set — running with development-only in-memory repository (data resets on restart).');
    }
    const app = createApp({
        config,
        repo,
        serveStaticDist: config.nodeEnv === 'production',
    });
    const server = app.listen(config.port, '0.0.0.0', () => {
        logger.info('MILEV backend server listening', {
            port: config.port,
            nodeEnv: config.nodeEnv,
            storage: repo.kind,
            telegramConfigured: Boolean(config.telegramBotToken),
        });
    });
    const shutdown = async (signal) => {
        logger.info('Shutting down MILEV backend server', { signal });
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
bootstrap().catch((err) => {
    logger.error('Failed to start MILEV backend server', {
        error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
});
