import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { logger } from '../utils/logger.js';
const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
function directoryHasSqlMigrations(dirPath) {
    try {
        if (!fsSync.existsSync(dirPath) || !fsSync.statSync(dirPath).isDirectory()) {
            return false;
        }
        return fsSync
            .readdirSync(dirPath)
            .some((name) => /^\d+_[a-z0-9_]+\.sql$/i.test(name));
    }
    catch {
        return false;
    }
}
export function resolveMigrationsDir(baseDir = CURRENT_DIR, cwd = process.cwd()) {
    const candidates = [
        path.resolve(baseDir, '../migrations'),
        path.resolve(baseDir, '../../migrations'),
        path.resolve(baseDir, '../../backend/migrations'),
        path.resolve(cwd, 'dist-server/migrations'),
        path.resolve(cwd, 'backend/migrations'),
    ];
    const found = candidates.find((candidate) => directoryHasSqlMigrations(candidate));
    return found ?? path.resolve(baseDir, '../../backend/migrations');
}
export const MIGRATIONS_DIR = resolveMigrationsDir();
export async function loadMigrationFiles(dir = MIGRATIONS_DIR) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const sqlFiles = entries
        .filter((entry) => entry.isFile() && /^\d+_[a-z0-9_]+\.sql$/i.test(entry.name))
        .map((entry) => entry.name)
        .sort();
    const migrations = [];
    for (const filename of sqlFiles) {
        const resolved = path.resolve(dir, filename);
        if (!resolved.startsWith(dir + path.sep)) {
            throw new Error(`Invalid migration path: ${filename}`);
        }
        const sql = await fs.readFile(resolved, 'utf8');
        migrations.push({ filename, sql });
    }
    return migrations;
}
export function validateMigrationSql(migration) {
    const errors = [];
    const trimmed = migration.sql.trim();
    if (!trimmed) {
        errors.push(`${migration.filename}: migration SQL is empty`);
        return errors;
    }
    // Ensure balanced parentheses outside single-quoted literals and comments
    let depth = 0;
    let inSingleQuote = false;
    let inLineComment = false;
    for (let i = 0; i < trimmed.length; i++) {
        const ch = trimmed[i];
        const next = trimmed[i + 1];
        if (inLineComment) {
            if (ch === '\n')
                inLineComment = false;
            continue;
        }
        if (!inSingleQuote && ch === '-' && next === '-') {
            inLineComment = true;
            i++;
            continue;
        }
        if (ch === "'") {
            if (inSingleQuote && next === "'") {
                i++;
                continue;
            }
            inSingleQuote = !inSingleQuote;
            continue;
        }
        if (!inSingleQuote) {
            if (ch === '(')
                depth++;
            if (ch === ')')
                depth--;
            if (depth < 0) {
                errors.push(`${migration.filename}: unmatched closing parenthesis`);
                break;
            }
        }
    }
    if (inSingleQuote) {
        errors.push(`${migration.filename}: unterminated string literal`);
    }
    if (depth !== 0) {
        errors.push(`${migration.filename}: unbalanced parentheses (depth=${depth})`);
    }
    if (migration.filename === '001_initial_schema.sql') {
        const requiredTables = [
            'users',
            'user_preferences',
            'user_sessions',
            'activity_events',
            'reward_progress',
            'community_posts',
            'community_post_likes',
            'community_post_comments',
        ];
        for (const table of requiredTables) {
            if (!new RegExp(`CREATE\\s+TABLE\\s+IF\\s+NOT\\s+EXISTS\\s+${table}\\b`, 'i').test(trimmed)) {
                errors.push(`${migration.filename}: missing table definition for ${table}`);
            }
        }
        if (/\bpassword_hash\b|\bprivate_key\b|\bseed_phrase\b|\bmnemonic\b/i.test(trimmed)) {
            errors.push(`${migration.filename}: forbidden credential or key column detected`);
        }
    }
    return errors;
}
export async function getMigrationStatus(pool) {
    const migrations = await loadMigrationFiles();
    const allMigrations = migrations.map((m) => m.filename);
    await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
    const appliedRes = await pool.query('SELECT filename, applied_at FROM schema_migrations ORDER BY filename ASC');
    const applied = appliedRes.rows.map((r) => ({
        filename: String(r.filename),
        appliedAt: new Date(r.applied_at).toISOString(),
    }));
    const appliedSet = new Set(applied.map((a) => a.filename));
    const pending = allMigrations.filter((name) => !appliedSet.has(name));
    return {
        applied,
        pending,
        allMigrations,
    };
}
export async function runMigrations(pool) {
    const migrations = await loadMigrationFiles();
    for (const m of migrations) {
        const validationErrors = validateMigrationSql(m);
        if (validationErrors.length > 0) {
            throw new Error(`Migration validation failed: ${validationErrors.join('; ')}`);
        }
    }
    await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
    const appliedRes = await pool.query('SELECT filename FROM schema_migrations ORDER BY filename ASC');
    const appliedSet = new Set(appliedRes.rows.map((r) => r.filename));
    const newlyApplied = [];
    for (const migration of migrations) {
        if (appliedSet.has(migration.filename)) {
            continue;
        }
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query('SELECT pg_advisory_xact_lock(7741002)');
            const checkApplied = await client.query('SELECT filename FROM schema_migrations WHERE filename = $1', [migration.filename]);
            if ((checkApplied.rowCount ?? 0) === 0) {
                await client.query(migration.sql);
                await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [
                    migration.filename,
                ]);
                newlyApplied.push(migration.filename);
                logger.info('Applied database migration', { filename: migration.filename });
            }
            await client.query('COMMIT');
        }
        catch (err) {
            await client.query('ROLLBACK');
            throw err;
        }
        finally {
            client.release();
        }
    }
    return newlyApplied;
}
