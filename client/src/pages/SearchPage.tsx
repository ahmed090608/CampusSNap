import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Bell from '../components/Bell';
import { api, Post } from '../api';
import { toast } from '../components/Toast';
import PostImage from '../components/PostImage';

export default function SearchPage() {
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<any[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [searched, setSearched] = useState(false);
  const nav = useNavigate();

  async function run(e: React.FormEvent) {
    e.preventDefault();
    const query = q.trim();
    if (!query) return;
    try {
      const r = await api.search(query);
      setPeople(r.people); setPosts(r.posts); setSearched(true);
    } catch { setPeople([]); setPosts([]); setSearched(true); }
  }

  async function message(userId: number) {
    try {
      const r = await api.openChat(userId);
      nav(`/chat/${r.chat.id}`);
    } catch (e: any) { toast(e.message, 'error'); }
  }

  return (
    <div className="page">
      <header className="subbar"><h2>Search</h2><Bell /></header>
      <form className="search-bar" onSubmit={run}>
        <input placeholder="Search people, captions, #tags…" value={q} onChange={e => setQ(e.target.value)} />
        <button className="primary" type="submit">Search</button>
      </form>

      {searched && people.length === 0 && posts.length === 0 && (
        <p className="muted center">Nothing found for “{q}”.</p>
      )}

      {people.length > 0 && <h3 className="section">People</h3>}
      {people.map(p => (
        <div className="person-row" key={p.id}>
          <button className="link" onClick={() => nav(`/user/${p.id}`)}>
            <div className="avatar">{p.displayName[0].toUpperCase()}</div>
            <div>
              <b>{p.displayName}</b>
              <div className="muted small">@{p.username} · {p.universityName}</div>
            </div>
          </button>
          <button className="primary small-btn" onClick={() => message(p.id)}>Message</button>
        </div>
      ))}

      {posts.length > 0 && <h3 className="section">Posts</h3>}
      <div className="grid">
        {posts.map(p => (
          <div className="card" key={p.id} onClick={() => nav(`/post/${p.id}`)} style={{ cursor: 'pointer' }}>
            <div className="card-img"><PostImage post={p} thumb /></div>
            <div className="card-body">
              <b>{p.author.displayName}</b>
              <div className="muted small">{p.caption || p.university.name}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
