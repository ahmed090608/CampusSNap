import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import sharp from 'sharp';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { client, all, get, run, initDb, UPLOAD_DIR } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, '..', '..', 'client', 'dist');
const JWT_SECRET = process.env.JWT_SECRET
  || (process.env.NODE_ENV === 'production'
    ? (() => { throw new Error('JWT_SECRET env var is required in production'); })()
    : 'unimoment-dev-secret-change-me');
const PORT = process.env.PORT || 4000;
const POST_TTL_HOURS = 24;

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use('/uploads', express.static(UPLOAD_DIR, {
  setHeaders: (res) => res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'),
}));
app.use(express.static(DIST));

// ---------- worldwide university dataset (lazy-loaded ~10k entries) ----------
let WORLD_UNIS = null;
function worldUnis() {
  if (!WORLD_UNIS) {
    const file = path.join(__dirname, '..', 'universities_world.json');
    WORLD_UNIS = JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  return WORLD_UNIS;
}

// ---- official welcome post: auto-posted whenever a NEW university joins ----
const WELCOME_CAPTION = 'Welcome to UniMoment! This is your campus corner of the internet — snap what is happening, add filters or text, and share it with your uni. Posts vanish after 24 hours, so post it before it ghosts you.';
const WELCOME_TTL_HOURS = 24; // same rule as every post — vanish after 24h, auto-reposts next day
let welcomeAssets = null;

async function ensureWelcomeAssets() {
  if (welcomeAssets) return welcomeAssets;
  const W = 1080, H = 1350;
  const svg = `<svg width="${W}" height="${H}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0f172a"/><stop offset="1" stop-color="#1e3a8a"/>
    </linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#g)"/>
    <circle cx="540" cy="330" r="150" fill="none" stroke="#38bdf8" stroke-width="6" opacity="0.5"/>
    <circle cx="540" cy="330" r="105" fill="#38bdf8" opacity="0.9"/>
    <rect x="505" y="300" width="70" height="52" rx="10" fill="#0f172a"/>
    <circle cx="540" cy="326" r="17" fill="#38bdf8"/>
    <text x="540" y="620" font-family="Arial,sans-serif" font-size="92" font-weight="bold" fill="#fff" text-anchor="middle">UniMoment</text>
    <text x="540" y="700" font-family="Arial,sans-serif" font-size="38" fill="#93c5fd" text-anchor="middle">your campus, right now</text>
    <text x="540" y="1050" font-family="Arial,sans-serif" font-size="30" fill="#cbd5e1" text-anchor="middle">snap it · style it · share it</text>
    <text x="540" y="1100" font-family="Arial,sans-serif" font-size="26" fill="#64748b" text-anchor="middle">posts vanish after 24h — post it before it ghosts you</text>
  </svg>`;
  const tplDir = path.join(__dirname, '..', 'data');
  const img = path.join(tplDir, 'welcome_template.jpg');
  const th = path.join(tplDir, 'welcome_template-t.jpg');
  if (!fs.existsSync(img)) {
    await sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toFile(img);
    await sharp(img).resize({ width: 640, withoutEnlargement: true }).jpeg({ quality: 72 }).toFile(th);
  }
  welcomeAssets = { img, th };
  return welcomeAssets;
}

async function postWelcomeToUniversity(uniId) {
  try {
    const author = await get("SELECT id FROM users WHERE username = 'unimoment'");
    if (!author) return;
    // authoritative check right before insert — prevents duplicates from concurrent triggers
    const live = await get(`SELECT id FROM posts WHERE author_id = ? AND university_id = ?
      AND expires_at > datetime('now') ORDER BY id DESC LIMIT 1`, author.id, uniId);
    if (live) return;
    const assets = await ensureWelcomeAssets();
    // re-check after the async gap (another caller may have inserted meanwhile)
    const again = await get(`SELECT id FROM posts WHERE author_id = ? AND university_id = ?
      AND expires_at > datetime('now') LIMIT 1`, author.id, uniId);
    if (again) return;
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const img = path.join(UPLOAD_DIR, `welcome-${stamp}.jpg`);
    const th = path.join(UPLOAD_DIR, `welcome-${stamp}-t.jpg`);
    fs.copyFileSync(assets.img, img);
    fs.copyFileSync(assets.th, th);
    const expires = new Date(Date.now() + WELCOME_TTL_HOURS * 3600 * 1000)
      .toISOString().slice(0, 19).replace('T', ' ');
    await run(`INSERT INTO posts (author_id, university_id, image_path, thumbnail_path, caption, filter, expires_at)
      VALUES (?, ?, ?, ?, ?, 'none', ?)`,
      author.id, uniId, img, th, WELCOME_CAPTION, expires);
  } catch (e) {
    console.error('welcome post failed:', e.message);
  }
}

// find existing university row or create one (dedupes on name+country)
async function findOrCreateUniversity(name, country) {
  name = name.trim(); country = (country || '').trim();
  let row = await get('SELECT id FROM universities WHERE name = ? AND country = ?', name, country);
  if (!row) row = await get("SELECT id FROM universities WHERE name = ? AND country = ''", name);
  if (row) return { id: row.id, isNew: false };
  const info = await run('INSERT INTO universities (name, city, country) VALUES (?, ?, ?)', name, '', country);
  return { id: info.lastInsertRowid, isNew: true };
}

// ---------- helpers ----------
function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Not signed in.' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Session expired. Sign in again.' });
  }
}

