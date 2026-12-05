import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, Post, hoursLeft } from '../api';
import { useSession } from '../App';
import Bell from '../components/Bell';
import PostImage from '../components/PostImage';
import PostMenu from '../components/PostMenu';
import { toast } from '../components/Toast';

type Scope = 'own' | 'other' | 'all';
const SCOPES: { id: Scope; label: string }[] = [
  { id: 'own', label: 'My University' },
  { id: 'other', label: 'Other Universities' },
  { id: 'all', label: 'Everyone' },
];
const PAGE = 12;

export default function FeedPage() {
  const { user } = useSession();
  const [scope, setScope] = useState<Scope>('own');
  const [posts, setPosts] = useState<Post[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [done, setDone] = useState(false);
  const loadingMore = useRef(false);
  const nav = useNavigate();

  const load = useCallback(async (s: Scope) => {
    setLoading(true); setError(''); setDone(false);
    try {
      const r = await api.feed(s, 0, PAGE);
      setPosts(r.posts);
      setDone(r.posts.length < PAGE);
    } catch (e: any) { setError(e.message); }
    setLoading(false);
  }, []);

  useEffect(() => { load(scope); }, [scope, load]);

  const loadMore = useCallback(async () => {
    if (loadingMore.current || done || posts.length === 0) return;
    loadingMore.current = true;
    try {
      const lastId = posts[posts.length - 1].id;
      const r = await api.feed(scope, lastId, PAGE);
      // dedupe safety — never show the same post twice
      setPosts(p => {
        const seen = new Set(p.map(x => x.id));
        return [...p, ...r.posts.filter(x => !seen.has(x.id))];
      });
      setDone(r.posts.length < PAGE);
    } catch { /* keep what we have */ }
    loadingMore.current = false;
  }, [scope, posts, done]);

  // infinite scroll sentinel
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const obs = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) loadMore();
    }, { rootMargin: '400px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, [loadMore, posts.length]);

  function toggleLike(p: Post, e: React.MouseEvent) {
    e.stopPropagation();
    // optimistic update
    setPosts(list => list.map(x => x.id === p.id
      ? { ...x, likedByMe: !x.likedByMe, likeCount: x.likeCount + (x.likedByMe ? -1 : 1) }
      : x));
    api.likePost(p.id).then(r => {
      setPosts(list => list.map(x => x.id === p.id ? { ...x, likedByMe: r.liked, likeCount: r.likeCount } : x));
    }).catch(err => { toast(err.message, 'error'); load(scope); });
  }

  return (
    <div className="page feed-page">
      <header className="subbar">
        <div>
          <h2 className="brand-row"><img src="/logo.png" alt="" className="brand-logo-sm" /> UniMoment</h2>
          <div className="muted small">{user?.displayName} · {user?.universityName}</div>
        </div>
        <div className="top-actions"><Bell /></div>
      </header>

      <div className="scope-tabs">
        {SCOPES.map(s => (
          <button key={s.id} className={scope === s.id ? 'chip active' : 'chip'} onClick={() => setScope(s.id)}>
            {s.label}
          </button>
        ))}
      </div>

      {error && <div className="error">{error}</div>}
      {loading && (
        <div className="grid">
          {[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="skel skel-card" style={{ aspectRatio: '4/5' }} />)}
        </div>
      )}
      {!loading && posts.length === 0 && (
        <div className="center col empty">
          <div className="big-emoji">📭</div>
          <p>No posts {scope === 'own' ? 'from your university' : scope === 'other' ? 'from other universities' : ''} yet.<br />Be the first — tap <b>＋ Add</b>!</p>
        </div>
      )}

      <div className="grid">
        {posts.map(p => {
          const hrs = hoursLeft(p.expiresAt);
          return (
            <div className="card" key={p.id} onClick={() => nav(`/post/${p.id}`)} style={{ cursor: 'pointer' }}>
              <div className="card-img">
                <PostImage post={p} thumb />
                <PostMenu post={p} isOwner={p.author.id === user?.id} compact
                  onDeleted={() => setPosts(x => x.filter(y => y.id !== p.id))}
                  onEdit={() => nav(`/post/${p.id}?edit=1`)} />
              </div>
              <div className="card-body">
                <div className="row between">
                  <button className="link" onClick={e => { e.stopPropagation(); nav(`/user/${p.author.id}`); }}>
                    <span className="author">{p.author.displayName}</span>
                  </button>
                  <span className={`ttl ${hrs < 2 ? 'urgent' : ''}`}>{hrs.toFixed(1)}h left</span>
                </div>
                <div className="uni small muted">{p.university.name}</div>
                {p.caption && <div className="caption">{p.caption}</div>}
                {p.textOverlay && <div className="overlay-note">“{p.textOverlay}”</div>}
                <div className="post-actions">
                  <button className={`like-btn${p.likedByMe ? ' liked' : ''}`} onClick={e => toggleLike(p, e)}>
                    <span className="heart">{p.likedByMe ? '❤️' : '🤍'}</span>
                    {p.likeCount > 0 && <span>{p.likeCount}</span>}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div ref={sentinel} style={{ height: 1 }} />
      {!done && !loading && posts.length > 0 && <div className="center" style={{ padding: '18px 0' }}><div className="spinner" style={{ width: 26, height: 26, borderWidth: 2 }} /></div>}
    </div>
  );
}
