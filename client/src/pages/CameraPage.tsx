import { useRef, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

export default function CameraPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState('');
  const nav = useNavigate();

  const start = useCallback(async () => {
    setError('');
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }, audio: false,
      });
      setStream(s);
      if (videoRef.current) {
        videoRef.current.srcObject = s;
        videoRef.current.play();
      }
    } catch {
      setError('Camera unavailable — allow camera permission, or use a phone browser.');
    }
  }, []);

  function snap() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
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
          <h2>📸 Campus camera</h2>
          <p className="muted">Snap what's happening around you.</p>
          {error && <div className="error">{error}</div>}
          <button className="primary big" onClick={start}>Open camera</button>
          <button className="ghost" onClick={() => nav('/')}>Back</button>
        </div>
      ) : (
        <>
          <video ref={videoRef} playsInline muted className="cam-video" />
          <div className="cam-controls">
            <button className="ghost" onClick={() => { stop(); nav('/'); }}>✕</button>
            <button className="shutter" onClick={snap} aria-label="Take photo" />
          </div>
        </>
      )}
    </div>
  );
}
