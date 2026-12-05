import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, University } from '../api';
import { useSession } from '../App';

export default function AuthPage() {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [uniId, setUniId] = useState<number>(0);
  const [unis, setUnis] = useState<University[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { setUser } = useSession();
  const nav = useNavigate();

  useEffect(() => { api.universities().then(setUnis).catch(() => {}); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const r = mode === 'signup'
        ? await api.signup({ username, displayName, password, universityId: uniId })
        : await api.login({ username, password });
      localStorage.setItem('cs_token', r.token);
      const me = await api.me();
      if (me.user) { setUser({ ...me.user, universityName: me.user.universityName }); nav('/'); }
    } catch (err: any) {
      setError(err.message);
    } finally { setBusy(false); }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <h1>🎓 CampusSnap</h1>
        <p className="muted tagline">See what's happening on your campus — posts vanish after 24h.</p>
        <div className="tabs">
          <button className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>Log in</button>
          <button className={mode === 'signup' ? 'active' : ''} onClick={() => setMode('signup')}>Sign up</button>
        </div>
        <form onSubmit={submit}>
          <input placeholder="Username" value={username} onChange={e => setUsername(e.target.value)} required />
          {mode === 'signup' && (
            <>
              <input placeholder="Display name" value={displayName} onChange={e => setDisplayName(e.target.value)} required />
              <select value={uniId} onChange={e => setUniId(+e.target.value)} required>
                <option value={0}>— Pick your university —</option>
                {unis.map(u => <option key={u.id} value={u.id}>{u.name} ({u.city})</option>)}
              </select>
            </>
          )}
          <input placeholder="Password" type="password" value={password} onChange={e => setPassword(e.target.value)} required />
          {error && <div className="error">{error}</div>}
          <button className="primary" disabled={busy}>{busy ? '...' : mode === 'login' ? 'Log in' : 'Create account'}</button>
        </form>
      </div>
    </div>
  );
}
