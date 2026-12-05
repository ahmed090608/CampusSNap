import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Bell from '../components/Bell';
import { api, Post } from '../api';
import { toast } from '../components/Toast';
import { useSession } from '../App';
import PostImage from '../components/PostImage';

export default function ProfilePage() {
  const { id } = useParams();
  const { user, setUser } = useSession();
  const nav = useNavigate();
  const isMe = !id || +id === user?.id;
  const [profile, setProfile] = useState<any>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    const uid = isMe ? user!.id : +id!;
    if (isMe) {
      setProfile({ displayName: user!.displayName, username: user!.username,
        universityName: user!.universityName, universityCountry: user!.universityCountry });
      setName(user!.displayName);
    } else {
      api.user(uid).then(r => { setProfile(r.user); setName(r.user.displayName); }).catch(() => nav('/'));
    }
    api.userPosts(uid).then(r => setPosts(r.posts)).catch(() => {});
  }, [id, isMe, user, nav]);

  async function saveName() {
    const n = name.trim();
    if (!n) return;
    try {
      await api.updateMe(n);
      const me = await api.me();
      if (me.user) setUser({ ...me.user, universityName: me.user.universityName });
      setEditing(false);
    } catch (e: any) { toast(e.message, 'error'); }
  }

  async function message() {
    try {
      const r = await api.openChat(profile.id ?? +id!);
      nav(`/chat/${r.chat.id}`);
    } catch (e: any) { toast(e.message, 'error'); }
  }

  if (!profile) return <div className="center"><div className="spinner" /></div>;

  return (
    <div className="page">
      <header className="subbar"><h2>{isMe ? 'My Profile' : profile.displayName}</h2><Bell /></header>
      <div className="profile-card">
        <div className="avatar big">{profile.displayName[0].toUpperCase()}</div>
        <div>
          {editing ? (
            <span className="row">
              <input value={name} onChange={e => setName(e.target.value)} maxLength={50} />
              <button className="primary small-btn" onClick={saveName}>Save</button>
              <button className="ghost small-btn" onClick={() => setEditing(false)}>Cancel</button>
            </span>
          ) : (
            <>
              <h3>{profile.displayName}</h3>
              <div className="muted small">@{profile.username} · {profile.universityName}{profile.universityCountry ? `, ${profile.universityCountry}` : ''}</div>
            </>
          )}
        </div>
        {!isMe && <button className="primary" onClick={message}>Message</button>}
        {isMe && !editing && <button className="ghost" onClick={() => setEditing(true)}>Edit name</button>}
      </div>

      {isMe && (<>
        <div className="account-card">
          <div>
            <b>Account</b>
            <div className="muted small">Signed in as @{profile.username}</div>
          </div>
          <span className="row">
            <button className="ghost small-btn" onClick={() => nav('/about')}>About</button>
            <button className="ghost small-btn" onClick={() => {
            localStorage.removeItem('cs_token');
            setUser(null);
            nav('/auth');
            }}>Log out</button>
          </span>
        </div>
        <button className="ghost danger-btn delete-acct" onClick={async () => {
          if (!window.confirm('Delete your account? This permanently removes your profile, posts, messages and likes. This cannot be undone.')) return;
          try {
            await api.deleteMe();
            localStorage.removeItem('cs_token');
            setUser(null);
            nav('/auth');
            toast('Account deleted.');
          } catch (e: any) { toast(e.message); }
        }}>Delete account</button>
      </>)}

      <h3 className="section">Posts ({posts.length})</h3>
      {posts.length === 0 && <p className="muted">No posts yet — they vanish after 24h!</p>}
      <div className="grid">
        {posts.map(p => (
          <div className="card" key={p.id} onClick={() => nav(`/post/${p.id}`)} style={{ cursor: 'pointer' }}>
            <div className="card-img"><PostImage post={p} thumb /></div>
          </div>
        ))}
      </div>
    </div>
  );
}
