import { useRef, useState, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

export default function CameraPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [recording, setRecording] = useState(false);
  const [secs, setSecs] = useState(0);
  const [error, setError] = useState('');
  const nav = useNavigate();

  const attach = useCallback((s: MediaStream) => {
    const v = videoRef.current;
    if (!v) return;
    v.srcObject = s;
    v.muted = true;
    v.playsInline = true;
    v.play().catch(() => v.play().catch(() => {}));
  }, []);

  const start = useCallback(async () => {
    setError('');
    const constraints = [
      { video: { facingMode: { ideal: 'environment' } }, audio: true },
      { video: true, audio: true },
    ];
    for (const c of constraints) {
      try {
        const s = await navigator.mediaDevices.getUserMedia(c);
        setStream(s);
        return;
      } catch { /* try next */ }
    }
    setError('Camera unavailable — allow camera + microphone permission, then try again.');
  }, [attach]);

  function pickMime() {
    const candidates = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm', 'video/quicktime'];
    return candidates.find(m => MediaRecorder.isTypeSupported(m)) || '';
  }

  function toggleRecord() {
    if (recording) { recorderRef.current?.stop(); return; }
    if (!stream) return;
    try {
      const mime = pickMime();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      rec.ondataavailable = e => { if (e.data.size) chunksRef.current.push(e.data); };
      rec.onstop = () => {
        const type = rec.mimeType || 'video/webm';
        const blob = new Blob(chunksRef.current, { type });
        if (blob.size > 50000) { // ignore accidental taps (<50KB)
          sessionStorage.setItem('cs_video', URL.createObjectURL(blob));
          sessionStorage.setItem('cs_video_type', type);
          sessionStorage.removeItem('cs_photo');
          stop();
          nav('/edit');
          return;
        }
        setRecording(false);
      };
      rec.start();
      recorderRef.current = rec;
      setRecording(true);
      setSecs(0);
      timerRef.current = setInterval(() => setSecs(s => s + 1), 1000);
    } catch {
      setError('Video recording not supported on this browser.');
    }
  }

  // attach the stream AFTER React mounts the <video> element
  useEffect(() => { if (stream) attach(stream); }, [stream, attach]);

  useEffect(() => () => { if (timerRef.current) clearInterval(timerRef.current); }, []);

  function snap() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) {
      setError('Camera not ready yet — wait a second and try again.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth; canvas.height = v.videoHeight;
    canvas.getContext('2d')!.drawImage(v, 0, 0);
    canvas.toBlob(blob => {
      if (!blob) return;
      sessionStorage.setItem('cs_photo', URL.createObjectURL(blob));
      sessionStorage.removeItem('cs_video');
      stop();
      nav('/edit');
    }, 'image/jpeg', 0.92);
  }

  function stop() {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    recorderRef.current = null;
    setRecording(false);
    stream?.getTracks().forEach(t => t.stop());
    setStream(null);
  }

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div className="camera-page">
      {!stream ? (
        <div className="center col">
          <h2>📸 UniMoment camera</h2>
          <p className="muted">Snap a photo — or tap 🎥 to record a video.</p>
          {error && <div className="error">{error}</div>}
          <button className="primary big" onClick={start}>Open camera</button>
          <button className="ghost" onClick={() => nav('/')}>Back</button>
        </div>
      ) : (
        <>
          <video ref={videoRef} autoPlay playsInline muted className="cam-video" />
          {recording && <div className="rec-badge">● REC {fmt(secs)}</div>}
          <div className="cam-controls">
            <button className="ghost" onClick={() => { if (recording) toggleRecord(); stop(); nav('/'); }}>✕</button>
            <div className="cam-btns">
              <button className={recording ? 'rec-btn active' : 'rec-btn'} onClick={toggleRecord}
                aria-label={recording ? 'Stop recording' : 'Record video'}>🎥</button>
              <button className="shutter" onClick={snap} aria-label="Take photo" />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