async function postRow(r, meId) {
  const likeCount = (await get('SELECT COUNT(*) AS c FROM likes WHERE post_id = ?', r.id)).c;
  const likedByMe = meId ? !!(await get('SELECT 1 FROM likes WHERE post_id = ? AND user_id = ?', r.id, meId)) : false;
  return {
    id: r.id,
    imageUrl: `/uploads/${path.basename(r.image_path)}`,
    thumbnailUrl: r.thumbnail_path ? `/uploads/${path.basename(r.thumbnail_path)}` : null,
    mediaType: r.media_type || 'image',
    likeCount, likedByMe,
    caption: r.caption,
    filter: r.filter,
    textOverlay: r.text_overlay,
    overlayStyle: JSON.parse(r.overlay_style || '{}'),
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    author: { id: r.author_id, username: r.username, displayName: r.display_name },
    university: { id: r.university_id, name: r.university_name, country: r.university_country || '' },
  };
}
const postRows = async (rows, meId) => Promise.all(rows.map(r => postRow(r, meId)));

const POST_SELECT = `
  SELECT p.*, u.username, u.display_name, un.name AS university_name, un.country AS university_country
  FROM posts p
  JOIN users u ON u.id = p.author_id
  JOIN universities un ON un.id = p.university_id`;

// ---------- auth ----------
app.post('/api/auth/signup', async (req, res) => {
  const { username, displayName, password, universityId, uniName, uniCountry } = req.body || {};
  if (!username || !displayName || !password) return res.status(400).json({ error: 'All fields are required.' });
  if (username.length < 3 || password.length < 6) return res.status(400).json({ error: 'Username ≥3 chars, password ≥6 chars.' });

  // resolve university: explicit id (legacy) or name+country (worldwide search)
  let uniId = null, newUni = false;
  if (universityId) {
    const uni = await get('SELECT id FROM universities WHERE id = ?', universityId);
    if (uni) uniId = uni.id;
  }
  if (!uniId && uniName) {
    const r = await findOrCreateUniversity(uniName, uniCountry);
    uniId = r.id; newUni = r.isNew;
  }
  if (!uniId) return res.status(400).json({ error: 'Pick your university.' });
  const exists = await get('SELECT id FROM users WHERE username = ?', username);
  if (exists) return res.status(409).json({ error: 'Username already taken.' });

  const hash = bcrypt.hashSync(password, 10);
  const info = await run(
    'INSERT INTO users (username, display_name, password_hash, university_id) VALUES (?, ?, ?, ?)',
    username, displayName, hash, uniId);

  const user = { id: info.lastInsertRowid, username, displayName, universityId: uniId };
  // brand-new campus? seed its feed with the official welcome post
  if (newUni) postWelcomeToUniversity(uniId);
  res.status(201).json({ token: jwt.sign(user, JWT_SECRET, { expiresIn: '30d' }), user });
});

app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body || {};
  const row = await get('SELECT * FROM users WHERE username = ?', username);
  if (!row || !bcrypt.compareSync(password || '', row.password_hash))
    return res.status(401).json({ error: 'Wrong username or password.' });
  const user = { id: row.id, username: row.username, displayName: row.display_name, universityId: row.university_id };
  res.json({ token: jwt.sign(user, JWT_SECRET, { expiresIn: '30d' }), user });
});

