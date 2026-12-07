import 'dotenv/config';
import { getMigrationStatus, loadMigrationFiles, runMigrations, validateMigrationSql, } from './migrations.js';
import { createPgPool, PostgresRepository } from './postgresRepository.js';
async function main() {
    const command = process.argv[2] || 'status';
    if (command === 'validate') {
        const migrations = await loadMigrationFiles();
        const errors = migrations.flatMap((m) => validateMigrationSql(m));
        if (errors.length > 0) {
            console.error(JSON.stringify({ ok: false, errors }));
            process.exit(1);
        }
        console.log(JSON.stringify({ ok: true, validated: migrations.map((m) => m.filename) }));
        return;
    }
    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (!databaseUrl) {
        console.error(JSON.stringify({
            ok: false,
            error: 'DATABASE_URL environment variable is required to inspect or run PostgreSQL migrations.',
        }));
        process.exit(1);
    }
    const pool = createPgPool(databaseUrl);
    try {
        if (command === 'up') {
            const applied = await runMigrations(pool);
            const repo = new PostgresRepository(pool);
            await repo.seedSystemCommunityPosts();
            const status = await getMigrationStatus(pool);
            console.log(JSON.stringify({ ok: true, newlyApplied: applied, status }));
            return;
        }
        if (command === 'status') {
            const status = await getMigrationStatus(pool);
            console.log(JSON.stringify({ ok: true, status }));
            return;
        }
        console.error(JSON.stringify({ ok: false, error: `Unknown command: ${command}` }));
        process.exit(1);
    }
    finally {
        await pool.end();
    }
}
main().catch((err) => {
    const rawMessage = err instanceof Error ? err.message : String(err);
    const safeMessage = rawMessage.replace(/([a-z][a-z0-9+.-]*:\/\/[^:\s/]+:)([^@\s]+)(@)/gi, '$1[REDACTED]$3');
    console.error(JSON.stringify({ ok: false, error: safeMessage }));
    process.exit(1);
});
