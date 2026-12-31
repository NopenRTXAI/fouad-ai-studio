'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { AuthLayout } from '@/components/AuthLayout';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/lib/auth-context';
import { api, errorMessage } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

const S = {
  en: { title: 'Welcome back', subtitle: 'Sign in to your studio', email: 'Email', password: 'Password', submit: 'Sign in', error: 'Could not sign you in', show: 'Show password', redirecting: 'Signed in — opening your studio…' },
  ar: { title: 'مرحباً بعودتك', subtitle: 'سجّل الدخول إلى الاستوديو', email: 'البريد الإلكتروني', password: 'كلمة المرور', submit: 'تسجيل الدخول', error: 'تعذّر تسجيل الدخول', show: 'إظهار كلمة المرور', redirecting: 'تم تسجيل الدخول — جارٍ فتح الاستوديو…' },
} as const;

export default function LoginPage() {
  const { user, loading, setupRequired, refresh } = useAuth();
  const { lang } = useI18n();
  const s = S[lang];
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [next, setNext] = useState('/');

  useEffect(() => {
    const n = new URLSearchParams(window.location.search).get('next');
    if (n && n.startsWith('/')) setNext(n);
  }, []);
  useEffect(() => {
    if (loading) return;
    if (setupRequired) router.replace('/setup');
    else if (user) router.replace(next);
  }, [user, loading, setupRequired, router, next]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/auth/login', { email, password });
      await refresh();
      router.replace(next);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title={s.title} subtitle={s.subtitle}>
      <form onSubmit={submit} className="space-y-4">
        <Input label={s.email} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" dir="ltr" />
        <Input
          label={s.password}
          type={show ? 'text' : 'password'}
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          dir="ltr"
          right={
            <button type="button" onClick={() => setShow((v) => !v)} aria-label={s.show} className="cursor-pointer text-mist-500 hover:text-white">
              {show ? <EyeOff /> : <Eye />}
            </button>
          }
        />
        {error && (
          <p className="rounded-xl border border-danger-500/30 bg-danger-500/10 px-3 py-2 text-xs text-danger-400">
            <span className="font-semibold">{s.error}: </span>
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" size="lg" block loading={busy} icon={busy ? undefined : undefined}>
          {busy ? s.redirecting : s.submit}
        </Button>
        {!busy && !error && <p className="text-center text-xs text-mist-500" />}
      </form>
      {busy && (
        <div className="mt-4 flex justify-center">
          <Loader2 className="h-4 w-4 animate-spin text-brand-400" />
        </div>
      )}
    </AuthLayout>
  );
}
