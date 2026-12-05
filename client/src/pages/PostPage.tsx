import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, Post, Comment, hoursLeft } from '../api';
import { useSession } from '../App';
import PostMenu from '../components/PostMenu';
import PostImage from '../components/PostImage';
import { toast } from '../components/Toast';

const FILTERS = ['none', 'bw', 'warm', 'cool', 'vivid', 'fade'];

export default function PostPage() {
  const { id } = useParams();
  const { user } = useSession();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [post, setPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(params.get('edit') === '1');
  const [form, setForm] = useState({ caption: '', textOverlay: '', filter: 'none' });
  const [saving, setSaving] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const isOwner = !!post && post.author.id === user?.id;

  useEffect(() => {
    api.post(+id!).then(r => {
      setPost(r.post);
      setForm({ caption: r.post.caption, textOverlay: r.post.textOverlay, filter: r.post.filter });
    }).catch(e => setError(e.message));
    api.comments(+id!).then(r => setComments(r.comments)).catch(() => {});
  }, [id]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [comments.length]);

  function startEdit() { setForm({ caption: post!.caption, textOverlay: post!.textOverlay, filter: post!.filter }); setEditing(true); }
  function cancelEdit() { setEditing(false); if (params.get('edit')) { params.delete('edit'); setParams(params); } }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const r = await api.updatePost(post!.id, form);
      setPost(r.post); setEditing(false); cancelEdit();
    } catch (err: any) { toast(err.message, 'error'); }
    setSaving(false);
  }

  function toggleLike() {
    if (!post) return;
    const prev = post;
    setPost({ ...post, likedByMe: !post.likedByMe, likeCount: post.likeCount + (post.likedByMe ? -1 : 1) });
    api.likePost(post.id).then(r => {
      setPost(p => p ? { ...p, likedByMe: r.liked, likeCount: r.likeCount } : p);
    }).catch(err => { toast(err.message, 'error'); setPost(prev); });
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText('');
    try {
      const r = await api.addComment(+id!, t);
      setComments(c => [...c, r.comment]);
    } catch (err: any) { setError(err.message); setText(t); }
  }

  if (error && !post) return <div className="center col"><div className="error">{error}</div><button className="ghost" onClick={() => nav(-1)}>Back</button></div>;
  if (!post) return <div className="center"><div className="spinner" /></div>;

  return (
    <div className="post-page">
      <header className="subbar">
        <button className="ghost" onClick={() => nav(-1)}>← Back</button>
        <span className="muted small">{hoursLeft(post.expiresAt).toFixed(1)}h left</span>
      </header>

      <div className="post-full">
        <div className="post-img-wrap">
          <PostImage post={post} className="post-img" controls />
          <PostMenu post={post} isOwner={isOwner} onDeleted={() => nav('/')} onEdit={startEdit} />
        </div>
        <div className="post-meta">
          <div className="row between">
            <button className="link" onClick={() => nav(`/user/${post.author.id}`)}>
              <b>{post.author.displayName}</b>
            </button>
            <span className="muted small">{post.university.name}</span>
          </div>
          {editing ? (
            <form className="edit-form" onSubmit={saveEdit}>
              <textarea placeholder="Caption…" value={form.caption} maxLength={500}
                onChange={e => setForm(f => ({ ...f, caption: e.target.value }))} />
              {post.mediaType !== 'video' && (
                <>
              <input placeholder="Text on photo…" value={form.textOverlay} maxLength={100}
                onChange={e => setForm(f => ({ ...f, textOverlay: e.target.value }))} />
              <div className="filters">
                {FILTERS.map(f => (
                  <button type="button" key={f} className={form.filter === f ? 'chip active' : 'chip'}
                    onClick={() => setForm(x => ({ ...x, filter: f }))}>{f}</button>
                ))}
              </div>
                </>
              )}
              <div className="row end">
                <button type="button" className="ghost small-btn" onClick={cancelEdit}>Cancel</button>
                <button className="primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
              </div>
            </form>
          ) : (
            <>
              {post.caption && <p className="caption">{post.caption}</p>}
              {post.textOverlay && <p className="overlay-note">“{post.textOverlay}”</p>}
            </>
          )}
        </div>
        <div className="post-actions">
          <button className={`like-btn${post.likedByMe ? ' liked' : ''}`} onClick={toggleLike}>
            <span className="heart">{post.likedByMe ? '❤️' : '🤍'}</span>
            <span>{post.likeCount}</span>
          </button>
          <span className="muted small">{comments.length} comment{comments.length === 1 ? '' : 's'}</span>
        </div>
      </div>

      <div className="comments">
        <h3>Comments ({comments.length})</h3>
        {comments.length === 0 && <p className="muted">No comments yet — say something!</p>}
        {comments.map(c => (
          <div className="comment" key={c.id}>
            <div className="c-avatar">{c.author.displayName[0].toUpperCase()}</div>
            <div>
              <button className="link" onClick={() => nav(`/user/${c.author.id}`)}>
                <b className="small">{c.author.displayName}</b>
              </button>
              <div className="comment-text">{c.text}</div>
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <form className="comment-box" onSubmit={send}>
        <input placeholder="Add a comment…" value={text} onChange={e => setText(e.target.value)} maxLength={500} />
        <button className="primary" type="submit" disabled={!text.trim()}>Post</button>
      </form>
    </div>
  );
}
