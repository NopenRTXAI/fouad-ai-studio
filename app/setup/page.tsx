'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import { AuthLayout } from '@/components/AuthLayout';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/lib/auth-context';
import { api, errorMessage } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

const S = {
  en: {
    title: 'Create your studio account',
    subtitle: 'First launch — set up the administrator account',
    name: 'Full name',
    email: 'Email',
    password: 'Password (10+ characters)',
    confirm: 'Confirm password',
    submit: 'Create account & sign in',
    mismatch: 'Passwords do not match',
    error: 'Could not create the account',
    done: 'Account created — opening your studio…',
  },
  ar: {
    title: 'أنشئ حساب الاستوديو',
    subtitle: 'التشغيل الأول — إعداد حساب المدير',
    name: 'الاسم الكامل',
    email: 'البريد الإلكتروني',
    password: 'كلمة المرور (10 أحرف على الأقل)',
    confirm: 'تأكيد كلمة المرور',
    submit: 'إنشاء الحساب وتسجيل الدخول',
    mismatch: 'كلمتا المرور غير متطابقتين',
    error: 'تعذّر إنشاء الحساب',
    done: 'تم إنشاء الحساب — جارٍ فتح الاستوديو…',
  },
} as const;

export default function SetupPage() {
  const { user, loading, setupRequired, refresh } = useAuth();
  const { lang } = useI18n();
  const s = S[lang];
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!setupRequired && !user) router.replace('/login');
    if (user) router.replace('/');
  }, [user, loading, setupRequired, router]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (password !== confirm) {
      setError(s.mismatch);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/auth/setup', { name, email, password });
      await refresh();
      router.replace('/');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title={s.title} subtitle={s.subtitle}>
      <form onSubmit={submit} className="space-y-4">
        <Input label={s.name} required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        <Input label={s.email} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" dir="ltr" placeholder="you@example.com" />
        <Input
          label={s.password}
          type={show ? 'text' : 'password'}
          required
          minLength={10}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          dir="ltr"
          right={
            <button type="button" onClick={() => setShow((v) => !v)} aria-label="Show password" className="cursor-pointer text-mist-500 hover:text-white">
              {show ? <EyeOff /> : <Eye />}
            </button>
          }
        />
        <Input label={s.confirm} type={show ? 'text' : 'password'} required value={confirm} onChange={(e) => setConfirm(e.target.value)} dir="ltr" />
        {error && (
          <p className="rounded-xl border border-danger-500/30 bg-danger-500/10 px-3 py-2 text-xs text-danger-400">
            {error.startsWith(s.mismatch) ? error : `${s.error}: ${error}`}
          </p>
        )}
        <Button type="submit" variant="primary" size="lg" block loading={busy}>
          {busy ? s.done : s.submit}
        </Button>
      </form>
    </AuthLayout>
  );
}
