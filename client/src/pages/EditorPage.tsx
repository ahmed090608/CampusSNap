import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';

const FILTERS = [
  { id: 'none', label: 'Original', css: 'none' },
  { id: 'bw', label: 'B&W', css: 'grayscale(1)' },
  { id: 'warm', label: 'Warm', css: 'sepia(0.4) saturate(1.3)' },
  { id: 'cool', label: 'Cool', css: 'hue-rotate(15deg) saturate(1.1)' },
  { id: 'vivid', label: 'Vivid', css: 'saturate(1.8) contrast(1.1)' },
  { id: 'fade', label: 'Fade', css: 'brightness(1.1) contrast(0.85) saturate(0.8)' },
];
const TEXT_COLORS = ['#ffffff', '#facc15', '#38bdf8', '#fb7185', '#000000'];

interface Overlay { text: string; x: number; y: number; sizePct: number; color: string }

export default function EditorPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [mediaUrl, setMediaUrl] = useState('');
  const [isVideo, setIsVideo] = useState(false);
  const [videoType, setVideoType] = useState('video/webm');
  const [filter, setFilter] = useState('none');
  const [overlay, setOverlay] = useState<Overlay>({ text: '', x: 50, y: 80, sizePct: 8, color: '#ffffff' });
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const nav = useNavigate();

  useEffect(() => {
    const vurl = sessionStorage.getItem('cs_video');
    const purl = sessionStorage.getItem('cs_photo');
    const url = vurl || purl;
    if (!url) { nav('/camera'); return; }
    setIsVideo(!!vurl);
    setVideoType(sessionStorage.getItem('cs_video_type') || 'video/webm');
    setMediaUrl(url);
    if (!vurl) {
      const img = new Image();
      img.onload = () => { imgRef.current = img; draw(); };
      img.src = url;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function draw() {
    const c = canvasRef.current, img = imgRef.current;
    if (!c || !img) return;
    const maxW = Math.min(window.innerWidth - 24, 560);
    const scale = Math.min(maxW / img.width, 1);
    c.width = img.width * scale; c.height = img.height * scale;
    const ctx = c.getContext('2d')!;
    ctx.filter = FILTERS.find(f => f.id === filter)?.css || 'none';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    ctx.filter = 'none';
    if (overlay.text) {
      ctx.font = `bold ${(overlay.sizePct / 100) * c.width}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      const x = (overlay.x / 100) * c.width, y = (overlay.y / 100) * c.height;
      ctx.strokeText(overlay.text, x, y);
      ctx.fillStyle = overlay.color;
      ctx.fillText(overlay.text, x, y);
    }
  }

  useEffect(draw, [filter, overlay]);

  // grab a frame ~1s into the video as the feed thumbnail
  function grabVideoThumb(): Promise<Blob | null> {
    return new Promise(resolve => {
      const v = videoRef.current;
      if (!v || !v.videoWidth) return resolve(null);
      const done = () => {
        try {
          const c = document.createElement('canvas');
          const scale = Math.min(640 / v.videoWidth, 1);
          c.width = Math.round(v.videoWidth * scale);
          c.height = Math.round(v.videoHeight * scale);
          c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
          c.toBlob(b => resolve(b), 'image/jpeg', 0.8);
        } catch { resolve(null); }
      };
      const target = Math.min(1, (v.duration || 2) / 2);
      if (Math.abs(v.currentTime - target) < 0.05) return done();
      const onSeeked = () => { v.removeEventListener('seeked', onSeeked); done(); };
      v.addEventListener('seeked', onSeeked);
      try { v.currentTime = target; } catch { resolve(null); }
      setTimeout(() => { v.removeEventListener('seeked', onSeeked); done(); }, 3000);
    });
  }

  async function post() {
    if (!mediaUrl || busy) return;
    setBusy(true); setError('');
    try {
      // upload the RAW media — filter + text are metadata, rendered client-side
      const blob = await (await fetch(mediaUrl)).blob();
      const ext = isVideo ? (videoType.includes('mp4') ? 'mp4' : 'webm') : 'jpg';
      const thumb = isVideo ? await grabVideoThumb() : undefined;
      await api.createPost(blob, {
        caption,
        filter: isVideo ? 'none' : filter,
        textOverlay: isVideo ? '' : overlay.text,
        overlayStyle: isVideo ? '{}' : JSON.stringify({ x: overlay.x, y: overlay.y, sizePct: overlay.sizePct, color: overlay.color }),
      }, isVideo ? `video.${ext}` : 'photo.jpg', thumb || undefined);
      sessionStorage.removeItem('cs_photo');
      sessionStorage.removeItem('cs_video');
      nav('/');
    } catch (e: any) { setError(e.message); setBusy(false); }
  }

  return (
    <div className="editor">
      {isVideo ? (
        <video ref={videoRef} src={mediaUrl} controls playsInline className="editor-canvas" style={{ objectFit: 'contain' }} />
      ) : (
        <canvas ref={canvasRef} className="editor-canvas" />
      )}
      <div className="panel">
        <input className="caption" placeholder={isVideo ? 'Add a caption…' : 'Add a caption…'} value={caption} onChange={e => setCaption(e.target.value)} maxLength={500} />
        {isVideo && <p className="muted small">🎥 Video post — filters and text overlays are photo-only.</p>}
        {!isVideo && (
          <>
        <input className="overlay-text" placeholder="Text on photo (optional)" value={overlay.text}
          onChange={e => setOverlay(o => ({ ...o, text: e.target.value }))} maxLength={100} />
        {overlay.text && (
          <div className="row">
            <label>Pos
              <input type="range" min={5} max={95} value={overlay.x}
                onChange={e => setOverlay(o => ({ ...o, x: +e.target.value }))} />
              <input type="range" min={5} max={95} value={overlay.y}
                onChange={e => setOverlay(o => ({ ...o, y: +e.target.value }))} />
            </label>
            <label>Size
              <input type="range" min={3} max={18} step={0.5} value={overlay.sizePct}
                onChange={e => setOverlay(o => ({ ...o, sizePct: +e.target.value }))} />
            </label>
            <div className="swatches">
              {TEXT_COLORS.map(col => (
                <button key={col} className={overlay.color === col ? 'swatch active' : 'swatch'}
                  style={{ background: col }} onClick={() => setOverlay(o => ({ ...o, color: col }))} />
              ))}
            </div>
          </div>
        )}
        <div className="filters">
          {FILTERS.map(f => (
            <button key={f.id} className={`filter-thumb${filter === f.id ? ' active' : ''}`}
              onClick={() => setFilter(f.id)}>
              <span className="thumb-img" style={{ backgroundImage: `url(${mediaUrl})`, filter: f.css }} />
              <span>{f.label}</span>
            </button>
          ))}
        </div>
          </>
        )}
        {error && <div className="error">{error}</div>}
        <div className="row end">
          <button className="ghost" onClick={() => nav('/camera')}>Retake</button>
          <button className="primary" onClick={post} disabled={busy}>{busy ? 'Posting…' : 'Post'}</button>
        </div>
      </div>
    </div>
  );
}
