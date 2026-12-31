'use client';

import { useState, type FormEvent } from 'react';
import { LogOut } from 'lucide-react';
import { Badge, Button, Card, Input, useToast } from '@/components/ui';
import { PageHeader } from '@/components/Shell';
import { api, errorMessage, formatDate } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n, useStrings } from '@/lib/i18n';
import type { Lang } from '@/lib/types';
import { ACCOUNT } from './strings';

export default function AccountSettingsPage() {
  const { lang, t, setLang } = useI18n();
  const { s } = useStrings(ACCOUNT);
  const { user, refresh, signOut } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await api.patch('/api/account', { name, email });
      await refresh();
      toast.success(s.profileSaved);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (next !== confirm) {
      toast.error(s.mismatch);
      return;
    }
    setSavingPw(true);
    try {
      await api.post('/api/account/password', { current, next });
      toast.success(s.passwordChanged);
      setCurrent('');
      setNext('');
      setConfirm('');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={s.eyebrow} title={s.title} subtitle={s.subtitle} />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title={s.profile}>
          <form onSubmit={saveProfile} className="space-y-4">
            <Input label={s.name} value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
            <Input label={s.email} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required dir="ltr" />
            <Button type="submit" variant="primary" loading={savingProfile}>{s.saveProfile}</Button>
          </form>
        </Card>
        <Card title={s.language} description={s.languageHint}>
          <div className="grid grid-cols-2 gap-3">
            {(['en', 'ar'] as Lang[]).map((l) => (
              <button key={l} type="button" onClick={() => setLang(l)} className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl border p-4 transition ${lang === l ? 'border-brand-400/60 bg-brand-500/15 text-white' : 'border-white/[0.08] bg-white/[0.02] text-mist-300 hover:border-white/20'}`}>
                <span className="font-display text-sm font-semibold">{l === 'en' ? s.langEn : s.langAr}</span>
                <span className="text-[11px] text-mist-500">{l === 'en' ? 'LTR · English' : 'RTL · العربية'}</span>
              </button>
            ))}
          </div>
        </Card>
        <Card title={s.password}>
          <form onSubmit={changePassword} className="space-y-4">
            <Input label={s.current} type="password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoComplete="current-password" dir="ltr" />
            <Input label={s.next} type="password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={10} autoComplete="new-password" dir="ltr" />
            <Input label={s.confirm} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={10} autoComplete="new-password" dir="ltr" />
            <Button type="submit" variant="primary" loading={savingPw}>{s.changePassword}</Button>
          </form>
        </Card>
        <Card title={s.session}>
          <div className="space-y-3 text-sm">
            <p className="text-mist-200">{s.signedInAs}: <span className="font-medium text-white">{user?.name}</span> <span className="text-xs text-mist-500" dir="ltr">({user?.email})</span></p>
            <p className="flex items-center gap-2 text-xs text-mist-400">{s.role}: <Badge tone={user?.role === 'admin' ? 'brand' : 'neutral'}>{user?.role === 'admin' ? s.admin : s.member}</Badge></p>
            <p className="text-xs text-mist-500">{s.memberSince} {user ? formatDate(user.createdAt, lang) : '—'}</p>
            <Button variant="outline" icon={<LogOut />} onClick={() => void signOut()}>{s.signOut}</Button>
            <p className="text-[11px] text-mist-500">{s.signOutMsg}</p>
          </div>
        </Card>
      </div>
    </div>
  );
}
