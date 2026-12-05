import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, Post, hoursLeft } from '../api';
import { useSession } from '../App';
import Bell from '../components/Bell';
import PostImage from '../components/PostImage';
import PostMenu from '../components/PostMenu';

type Scope = 'own' | 'other' | 'all';
const SCOPES: { id: Scope; label: string }[] = [
  { id: 'own', label: 'My University' },
  { id: 'other', label: 'Other Universities' },
  { id: 'all', label: 'Everyone' },
];

export default function FeedPage() {
  const { user } = useSession();
  const [scope, setScope] = useState<Scope>('own');
  const [posts, setPosts] = useState<Post[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const nav = useNavigate();

  const load = useCallback(async (s: Scope) => {
    setLoading(true); setError('');
    try {
      const r = await api.feed(s);
      setPosts(r.posts);
    } catch (e: any) { setError(e.message); }
    setLoading(false);
  }, []);

  useEffect(() => { load(scope); }, [scope, load]);

  return (
    <div className="page feed-page">
      <header className="subbar">
        <div>
          <h2>CampusSnap</h2>
          <div className="muted small">{user?.displayName} · {user?.universityName}</div>
        </div>
        <div className="top-actions">
          <Bell />
        </div>
      </header>

      <div className="scope-tabs">
        {SCOPES.map(s => (
          <button key={s.id} className={scope === s.id ? 'chip active' : 'chip'} onClick={() => setScope(s.id)}>
            {s.label}
          </button>
        ))}
      </div>

      {error && <div className="error center">{error}</div>}
      {loading && <div className="center"><div className="spinner" /></div>}
      {!loading && posts.length === 0 && (
        <div className="center col empty">
          <div style={{ fontSize: 48 }}>📭</div>
          <p>No posts {scope === 'own' ? 'from your university' : scope === 'other' ? 'from other universities' : ''} yet.<br />Be the first — tap <b>＋ Add</b>!</p>
        </div>
      )}

      <div className="grid">
        {posts.map(p => {
          const hrs = hoursLeft(p.expiresAt);
          return (
            <div className="card" key={p.id} onClick={() => nav(`/post/${p.id}`)} style={{ cursor: 'pointer' }}>
              <div className="card-img">
                <PostImage post={p} />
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
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