app.get('/api/me', auth, async (req, res) => {
  const row = await get(`
    SELECT u.id, u.username, u.display_name, u.university_id, un.name AS university_name, un.country AS university_country
    FROM users u JOIN universities un ON un.id = u.university_id WHERE u.id = ?`, req.user.id);
  res.json({ user: row ? {
    id: row.id, username: row.username, displayName: row.display_name,
    universityId: row.university_id, universityName: row.university_name, universityCountry: row.university_country,
  } : null });
});

// ---------- universities ----------
app.get('/api/universities', async (req, res) => {
  res.json(await all('SELECT id, name, city, country FROM universities ORDER BY name'));
});

// worldwide university autocomplete — searches the 10k dataset + local unis
app.get('/api/university-search', async (req, res) => {
  const q = (req.query.q || '').trim().toLowerCase();
  if (q.length < 2) return res.json({ results: [] });

  const scored = [];
  const seen = new Set();
  const add = (name, country) => {
    const key = name.toLowerCase() + '|' + (country || '').toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    scored.push({ name, country: country || '' });
  };

  // local universities already on UniMoment (in use = own feed)
  for (const u of await all('SELECT name, country FROM universities')) {
    const n = u.name.toLowerCase();
    if (n.includes(q)) add(u.name, u.country);
  }
  // worldwide dataset — rank: name starts with > name includes > country includes
  for (const u of worldUnis()) {
    const n = u.n.toLowerCase(), c = (u.c || '').toLowerCase();
    if (n.startsWith(q)) add(u.n, u.c);
    else if (n.includes(q) || c.includes(q)) add(u.n, u.c);
  }

  // rank: exact/prefix matches first, alphabetical within
  scored.sort((a, b) => {
    const an = a.name.toLowerCase(), bn = b.name.toLowerCase();
    const ap = an.startsWith(q) ? 0 : 1, bp = bn.startsWith(q) ? 0 : 1;
    return ap - bp || an.localeCompare(bn);
  });
  res.json({ results: scored.slice(0, 10) });
});

// ---------- image pipeline: buffer -> resized JPEG (+ thumbnail for posts) ----------
const VIDEO_MIME = /^video\/(mp4|webm|quicktime|x-m4v)/;
const VIDEO_EXT = { 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov', 'video/x-m4v': '.mp4' };

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 60 * 1024 * 1024 }, // 60MB — videos need headroom
  fileFilter: (req, file, cb) => {
    const isImg = /\.(jpg|jpeg|png|webp)$/i.test(file.originalname) || /^image\//.test(file.mimetype);
    const isVid = VIDEO_MIME.test(file.mimetype) || /\.(mp4|webm|mov|m4v)$/i.test(file.originalname);
    cb(isImg || isVid ? null : new Error('Only JPG/PNG/WEBP images or MP4/WEBM videos.'), isImg || isVid);
  },
});

async function saveImage(buffer, { maxDim = 1600, quality = 82, thumb = false } = {}) {
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const fullPath = path.join(UPLOAD_DIR, name);
  const img = sharp(buffer).rotate().resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true });
  await img.jpeg({ quality, mozjpeg: true }).toFile(fullPath);
  let thumbPath = '';
  if (thumb) {
    const tName = name.replace('.jpg', '-t.jpg');
    thumbPath = path.join(UPLOAD_DIR, tName);
    await sharp(buffer).rotate().resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 72, mozjpeg: true }).toFile(thumbPath);
  }
  return { path: fullPath, thumbPath };
}

async function expireOldPosts() {
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const olds = await all('SELECT id, image_path, thumbnail_path FROM posts WHERE expires_at <= ?', now);
  for (const p of olds) {
    for (const f of [p.image_path, p.thumbnail_path]) {
      if (f) { try { fs.unlinkSync(f); } catch {} }
    }
    await run('DELETE FROM posts WHERE id = ?', p.id);
  }
  return olds.length;
}

function saveVideo(buffer, mimetype) {
  const ext = VIDEO_EXT[mimetype] || '.mp4';
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
  const p = path.join(UPLOAD_DIR, name);
  fs.writeFileSync(p, buffer);
  return p;
}

