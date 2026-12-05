import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, UniSuggestion } from '../api';
import { useSession } from '../App';

export default function AuthPage() {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [uniQuery, setUniQuery] = useState('');
  const [uni, setUni] = useState<UniSuggestion | null>(null);
  const [suggestions, setSuggestions] = useState<UniSuggestion[]>([]);
  const [showSug, setShowSug] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { setUser } = useSession();
  const nav = useNavigate();
  const debRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // close suggestions on outside click
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setShowSug(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  function onUniType(v: string) {
    setUniQuery(v); setUni(null); setShowSug(true);
    if (debRef.current) clearTimeout(debRef.current);
    if (v.trim().length < 2) { setSuggestions([]); return; }
    debRef.current = setTimeout(async () => {
      try {
        const r = await api.uniSearch(v.trim());
        setSuggestions(r.results);
      } catch { setSuggestions([]); }
    }, 250);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const r = mode === 'signup'
        ? await api.signup({
            username, displayName, password,
            uniName: uni!.name, uniCountry: uni!.country,
          })
        : await api.login({ username, password });
      localStorage.setItem('cs_token', r.token);
      const me = await api.me();
      if (me.user) {
        setUser({ ...me.user, universityName: me.user.universityName, universityCountry: me.user.universityCountry });
        nav('/');
      }
    } catch (err: any) {
      setError(err.message);
    } finally { setBusy(false); }
  }

  const uniMissing = mode === 'signup' && !uni;

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="brand">
          <img src="/logo.png" alt="" className="brand-logo" />
          <h1>UniMoment</h1>
        </div>
        <p className="muted tagline">See what's happening around you?</p>
        <div className="tabs">
          <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); }}>Log in</button>
          <button type="button" className={mode === 'signup' ? 'active' : ''} onClick={() => { setMode('signup'); setError(''); }}>Sign up</button>
        </div>
        <form onSubmit={submit}>
          <input placeholder="Username" value={username} onChange={e => setUsername(e.target.value)} required autoComplete="username" />
          {mode === 'signup' && (
            <>
              <input placeholder="Display name" value={displayName} onChange={e => setDisplayName(e.target.value)} required />
              <div className="uni-picker" ref={boxRef}>
                {uni ? (
                  <div className="uni-selected">
                    <span>🎓 <b>{uni.name}</b>{uni.country ? ` — ${uni.country}` : ''}</span>
                    <button type="button" className="ghost small-btn" onClick={() => { setUni(null); setUniQuery(''); }}>Change</button>
                  </div>
                ) : (
                  <>
                    <input placeholder="Search your university…" value={uniQuery}
                      onChange={e => onUniType(e.target.value)}
                      onFocus={() => uniQuery.trim().length >= 2 && setShowSug(true)}
                      autoComplete="off" />
                    {showSug && suggestions.length > 0 && (
                      <div className="uni-suggest">
                        {suggestions.map(s => (
                          <button type="button" key={s.name + s.country} className="uni-suggest-item"
                            onClick={() => { setUni(s); setUniQuery(''); setShowSug(false); setSuggestions([]); }}>
                            <span>{s.name}</span>
                            {s.country && <span className="muted small">{s.country}</span>}
                          </button>
                        ))}
                      </div>
                    )}
                    {showSug && uniQuery.trim().length >= 2 && suggestions.length === 0 && (
                      <div className="uni-suggest">
                        <div className="menu-note">No matches — try a different spelling</div>
                        <button type="button" className="uni-suggest-item"
                          onClick={() => { setUni({ name: uniQuery.trim(), country: '' }); setUniQuery(''); setShowSug(false); }}>
                          <span>＋ Use “{uniQuery.trim()}” anyway</span>
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}
          <input placeholder="Password" type="password" value={password} onChange={e => setPassword(e.target.value)} required autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          {error && <div className="error">{error}</div>}
          <button className="primary" disabled={busy || uniMissing}>{busy ? '...' : mode === 'login' ? 'Log in' : 'Create account'}</button>
        </form>
        <p className="built-by">Built by <b>Ahmed</b></p>
      </div>
    </div>
  );
}
