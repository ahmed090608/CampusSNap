import { useRef, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

export default function CameraPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState('');
  const nav = useNavigate();

  const attach = useCallback((s: MediaStream) => {
    const v = videoRef.current;
    if (!v) return;
    v.srcObject = s;
    v.muted = true;          // property, not just attribute — required for autoplay on iOS
    v.playsInline = true;
    v.play().catch(() => {
      // some browsers need a user gesture — retry once on next tap via loadedmetadata fallback
      v.play().catch(() => {});
    });
  }, []);

  const start = useCallback(async () => {
    setError('');
    const constraints = [
      { video: { facingMode: { ideal: 'environment' } }, audio: false },
      { video: true, audio: false }, // fallback: any camera
    ];
    for (const c of constraints) {
      try {
        const s = await navigator.mediaDevices.getUserMedia(c);
        setStream(s);
        // video element may not be mounted yet — attach on next tick too
        setTimeout(() => attach(s), 0);
        return;
      } catch { /* try next constraint */ }
    }
    setError('Camera unavailable — allow camera permission in your browser settings, then try again.');
  }, [attach]);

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
      stop();
      nav('/edit');
    }, 'image/jpeg', 0.92);
  }

  function stop() { stream?.getTracks().forEach(t => t.stop()); setStream(null); }

  return (
    <div className="camera-page">
      {!stream ? (
        <div className="center col">
          <h2>📸 UniMoment camera</h2>
          <p className="muted">Snap what's happening around you.</p>
          {error && <div className="error">{error}</div>}
          <button className="primary big" onClick={start}>Open camera</button>
          <button className="ghost" onClick={() => nav('/')}>Back</button>
        </div>
      ) : (
        <>
          <video ref={videoRef} autoPlay playsInline muted className="cam-video" />
          <div className="cam-controls">
            <button className="ghost" onClick={() => { stop(); nav('/'); }}>✕</button>
            <button className="shutter" onClick={snap} aria-label="Take photo" />
          </div>
        </>
      )}
    </div>
  );
}
