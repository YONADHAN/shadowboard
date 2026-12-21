import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { DatabaseConnection } from './connection.js';
import { TABLES } from './schema.js';

const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations/', import.meta.url));

export interface MigrationResult {
  applied: string[];
}

export function runMigrations(db: DatabaseConnection, migrationsDir: string = MIGRATIONS_DIR): MigrationResult {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ${TABLES.SCHEMA_MIGRATIONS} (
      name       TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    )
  `);

  const alreadyApplied = new Set(
    db
      .prepare(`SELECT name FROM ${TABLES.SCHEMA_MIGRATIONS}`)
      .all()
      .map((row) => (row as { name: string }).name),
  );

  const files = readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const recordMigration = db.prepare(`INSERT INTO ${TABLES.SCHEMA_MIGRATIONS} (name, applied_at) VALUES (?, ?)`);
  const applied: string[] = [];

  for (const file of files) {
    if (alreadyApplied.has(file)) {
      continue;
    }
    const sql = readFileSync(`${migrationsDir}${file}`, 'utf8');
    if (sql.trim().length === 0) {
      continue;
    }
    db.transaction(() => {
      db.exec(sql);
      recordMigration.run(file, Date.now());
    }).immediate();
    applied.push(file);
  }

  return { applied };
}

const isDirectRun = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isDirectRun) {
  const { env } = await import('../config/env.js');
  const { openDatabase, closeDatabase } = await import('./connection.js');
  const db = openDatabase(env.DATABASE_PATH);
  const result = runMigrations(db);
  closeDatabase();
  process.stdout.write(
    result.applied.length > 0 ? `Applied migrations: ${result.applied.join(', ')}\n` : 'Database is up to date\n',
  );
}
