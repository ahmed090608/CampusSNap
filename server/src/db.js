import { createClient } from '@libsql/client';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

// DATABASE_URL: file:<path> for local dev (default) or libsql://<db>.turso.io for Turso
// TURSO_AUTH_TOKEN: required when using a remote libsql:// URL
export const client = createClient({
  url: process.env.DATABASE_URL || `file:${path.join(dataDir, 'campus.db')}`,
  authToken: process.env.TURSO_AUTH_TOKEN || undefined,
});

const exec = (sql, args = []) => client.execute({ sql, args });

export const all = async (sql, ...args) => (await exec(sql, args)).rows;
export const get = async (sql, ...args) => (await exec(sql, args)).rows[0];
export const run = async (sql, ...args) => {
  const r = await exec(sql, args);
  return { lastInsertRowid: Number(r.lastInsertRowid || 0), changes: Number(r.rowsAffected || 0) };
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS universities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  city TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  university_id INTEGER NOT NULL REFERENCES universities(id),
  avatar TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  university_id INTEGER NOT NULL REFERENCES universities(id),
  image_path TEXT NOT NULL,
  thumbnail_path TEXT DEFAULT '',
  media_type TEXT NOT NULL DEFAULT 'image',
  caption TEXT DEFAULT '',
  filter TEXT DEFAULT 'none',
  text_overlay TEXT DEFAULT '',
  overlay_style TEXT DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_posts_feed ON posts(university_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_posts_author ON posts(author_id);

CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id);

CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS conversation_members (
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_members_user ON conversation_members(user_id);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  image_path TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, id);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  text TEXT NOT NULL,
  post_id INTEGER DEFAULT NULL,
  chat_id INTEGER DEFAULT NULL,
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read, id);

CREATE TABLE IF NOT EXISTS likes (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_likes_post ON likes(post_id);

CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(post_id, reporter_id)
);
CREATE INDEX IF NOT EXISTS idx_reports_post ON reports(post_id);
`;

export async function initDb() {
  await client.executeMultiple(SCHEMA);

  // add columns for older DBs
  for (const sql of [
    "ALTER TABLE posts ADD COLUMN media_type TEXT NOT NULL DEFAULT 'image'",
    "ALTER TABLE universities ADD COLUMN country TEXT DEFAULT ''",
  ]) {
    try { await exec(sql); } catch {}
  }
  // seed universities if empty
  const uniCount = (await get('SELECT COUNT(*) AS c FROM universities')).c;
  if (uniCount === 0) {
    const seed = [
      ['FAST NUCES Karachi', 'Karachi'],
      ['NUST Islamabad', 'Islamabad'],
      ['LUMS Lahore', 'Lahore'],
      ['IBA Karachi', 'Karachi'],
      ['UET Lahore', 'Lahore'],
      ['Quaid-e-Azam University', 'Islamabad'],
      ['COMSATS Lahore', 'Lahore'],
      ['Aga Khan University', 'Karachi'],
    ];
    for (const u of seed) await run('INSERT INTO universities (name, city, country) VALUES (?, ?, ?)', u[0], u[1], 'Pakistan');
  }
  // backfill country for legacy seed rows (they have a city; world-list unis don't)
  await exec("UPDATE universities SET country = 'Pakistan' WHERE country = '' AND city != ''");

  // merge duplicate universities — same name created with different/blank country
  const groups = await all(`SELECT LOWER(name) AS n, MIN(id) AS keep, GROUP_CONCAT(id) AS ids
    FROM universities GROUP BY LOWER(name) HAVING COUNT(*) > 1`);
  for (const g of groups) {
    const dupes = g.ids.split(',').map(Number).filter(i => i !== g.keep);
    for (const d of dupes) {
      await run('UPDATE users SET university_id = ? WHERE university_id = ?', g.keep, d);
      await run('UPDATE posts SET university_id = ? WHERE university_id = ?', g.keep, d);
      await run('DELETE FROM universities WHERE id = ?', d);
    }
  }
}

export const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
