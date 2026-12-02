import { useState, type FormEvent } from 'react';
import { useSession } from '../store';
import { Modal } from './Layout';

export function AuthModal({ mode }: { mode: 'login' | 'register' }) {
  const s = useSession();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [over18, setOver18] = useState(false);
  const [terms, setTerms] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      if (mode === 'login') await s.login(username, password);
      else await s.register({ username, password, email: email || undefined, over18, acceptTerms: terms });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={mode === 'login' ? 'Log in' : 'Create account'} onClose={() => s.openModal(null)}>
      <form className="form" onSubmit={submit}>
        <label>
          Username
          <input autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} maxLength={20} />
        </label>
        {mode === 'register' && (
          <label>
            Email <span className="muted">(optional)</span>
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        )}
        <label>
          Password
          <input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === 'register' ? 10 : 1} />
        </label>
        {mode === 'register' && (
          <>
            <label className="check">
              <input type="checkbox" checked={over18} onChange={(e) => setOver18(e.target.checked)} />
              I am at least 18 and of legal gambling age where I live.
            </label>
            <label className="check">
              <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
              I accept the terms and the responsible gaming policy.
            </label>
          </>
        )}
        {err && <p className="error">{err}</p>}
        <button className="btn btn-blue btn-block" disabled={busy}>{mode === 'login' ? 'Log in' : 'Register'}</button>
        <p className="muted center">
          {mode === 'login' ? 'New here? ' : 'Already registered? '}
          <button type="button" className="link" onClick={() => s.openModal(mode === 'login' ? 'register' : 'login')}>
            {mode === 'login' ? 'Create an account' : 'Log in'}
          </button>
        </p>
      </form>
    </Modal>
  );
}
