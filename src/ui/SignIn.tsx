import { Heart } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { loadFirebase, signIn } from '../data/session';
import { errorCode } from '../data/task-store';
import { useTheme } from '../lib/theme';
import { cn } from '../lib/util';

type Mode = 'signIn' | 'signUp' | 'reset';

// Plain words, and nothing that shows whether an account exists
function explain(error: unknown, mode: Mode): string {
  switch (errorCode(error)) {
    case 'auth/network-request-failed':
      return "Can't reach the server. Check your internet connection and try again.";
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a few minutes and try again.';
    case 'auth/invalid-email':
      return "That email address doesn't look right.";
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return 'Choose a longer password, with at least 6 characters.';
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/user-disabled':
      return "That email and password don't match. Try again, or reset your password.";
    case 'auth/email-already-in-use':
      return "Couldn't create an account with this email. If you already have one, sign in or reset your password.";
    default:
      if (mode === 'signUp') return "Couldn't create your account. Please try again.";
      if (mode === 'reset') return "Couldn't send the email. Please try again.";
      return "Couldn't sign you in. Please try again.";
  }
}

const COPY = {
  signIn: { title: 'Welcome back', action: 'Sign in', busy: 'Signing in...' },
  signUp: { title: 'Create your account', action: 'Create account', busy: 'Creating your account...' },
  reset: { title: 'Reset your password', action: 'Email me a link', busy: 'Sending...' },
};

export function SignIn({ ended }: { ended: boolean }) {
  const [mode, setMode] = useState<Mode>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!busy) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(timer);
  }, [busy]);

  const change = (next: Mode) => {
    setMode(next);
    setError('');
    setSentTo('');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    setSentTo('');
    setBusy(true);
    try {
      if (mode === 'reset') {
        const { resetPassword } = await loadFirebase();
        await resetPassword(email).catch((err) => {
          if (errorCode(err) !== 'auth/user-not-found') throw err;
        });
        setSentTo(email);
      } else {
        await signIn(email, password, mode === 'signUp');
      }
    } catch (err) {
      setError(explain(err, mode));
    } finally {
      setBusy(false);
    }
  };

  const copy = COPY[mode];
  const classic = useTheme() === 'classic';
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 pb-[calc(var(--bottom)+2rem)] pt-[calc(var(--top)+2rem)]">
      <div className={cn('flex items-center gap-3', classic ? 'mb-6 flex-col text-center' : 'mb-8')}>
        <span className={cn('brand-mark grid place-items-center rounded-2xl bg-brand text-on-brand', classic ? 'size-16' : 'size-12')}>
          <Heart size={24} fill="currentColor" />
        </span>
        <span className="text-2xl font-bold">Assignify</span>
        {classic && <span className="-mt-2 text-soft">Stay organized, stay sweet ✨</span>}
      </div>

      <h1 className="text-3xl font-bold tracking-tight">{copy.title}</h1>
      {ended && mode === 'signIn' && (
        <p className="mt-2 text-soft">Your session ended. Sign in again to see your tasks. Nothing was lost.</p>
      )}
      {mode === 'reset' && <p className="mt-2 text-soft">We'll email you a link to choose a new one.</p>}

      <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
        <label className="font-semibold">
          Email
          <input
            className="field mt-1.5" type="email" name="email" autoComplete="email" inputMode="email" required
            value={email} onChange={(e) => setEmail(e.target.value.trim())}
          />
        </label>
        {mode !== 'reset' && (
          <label className="font-semibold">
            Password
            <input
              className="field mt-1.5" type="password" name="password" required minLength={6}
              autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'}
              value={password} onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        )}
        {error && <p role="alert" className="font-semibold text-danger">{error}</p>}
        {sentTo && (
          <p role="status" className="rounded-2xl bg-good-bg p-4 font-semibold text-good">
            If there's an account for {sentTo}, a reset link is on its way. Check your spam folder too.
          </p>
        )}
        <button type="submit" disabled={busy} className="btn-main mt-2">{busy ? copy.busy : copy.action}</button>
        {slow && <p role="status" className="text-center text-soft">Still trying. Your connection looks slow.</p>}
      </form>

      <div className="mt-4 flex flex-col items-center">
        {mode === 'signIn' ? (
          <>
            <button className="btn text-brand-ink" onClick={() => change('reset')}>Forgot password?</button>
            <button className="btn text-brand-ink" onClick={() => change('signUp')}>New here? Create an account</button>
          </>
        ) : (
          <button className="btn text-brand-ink" onClick={() => change('signIn')}>Back to sign in</button>
        )}
      </div>
    </main>
  );
}
