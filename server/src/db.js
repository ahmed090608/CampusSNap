import Database from 'better-sqlite3';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const db = new Database(path.join(dataDir, 'campus.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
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
`);

// add columns for older DBs
try { db.exec("ALTER TABLE posts ADD COLUMN media_type TEXT NOT NULL DEFAULT 'image'"); } catch {}
try { db.exec("ALTER TABLE universities ADD COLUMN country TEXT DEFAULT ''"); } catch {}
db.exec("UPDATE universities SET country = 'Pakistan' WHERE country = ''");

// Seed universities if empty
const uniCount = db.prepare('SELECT COUNT(*) AS c FROM universities').get().c;
if (uniCount === 0) {
  const insert = db.prepare('INSERT INTO universities (name, city) VALUES (?, ?)');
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
  const tx = db.transaction(() => seed.forEach(u => insert.run(...u)));
  tx();
}

// merge duplicate universities — same name created with different/blank country
{
  const groups = db.prepare(`SELECT LOWER(name) AS n, MIN(id) AS keep, GROUP_CONCAT(id) AS ids
    FROM universities GROUP BY LOWER(name) HAVING COUNT(*) > 1`).all();
  for (const g of groups) {
    const dupes = g.ids.split(',').map(Number).filter(i => i !== g.keep);
    for (const d of dupes) {
      db.prepare('UPDATE users SET university_id = ? WHERE university_id = ?').run(g.keep, d);
      db.prepare('UPDATE posts SET university_id = ? WHERE university_id = ?').run(g.keep, d);
      db.prepare('DELETE FROM universities WHERE id = ?').run(d);
    }
  }
}

export const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
