import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, Notification } from '../api';

const ICONS: Record<string, string> = { comment: '💬', message: '✉️', post: '📸', like: '❤️', moderation: '🛡️' };

export default function NotificationsPage() {
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const nav = useNavigate();

  useEffect(() => {
    api.notifications().then(r => { setItems(r.notifications); setLoading(false); }).catch(() => setLoading(false));
    api.readNotifications(); // opening the page marks all read
  }, []);

  function open(n: Notification) {
    if (n.type === 'message' && n.chatId) nav(`/chat/${n.chatId}`);
    else if (n.postId) nav(`/post/${n.postId}`);
    else if (n.type === 'post' && n.actor.id) nav(`/user/${n.actor.id}`);
  }

  return (
    <div className="page">
      <header className="subbar"><h2>Notifications</h2></header>
      {loading && <div className="center"><div className="spinner" /></div>}
      {!loading && items.length === 0 && (
        <div className="center col empty">
          <div style={{ fontSize: 48 }}>🔔</div>
          <p>All quiet — comments, messages and campus posts will show up here.</p>
        </div>
      )}
      {items.map(n => (
        <button key={n.id} className={`notif-row${n.read ? '' : ' unread'}`} onClick={() => open(n)}>
          <span className="notif-icon">{ICONS[n.type] || '🔔'}</span>
          <span className="notif-text">
            <b>{n.actor.displayName}</b> {n.text.replace(n.actor.displayName, '').trim()}
            <span className="muted small block">{n.createdAt.replace('T', ' ').slice(0, 16)}</span>
          </span>
          {!n.read && <span className="dot" />}
        </button>
      ))}
    </div>
  );
}
