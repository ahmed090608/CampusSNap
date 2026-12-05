import { useNavigate } from 'react-router-dom';
import Bell from '../components/Bell';

export default function AboutPage() {
  const nav = useNavigate();
  return (
    <div className="page">
      <header className="subbar">
        <button className="ghost" onClick={() => nav(-1)}>← Back</button>
        <h2>About</h2>
        <Bell />
      </header>

      <div className="about-hero">
        <img src="/logo.png" alt="UniMoment" className="about-logo" />
        <h3>UniMoment</h3>
        <p className="muted">See what's happening around you?</p>
      </div>

      <p className="about-text">
        UniMoment is a campus photo app for university students. Snap what's happening around you,
        style it with filters and text, and share it with your university — or discover what other
        campuses are up to. Every post vanishes after 24 hours, so post it before it ghosts you.
      </p>

      <h3 className="section">Features</h3>
      <ul className="about-list">
        <li>📸 Camera-first posting — photos and videos</li>
        <li>🎨 Filters + text overlays on photos</li>
        <li>🏫 University-scoped feeds — your campus or everyone</li>
        <li>⏳ Posts auto-expire after 24 hours</li>
        <li>❤️ Likes, 💬 comments, ✉️ direct messages</li>
        <li>🔔 Notifications for replies, likes and new campus posts</li>
        <li>🛡️ Community reporting with auto-moderation</li>
        <li>📱 Installable as an app (PWA)</li>
      </ul>

      <h3 className="section">Tech</h3>
      <p className="muted small">
        React + TypeScript + Vite · Node.js + Express · SQLite · JWT auth ·
        sharp image pipeline · PWA
      </p>

      <div className="about-credit">
        <div className="muted small">Built by</div>
        <b>Ahmed</b>
        <div className="muted small">Computer Science student</div>
      </div>
    </div>
  );
}
