import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import * as sqliteVec from 'sqlite-vec';

export type DatabaseConnection = Database.Database;

let connection: DatabaseConnection | null = null;

export function openDatabase(databasePath: string): DatabaseConnection {
  if (connection) {
    connection.close();
  }

  const isMemory = databasePath === ':memory:';
  if (!isMemory) {
    mkdirSync(dirname(databasePath), { recursive: true });
  }

  const db = new Database(databasePath);
  sqliteVec.load(db);
  if (!isMemory) {
    db.pragma('journal_mode = WAL');
  }
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.pragma('synchronous = NORMAL');

  connection = db;
  return db;
}

export function getDatabase(): DatabaseConnection {
  if (!connection) {
    throw new Error('Database connection has not been opened');
  }
  return connection;
}

export function closeDatabase(): void {
  if (connection) {
    connection.close();
    connection = null;
  }
}

export function runInTransaction<T>(work: () => T): T {
  return getDatabase().transaction(work).immediate();
}
