import { useEffect, useRef, useState } from 'react';
import { api, Post } from '../api';

interface Props {
  post: Post;
  isOwner: boolean;
  onDeleted?: () => void;
  onEdit?: () => void;
  compact?: boolean;
}

export default function PostMenu({ post, isOwner, onDeleted, onEdit, compact }: Props) {
  const [open, setOpen] = useState(false);
  const [reported, setReported] = useState(false);
  const [msg, setMsg] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  async function remove() {
    setOpen(false);
    if (!confirm('Delete this post? It will be gone for everyone.')) return;
    try { await api.deletePost(post.id); onDeleted?.(); }
    catch (e: any) { alert(e.message); }
  }

  async function report() {
    setOpen(false);
    const reason = prompt('Why are you reporting this post? (optional)') ?? '';
    try {
      const r = await api.reportPost(post.id, reason);
      setReported(true);
      setMsg(r.removed ? 'Post removed after too many reports.' : `Reported — ${r.reports} report${r.reports === 1 ? '' : 's'} so far.`);
      setTimeout(() => setMsg(''), 4000);
    } catch (e: any) { alert(e.message); }
  }

  return (
    <div className={`post-menu${compact ? ' compact' : ''}`} ref={ref}>
      <button className="menu-btn" onClick={e => { e.stopPropagation(); setOpen(o => !o); }} aria-label="Post options">⋮</button>
      {open && (
        <div className="menu-drop" onClick={e => e.stopPropagation()}>
          {isOwner && onEdit && <button onClick={() => { setOpen(false); onEdit(); }}>✏️ Edit post</button>}
          {isOwner && <button className="danger" onClick={remove}>🗑 Delete post</button>}
          {!isOwner && !reported && <button onClick={report}>🚩 Report post</button>}
          {reported && <div className="menu-note">✓ Reported</div>}
        </div>
      )}
      {msg && <div className="menu-toast">{msg}</div>}
    </div>
  );
}
