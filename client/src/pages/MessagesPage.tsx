import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Bell from '../components/Bell';
import { api, ChatSummary } from '../api';

export default function MessagesPage() {
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const nav = useNavigate();

  useEffect(() => {
    let alive = true;
    const load = () => api.chats().then(r => { if (alive) { setChats(r.chats); setLoading(false); } }).catch(() => setLoading(false));
    load();
    const t = setInterval(load, 5000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  return (
    <div className="page">
      <header className="subbar"><h2>Messages</h2><Bell /></header>
      {loading && <div className="center"><div className="spinner" /></div>}
      {!loading && chats.length === 0 && (
        <div className="center col empty">
          <div style={{ fontSize: 48 }}>💬</div>
          <p>No conversations yet.<br />Find someone in <b>Search</b> and say hi!</p>
        </div>
      )}
      {chats.map(c => (
        <button key={c.id} className="chat-row" onClick={() => nav(`/chat/${c.id}`)}>
          <div className="avatar">{(c.other?.displayName || '?')[0].toUpperCase()}</div>
          <div className="chat-info">
            <div className="row between">
              <b>{c.other?.displayName || 'Unknown'}</b>
              {c.lastMessage && <span className="muted small">{c.lastMessage.at.slice(11, 16)}</span>}
            </div>
            <div className="muted small ellipsis">
              {c.lastMessage
                ? (c.lastMessage.fromMe ? 'You: ' : '') +
                  (c.lastMessage.hasImage ? (c.lastMessage.text ? `📷 ${c.lastMessage.text}` : '📷 Photo') : c.lastMessage.text)
                : 'Say hello!'}
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}
