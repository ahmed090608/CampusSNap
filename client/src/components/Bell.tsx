import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';

export default function Bell() {
  const [unread, setUnread] = useState(0);
  const nav = useNavigate();

  useEffect(() => {
    let alive = true;
    const poll = () => api.notifications().then(r => { if (alive) setUnread(r.unread); }).catch(() => {});
    poll();
    const t = setInterval(poll, 15000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  return (
    <button className="bell" onClick={() => nav('/notifications')} aria-label="Notifications">
      🔔{unread > 0 && <span className="badge">{unread > 9 ? '9+' : unread}</span>}
    </button>
  );
}
