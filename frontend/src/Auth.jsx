import { useState } from 'react';
import { api } from './api.js';

export default function Auth({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      onAuth(await api(`/auth/${mode}`, { method: 'POST', body: { username, password } }));
    } catch (e2) {
      setErr(e2.message);
    }
    setBusy(false);
  };

  return (
    <div className="auth">
      <h1 className="logo">DERNIER</h1>
      <p className="muted">Il gioco di carte da liberarsi della mano.</p>
      <form className="panel" onSubmit={submit}>
        <h2>{mode === 'login' ? 'Accedi' : 'Crea account'}</h2>
        <input placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required />
        {err && <p className="err">{err}</p>}
        <button disabled={busy}>{mode === 'login' ? 'Entra' : 'Registrati'}</button>
        <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(''); }}>
          {mode === 'login' ? 'Non hai un account? Registrati' : 'Hai già un account? Accedi'}
        </button>
      </form>
    </div>
  );
}
