import { loadMigrationFiles, validateMigrationSql } from './migrations.js';
async function main() {
    const migrations = await loadMigrationFiles();
    if (migrations.length === 0) {
        throw new Error('No SQL migration files found.');
    }
    const allErrors = [];
    for (const migration of migrations) {
        const errs = validateMigrationSql(migration);
        allErrors.push(...errs);
    }
    if (allErrors.length > 0) {
        console.error('Migration validation failed:\n' + allErrors.join('\n'));
        process.exit(1);
    }
    console.log(JSON.stringify({
        ok: true,
        validatedMigrations: migrations.map((m) => m.filename),
    }));
}
main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
});
