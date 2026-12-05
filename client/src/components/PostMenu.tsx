import { useEffect, useRef, useState } from 'react';
import { api, Post } from '../api';
import { toast } from './Toast';

interface Props {
  post: Post;
  isOwner: boolean;
  onDeleted?: () => void;
  onEdit?: () => void;
  compact?: boolean;
}

export default function PostMenu({ post, isOwner, onDeleted, onEdit, compact }: Props) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'menu' | 'confirm' | 'report'>('menu');
  const [reason, setReason] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  function toggle() { setMode('menu'); setReason(''); setOpen(o => !o); }

  async function remove() {
    setOpen(false);
    try { await api.deletePost(post.id); toast('Post deleted', 'ok'); onDeleted?.(); }
    catch (e: any) { toast(e.message, 'error'); }
  }

  async function report() {
    setOpen(false);
    try {
      const r = await api.reportPost(post.id, reason);
      toast(r.removed ? 'Post removed — too many reports' : `Reported — thanks for keeping campus safe`, r.removed ? 'ok' : 'info');
    } catch (e: any) { toast(e.message, 'error'); }
  }

  return (
    <div className={`post-menu${compact ? ' compact' : ''}`} ref={ref}>
      <button className="menu-btn" onClick={e => { e.stopPropagation(); toggle(); }} aria-label="Post options">⋮</button>
      {open && (
        <div className="menu-drop" onClick={e => e.stopPropagation()}>
          {mode === 'menu' && (
            <>
              {isOwner && onEdit && <button onClick={() => { setOpen(false); onEdit(); }}>✏️ Edit post</button>}
              {isOwner && <button className="danger" onClick={() => setMode('confirm')}>🗑 Delete post</button>}
              {!isOwner && <button onClick={() => setMode('report')}>🚩 Report post</button>}
            </>
          )}
          {mode === 'confirm' && (
            <>
              <div className="menu-note">Delete this post for everyone?</div>
              <div className="confirm-row">
                <button className="ghost" onClick={() => setMode('menu')}>Cancel</button>
                <button className="primary" onClick={remove}>Delete</button>
              </div>
            </>
          )}
          {mode === 'report' && (
            <>
              <div className="menu-note">Why report this? (optional)</div>
              <input placeholder="e.g. spam, inappropriate…" value={reason} maxLength={200}
                onChange={e => setReason(e.target.value)} autoFocus />
              <div className="confirm-row">
                <button className="ghost" onClick={() => setMode('menu')}>Cancel</button>
                <button className="primary" onClick={report}>Report</button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
