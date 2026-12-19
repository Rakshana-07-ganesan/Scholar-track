'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

/**
 * Opens the SQLite database at dbPath, ensures parent directory exists,
 * enables WAL mode and foreign keys, and runs all SQL migrations in /migrations.
 */
function initDatabase(dbPath, migrationsDir = path.join(__dirname, '..', 'migrations')) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  // Track applied migrations so each SQL file runs exactly once
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const checkStmt = db.prepare('SELECT 1 FROM schema_migrations WHERE filename = ?');
  const markStmt = db.prepare('INSERT INTO schema_migrations (filename, applied_at) VALUES (?, ?)');

  const runMigration = db.transaction((filename, sql) => {
    db.exec(sql);
    markStmt.run(filename, new Date().toISOString());
  });

  for (const file of files) {
    const alreadyApplied = checkStmt.get(file);
    if (!alreadyApplied) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      runMigration(file, sql);
    }
  }

  return db;
}

module.exports = { initDatabase };