app.post('/api/posts', auth, upload.fields([{ name: 'image', maxCount: 1 }, { name: 'thumb', maxCount: 1 }]), async (req, res) => {
  const file = req.files?.image?.[0];
  const thumbFile = req.files?.thumb?.[0];
  if (!file) return res.status(400).json({ error: 'Media is required.' });
  const isVideo = VIDEO_MIME.test(file.mimetype);
  let imagePath, thumbPath = '', mediaType = 'image';
  if (isVideo) {
    imagePath = saveVideo(file.buffer, file.mimetype);
    mediaType = 'video';
    // client-supplied frame grab -> proper thumbnail for feeds
    if (thumbFile) {
      try {
        const t = await saveImage(thumbFile.buffer, { maxDim: 640, quality: 75 });
        thumbPath = t.path;
      } catch {}
    }
  } else {
    try {
      const saved = await saveImage(file.buffer, { thumb: true });
      imagePath = saved.path; thumbPath = saved.thumbPath;
    } catch {
      return res.status(400).json({ error: 'Could not process that image.' });
    }
  }
  const caption = (req.body.caption || '').slice(0, 500);
  const filter = ['none', 'bw', 'warm', 'cool', 'vivid', 'fade'].includes(req.body.filter) ? req.body.filter : 'none';
  const textOverlay = isVideo ? '' : (req.body.textOverlay || '').slice(0, 200);
  let overlayStyle = {};
  try { overlayStyle = JSON.parse(req.body.overlayStyle || '{}'); } catch {}

  const expires = new Date(Date.now() + POST_TTL_HOURS * 3600 * 1000)
    .toISOString().slice(0, 19).replace('T', ' ');

  const me = await get('SELECT university_id FROM users WHERE id = ?', req.user.id);
  const info = await run(`
    INSERT INTO posts (author_id, university_id, image_path, thumbnail_path, media_type, caption, filter, text_overlay, overlay_style, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    req.user.id, me.university_id, imagePath, thumbPath, mediaType, caption, filter, textOverlay,
    JSON.stringify(overlayStyle), expires);

  // notify everyone else at the same university: "X posted on your campus"
  const uniName = (await get('SELECT name FROM universities WHERE id = ?', me.university_id)).name;
  const poster = await get('SELECT display_name FROM users WHERE id = ?', req.user.id);
  const mates = await all('SELECT id FROM users WHERE university_id = ? AND id != ?', me.university_id, req.user.id);
  for (const m of mates) {
    await run(`INSERT INTO notifications (user_id, actor_id, type, text, post_id)
      VALUES (?, ?, 'post', ?, ?)`,
      m.id, req.user.id, `${poster.display_name} posted at ${uniName}`, info.lastInsertRowid);
  }

  res.status(201).json({ post: await postRow(await get(POST_SELECT + ' WHERE p.id = ?', info.lastInsertRowid), req.user.id) });
});

// GET /api/feed?scope=own|other|all&before=<postId>
// keyset pagination (id cursor) — immune to duplicates when new posts arrive mid-scroll
app.get('/api/feed', auth, async (req, res) => {
  await expireOldPosts();
  const scope = req.query.scope || 'own';
  const me = await get('SELECT university_id FROM users WHERE id = ?', req.user.id);
  const before = parseInt(req.query.before) || 0;
  const officialId = (await get("SELECT id FROM users WHERE username = 'unimoment'"))?.id;
  let where = "WHERE p.expires_at > datetime('now')";
  const args = [];
  if (scope === 'own') { where += ' AND p.university_id = ?'; args.push(me.university_id); }
  else if (scope === 'other') {
    where += ' AND p.university_id != ?'; args.push(me.university_id);
    if (officialId) { where += ' AND p.author_id != ?'; args.push(officialId); } // welcomes stay on home turf
  } else if (officialId) { where += ' AND p.author_id != ?'; args.push(officialId); }
  if (before) { where += ' AND p.id < ?'; args.push(before); }
  const limit = Math.min(parseInt(req.query.limit) || 50, 100);

  const rows = await all(`${POST_SELECT} ${where} ORDER BY p.id DESC LIMIT ?`, ...args, limit);
  res.json({ posts: await postRows(rows, req.user.id), scope });
});

// edit own post: caption, text overlay, filter
app.patch('/api/posts/:id', auth, async (req, res) => {
  const post = await get('SELECT * FROM posts WHERE id = ? AND expires_at > datetime(\'now\')', req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found or expired.' });
  if (post.author_id !== req.user.id) return res.status(403).json({ error: 'Only the author can edit this post.' });
  const caption = req.body.caption !== undefined ? String(req.body.caption).slice(0, 500) : post.caption;
  const textOverlay = req.body.textOverlay !== undefined ? String(req.body.textOverlay).slice(0, 200) : post.text_overlay;
  const filter = ['none', 'bw', 'warm', 'cool', 'vivid', 'fade'].includes(req.body.filter) ? req.body.filter : post.filter;
  let overlayStyle = post.overlay_style;
  if (req.body.overlayStyle !== undefined) {
    try { overlayStyle = JSON.stringify(JSON.parse(req.body.overlayStyle)); } catch {}
  }
  await run('UPDATE posts SET caption = ?, text_overlay = ?, filter = ?, overlay_style = ? WHERE id = ?',
    caption, textOverlay, filter, overlayStyle, post.id);
  res.json({ post: await postRow(await get(POST_SELECT + ' WHERE p.id = ?', post.id), req.user.id) });
});

// report a post — 10 reports auto-removes it
const REPORT_LIMIT = 10;
app.post('/api/posts/:id/report', auth, async (req, res) => {
  const post = await get('SELECT * FROM posts WHERE id = ? AND expires_at > datetime(\'now\')', req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found or expired.' });
  if (post.author_id === req.user.id) return res.status(400).json({ error: 'You cannot report your own post.' });
  const reason = String(req.body.reason || '').slice(0, 200);
  try {
    await run('INSERT INTO reports (post_id, reporter_id, reason) VALUES (?, ?, ?)',
      post.id, req.user.id, reason);
  } catch {
    return res.status(409).json({ error: 'You already reported this post.' });
  }
  const count = (await get('SELECT COUNT(*) AS c FROM reports WHERE post_id = ?', post.id)).c;
  let removed = false;
  if (count >= REPORT_LIMIT) {
    for (const f of [post.image_path, post.thumbnail_path]) { if (f) { try { fs.unlinkSync(f); } catch {} } }
    await run('DELETE FROM posts WHERE id = ?', post.id);
    const author = await get('SELECT display_name FROM users WHERE id = ?', post.author_id);
    await run(`INSERT INTO notifications (user_id, actor_id, type, text)
      VALUES (?, ?, 'moderation', ?)`, post.author_id, req.user.id,
      `Your post was removed — it received too many reports (${count}).`);
    removed = true;
  }
  res.json({ ok: true, reports: count, removed });
});

// like / unlike a post (toggle)
app.post('/api/posts/:id/like', auth, async (req, res) => {
  const post = await get("SELECT id, author_id FROM posts WHERE id = ? AND expires_at > datetime('now')", req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found or expired.' });
  const existing = await get('SELECT 1 FROM likes WHERE post_id = ? AND user_id = ?', post.id, req.user.id);
  let liked;
  if (existing) {
    await run('DELETE FROM likes WHERE post_id = ? AND user_id = ?', post.id, req.user.id);
    liked = false;
  } else {
    await run('INSERT INTO likes (post_id, user_id) VALUES (?, ?)', post.id, req.user.id);
    liked = true;
    if (post.author_id !== req.user.id) {
      const actor = await get('SELECT display_name FROM users WHERE id = ?', req.user.id);
      await run(`INSERT INTO notifications (user_id, actor_id, type, text, post_id)
        VALUES (?, ?, 'like', ?, ?)`, post.author_id, req.user.id,
        `${actor.display_name} liked your post`, post.id);
    }
  }
  const likeCount = (await get('SELECT COUNT(*) AS c FROM likes WHERE post_id = ?', post.id)).c;
  res.json({ liked, likeCount });
});

app.delete('/api/posts/:id', auth, async (req, res) => {
  const post = await get('SELECT * FROM posts WHERE id = ?', req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found.' });
  if (post.author_id !== req.user.id && req.user.id !== 1)
    return res.status(403).json({ error: 'Not your post.' });
  for (const f of [post.image_path, post.thumbnail_path]) { if (f) { try { fs.unlinkSync(f); } catch {} } }
  await run('DELETE FROM posts WHERE id = ?', post.id);
  res.json({ ok: true });
});

// ---------- post detail + comments ----------
function commentRow(r) {
  return {
    id: r.id, text: r.text, createdAt: r.created_at,
    author: { id: r.author_id, username: r.username, displayName: r.display_name },
  };
}
const COMMENT_SELECT = `
  SELECT c.*, u.username, u.display_name FROM comments c
  JOIN users u ON u.id = c.author_id`;

app.get('/api/posts/:id', auth, async (req, res) => {
  const row = await get(POST_SELECT + ' WHERE p.id = ? AND p.expires_at > datetime(\'now\')', req.params.id);
  if (!row) return res.status(404).json({ error: 'Post not found or expired.' });
  res.json({ post: await postRow(row, req.user.id) });
});

app.get('/api/posts/:id/comments', auth, async (req, res) => {
  const rows = await all(COMMENT_SELECT + ' WHERE c.post_id = ? ORDER BY c.id ASC', req.params.id);
  res.json({ comments: rows.map(commentRow) });
});

app.post('/api/posts/:id/comments', auth, async (req, res) => {
  const text = (req.body.text || '').trim().slice(0, 500);
  if (!text) return res.status(400).json({ error: 'Comment cannot be empty.' });
  const post = await get("SELECT id FROM posts WHERE id = ? AND expires_at > datetime('now')", req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found or expired.' });
  const info = await run('INSERT INTO comments (post_id, author_id, text) VALUES (?, ?, ?)',
    post.id, req.user.id, text);
  // notify the post author (not yourself)
  const postAuthor = await get('SELECT author_id FROM posts WHERE id = ?', post.id);
  if (postAuthor && postAuthor.author_id !== req.user.id) {
    const actor = await get('SELECT display_name FROM users WHERE id = ?', req.user.id);
    await run(`INSERT INTO notifications (user_id, actor_id, type, text, post_id)
      VALUES (?, ?, 'comment', ?, ?)`, postAuthor.author_id, req.user.id,
      `${actor.display_name} replied to your post: “${text.slice(0, 60)}”`, post.id);
  }
  const row = await get(COMMENT_SELECT + ' WHERE c.id = ?', info.lastInsertRowid);
  res.status(201).json({ comment: commentRow(row) });
});

// ---------- user search + public profile ----------
app.get('/api/search', auth, async (req, res) => {
  const q = `%${(req.query.q || '').toLowerCase()}%`;
  const people = await all(`
    SELECT u.id, u.username, u.display_name, un.name AS university_name
    FROM users u JOIN universities un ON un.id = u.university_id
    WHERE lower(u.username) LIKE ? OR lower(u.display_name) LIKE ? LIMIT 20`, q, q);
  const posts = await all(POST_SELECT + `
    WHERE p.expires_at > datetime('now')
      AND (lower(u.username) LIKE ? OR lower(u.display_name) LIKE ? OR lower(p.caption) LIKE ?)
    ORDER BY p.created_at DESC LIMIT 20`, q, q, q);
  res.json({
    people: people.map(p => ({ id: p.id, username: p.username, displayName: p.display_name, universityName: p.university_name })),
    posts: await postRows(posts, req.user.id),
  });
});

app.get('/api/users/:id', auth, async (req, res) => {
  const row = await get(`
    SELECT u.id, u.username, u.display_name, u.university_id, un.name AS university_name, un.country AS university_country
    FROM users u JOIN universities un ON un.id = u.university_id WHERE u.id = ?`, req.params.id);
  if (!row) return res.status(404).json({ error: 'User not found.' });
  res.json({ user: { id: row.id, username: row.username, displayName: row.display_name, universityId: row.university_id, universityName: row.university_name, universityCountry: row.university_country } });
});

app.get('/api/users/:id/posts', auth, async (req, res) => {
  const rows = await all(POST_SELECT + `
    WHERE p.author_id = ? AND p.expires_at > datetime('now')
    ORDER BY p.created_at DESC LIMIT 50`, req.params.id);
  res.json({ posts: await postRows(rows, req.user.id) });
});

app.patch('/api/me', auth, async (req, res) => {
  const displayName = (req.body.displayName || '').trim().slice(0, 50);
  if (!displayName) return res.status(400).json({ error: 'Display name cannot be empty.' });
  await run('UPDATE users SET display_name = ? WHERE id = ?', displayName, req.user.id);
  res.json({ ok: true, displayName });
});

// delete own account — cascades posts/comments/messages/notifications, removes files
app.delete('/api/me', auth, async (req, res) => {
  const uid = req.user.id;
  const uname = (await get('SELECT username FROM users WHERE id = ?', uid))?.username;
  if (uname === 'unimoment') return res.status(403).json({ error: 'The official account cannot be deleted.' });
  const files = (await all('SELECT image_path, thumbnail_path FROM posts WHERE author_id = ?', uid))
    .flatMap(p => [p.image_path, p.thumbnail_path].filter(Boolean));
  const msgFiles = (await all('SELECT image_path FROM messages WHERE sender_id = ? AND image_path != \'\'', uid))
    .map(m => m.image_path);
  await run('DELETE FROM users WHERE id = ?', uid); // FK cascades the rest
  for (const f of [...files, ...msgFiles]) { try { fs.unlinkSync(f); } catch {} }
  res.json({ ok: true });
});

// ---------- chats (1:1, group-ready schema) ----------
async function convRow(c, meId) {
  const members = await all(`
    SELECT u.id, u.username, u.display_name FROM conversation_members cm
    JOIN users u ON u.id = cm.user_id
    WHERE cm.conversation_id = ? AND cm.user_id != ?`, c.id, meId);
  const last = await get(`
    SELECT m.text, m.image_path, m.sender_id, m.created_at FROM messages m
    WHERE m.conversation_id = ? ORDER BY m.id DESC LIMIT 1`, c.id);
  return {
    id: c.id,
    members,
    other: members[0] || null,
    lastMessage: last ? { text: last.text, hasImage: !!last.image_path, fromMe: last.sender_id === meId, at: last.created_at } : null,
    createdAt: c.created_at,
  };
}

app.get('/api/chats', auth, async (req, res) => {
  const rows = await all(`
    SELECT c.* FROM conversations c
    JOIN conversation_members cm ON cm.conversation_id = c.id
    WHERE cm.user_id = ?
    ORDER BY c.id DESC`, req.user.id);
  // sort by latest message activity
  const convs = await Promise.all(rows.map(c => convRow(c, req.user.id)));
  convs.sort((a, b) => (b.lastMessage?.at || b.createdAt).localeCompare(a.lastMessage?.at || a.createdAt));
  res.json({ chats: convs });
});

app.post('/api/chats', auth, async (req, res) => {
  const otherId = parseInt(req.body.userId);
  if (!otherId || otherId === req.user.id) return res.status(400).json({ error: 'Pick another person.' });
  const other = await get('SELECT id FROM users WHERE id = ?', otherId);
  if (!other) return res.status(404).json({ error: 'User not found.' });

  // reuse existing 1:1 conversation if present
  const existing = await get(`
    SELECT c.id FROM conversations c
    WHERE c.id IN (SELECT conversation_id FROM conversation_members WHERE user_id = ?)
      AND c.id IN (SELECT conversation_id FROM conversation_members WHERE user_id = ?)
    LIMIT 1`, req.user.id, otherId);
  let convId = existing?.id;
  if (!convId) {
    const tx = await client.transaction('write');
    try {
      const c = await tx.execute({ sql: 'INSERT INTO conversations DEFAULT VALUES', args: [] });
      const cid = Number(c.lastInsertRowid);
      await tx.execute({ sql: 'INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)', args: [cid, req.user.id] });
      await tx.execute({ sql: 'INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)', args: [cid, otherId] });
      await tx.commit();
      convId = cid;
    } catch (e) {
      await tx.rollback();
      throw e;
    }
  }
  const conv = await get('SELECT * FROM conversations WHERE id = ?', convId);
  res.status(201).json({ chat: await convRow(conv, req.user.id) });
});

app.get('/api/chats/:id/messages', auth, async (req, res) => {
  const member = await get('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
    req.params.id, req.user.id);
  if (!member) return res.status(403).json({ error: 'Not your conversation.' });
  const rows = await all(`
    SELECT m.*, u.username, u.display_name FROM messages m
    JOIN users u ON u.id = m.sender_id
    WHERE m.conversation_id = ? ORDER BY m.id ASC LIMIT 200`, req.params.id);
  res.json({ messages: rows.map(m => ({
    id: m.id, text: m.text, createdAt: m.created_at,
    imageUrl: m.image_path ? `/uploads/${path.basename(m.image_path)}` : null,
    mine: m.sender_id === req.user.id,
    sender: { id: m.sender_id, username: m.username, displayName: m.display_name },
  })) });
});

app.post('/api/chats/:id/messages', auth, upload.single('image'), async (req, res) => {
  const member = await get('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
    req.params.id, req.user.id);
  if (!member) return res.status(403).json({ error: 'Not your conversation.' });
  const text = (req.body.text || '').trim().slice(0, 1000);
  let imagePath = '';
  if (req.file) {
    try {
      imagePath = VIDEO_MIME.test(req.file.mimetype)
        ? saveVideo(req.file.buffer, req.file.mimetype)
        : (await saveImage(req.file.buffer, { maxDim: 1400, quality: 80 })).path;
    } catch {
      return res.status(400).json({ error: 'Could not process that file.' });
    }
  }
  if (!text && !imagePath) return res.status(400).json({ error: 'Message cannot be empty.' });
  const info = await run('INSERT INTO messages (conversation_id, sender_id, text, image_path) VALUES (?, ?, ?, ?)',
    req.params.id, req.user.id, text, imagePath);
  // notify every other member of the conversation
  const others = await all('SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id != ?',
    req.params.id, req.user.id);
  const sender = await get('SELECT display_name FROM users WHERE id = ?', req.user.id);
  for (const o of others) {
    await run(`INSERT INTO notifications (user_id, actor_id, type, text, chat_id)
      VALUES (?, ?, 'message', ?, ?)`, o.user_id, req.user.id,
      imagePath && !text ? `${sender.display_name} sent a photo` : `${sender.display_name}: ${text.slice(0, 60)}`, req.params.id);
  }
  const m = await get(`SELECT m.*, u.username, u.display_name FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?`,
    info.lastInsertRowid);
  res.status(201).json({ message: {
    id: m.id, text: m.text, createdAt: m.created_at, mine: true,
    imageUrl: m.image_path ? `/uploads/${path.basename(m.image_path)}` : null,
    sender: { id: m.sender_id, username: m.username, displayName: m.display_name },
  } });
});

// ---------- notifications ----------
app.get('/api/notifications', auth, async (req, res) => {
  const rows = await all(`
    SELECT n.*, u.display_name AS actor_name FROM notifications n
    JOIN users u ON u.id = n.actor_id
    WHERE n.user_id = ? ORDER BY n.id DESC LIMIT 50`, req.user.id);
  const unread = (await get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read = 0', req.user.id)).c;
  res.json({
    unread,
    notifications: rows.map(n => ({
      id: n.id, type: n.type, text: n.text, read: !!n.read, createdAt: n.created_at,
      actor: { id: n.actor_id, displayName: n.actor_name },
      postId: n.post_id, chatId: n.chat_id,
    })),
  });
});

app.post('/api/notifications/read', auth, async (req, res) => {
  if (req.body.id) await run('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?', req.body.id, req.user.id);
  else await run('UPDATE notifications SET read = 1 WHERE user_id = ?', req.user.id);
  res.json({ ok: true });
});

// official account must exist even on a fresh database
async function ensureOfficialUser() {
  if (await get("SELECT id FROM users WHERE username = 'unimoment'")) return;
  const uni = await get('SELECT id FROM universities ORDER BY id LIMIT 1');
  if (!uni) return;
  const hash = bcrypt.hashSync('unimoment' + Date.now().toString(36), 10);
  await run('INSERT INTO users (username, display_name, password_hash, university_id) VALUES (?,?,?,?)',
    'unimoment', 'UniMoment ✨', hash, uni.id);
}

// every campus keeps a live welcome post — reposts after the old one expires
async function ensureWelcomePosts() {
  const author = await get("SELECT id FROM users WHERE username = 'unimoment'");
  if (!author) return;
  const unis = await all('SELECT id FROM universities');
  for (const u of unis) {
    // keep exactly ONE live welcome per campus — remove older duplicates
    const dupes = await all(`SELECT id, image_path, thumbnail_path FROM posts WHERE author_id = ? AND university_id = ?
      AND expires_at > datetime('now') ORDER BY id DESC`, author.id, u.id);
    for (const d of dupes.slice(1)) {
      for (const f of [d.image_path, d.thumbnail_path]) { if (f) { try { fs.unlinkSync(f); } catch {} } }
      await run('DELETE FROM posts WHERE id = ?', d.id);
    }
    if (dupes.length === 0) await postWelcomeToUniversity(u.id);
  }
  // any welcome post lingering beyond 24h gets capped (e.g. legacy 7-day ones)
  await run(`UPDATE posts SET expires_at = datetime('now', '+24 hours')
    WHERE author_id = ? AND expires_at > datetime('now', '+24 hours')`, author.id);
}

// periodic cleanup every 10 min
const periodic = () => expireOldPosts().then(ensureWelcomePosts).catch(e => console.error('periodic:', e.message));
setInterval(periodic, 10 * 60 * 1000);

// serve the built React app (SPA fallback — Express 5: no '*' wildcard)
app.use((req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
  res.sendFile(path.join(DIST, 'index.html'), err => { if (err) next(err); });
});
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// JSON error handler for async route failures
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ error: err.message || 'Server error.' });
});

await initDb();
await ensureOfficialUser();
ensureWelcomeAssets().then(ensureWelcomePosts).catch(e => console.error('welcome seed:', e.message));

app.listen(PORT, () => console.log(`UniMoment on http://localhost:${PORT}`));
