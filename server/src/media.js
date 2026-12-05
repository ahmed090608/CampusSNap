import { v2 as cloudinary } from 'cloudinary';
import path from 'node:path';
import fs from 'node:fs';
import sharp from 'sharp';
import { UPLOAD_DIR } from './db.js';

// Media storage: Cloudinary when CLOUDINARY_* env vars are set (production),
// local disk otherwise (development). Both return plain paths or https URLs —
// callers don't care which.

const CLOUD = !!(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
if (CLOUD) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}
export const usingCloud = CLOUD;

const VIDEO_MIME = /^video\/(mp4|webm|quicktime|x-m4v)/;
export const isVideoMime = (m) => VIDEO_MIME.test(m);

const cdn = (pid, type, tx, fmt) =>
  `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/${type}/upload/${tx ? tx + '/' : ''}${pid}.${fmt}`;

function pid() { return `um-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`; }

function cloudUpload(buffer, resourceType, publicId) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { resource_type: resourceType, public_id: publicId, overwrite: false },
      (err, res) => (err ? reject(err) : resolve(res)));
    stream.end(buffer);
  });
}

// ---------- local disk (dev fallback) ----------
async function localImage(buffer, { maxDim = 1600, quality = 82, thumb = false } = {}) {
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

const VIDEO_EXT = { 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov', 'video/x-m4v': '.mp4' };
function localVideo(buffer, mimetype) {
  const ext = VIDEO_EXT[mimetype] || '.mp4';
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
  const p = path.join(UPLOAD_DIR, name);
  fs.writeFileSync(p, buffer);
  return p;
}

// ---------- public API ----------

// store any media (image or video). Returns { path, thumbPath, mediaType }.
// path/thumbPath are https URLs (cloud) or local filesystem paths (dev).
export async function storeMedia(buffer, mimetype, { thumb = false, maxDim = 1600, quality = 82 } = {}) {
  const video = isVideoMime(mimetype);
  const mediaType = video ? 'video' : 'image';

  if (CLOUD) {
    const id = pid();
    const up = await cloudUpload(buffer, video ? 'video' : 'image', id);
    if (video) {
      // Cloudinary extracts a frame ~1s in — no client thumbnail needed
      return {
        path: up.secure_url,
        thumbPath: thumb ? cdn(id, 'video', 'so_1,w_640', 'jpg') : '',
        mediaType,
      };
    }
    return {
      path: cdn(id, 'image', `f_jpg,q_auto,w_${maxDim}`, 'jpg'),
      thumbPath: thumb ? cdn(id, 'image', 'f_jpg,q_auto,w_640', 'jpg') : '',
      mediaType,
    };
  }

  if (video) return { path: localVideo(buffer, mimetype), thumbPath: '', mediaType };
  const s = await localImage(buffer, { maxDim, quality, thumb });
  return { path: s.path, thumbPath: s.thumbPath, mediaType };
}

// delete a stored media path/URL — best effort, never throws
export async function deleteMedia(stored) {
  if (!stored) return;
  if (stored.startsWith('http')) {
    if (!CLOUD) return;
    try {
      const type = stored.includes('/video/') ? 'video' : 'image';
      const file = stored.split('/').pop();
      const id = file.replace(/\.[a-z0-9]+$/i, '');
      await cloudinary.uploader.destroy(id, { resource_type: type });
    } catch {}
    return;
  }
  try { fs.unlinkSync(stored); } catch {}
}
