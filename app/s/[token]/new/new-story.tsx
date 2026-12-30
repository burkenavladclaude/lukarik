'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CardFields, WorldFields } from '@/components/cards';
import { Banner, errorText, send, useSaved } from '@/components/ui';
import { EMPTY_CARD } from '@/lib/types';

const EMPTY = { step: 0, world: { title: '', world: '', rules: '' }, player: EMPTY_CARD, ai: EMPTY_CARD };
const TITLES = ['Мир', 'Мой персонаж', 'Персонаж ИИ'];

export function NewStory({ home }: { home: string }) {
  const router = useRouter();
  const [form, setForm, clear] = useSaved('lukarik:new', EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const last = form.step === TITLES.length - 1;

  const go = (step: number) => {
    setForm({ ...form, step });
    window.scrollTo(0, 0);
  };

  async function submit() {
    if (!last) return go(form.step + 1);
    setBusy(true);
    setError('');
    try {
      const { id } = await send<{ id: string }>('/api/stories', 'POST', { world: form.world, player: form.player, ai: form.ai });
      clear();
      router.replace(`/story/${id}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <>
      <Banner text={error} onClose={() => setError('')} />
      <main className="page">
        <header className="bar">
          <h1>{TITLES[form.step]}</h1>
          <span className="dim">Шаг {form.step + 1} из {TITLES.length}</span>
        </header>
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          {form.step === 0 && <WorldFields value={form.world} onChange={(world) => setForm({ ...form, world })} />}
          {form.step === 1 && <CardFields owner="player" value={form.player} onChange={(player) => setForm({ ...form, player })} />}
          {form.step === 2 && <CardFields owner="ai" value={form.ai} onChange={(ai) => setForm({ ...form, ai })} />}
          <p className="dim">Все поля можно оставить пустыми и заполнить позже в карточках.</p>
          <div className="row">
            {form.step === 0
              ? <Link className="btn" href={home}>Отмена</Link>
              : <button type="button" className="btn" disabled={busy} onClick={() => go(form.step - 1)}>Назад</button>}
            <button type="submit" className="btn primary" disabled={busy}>{last ? 'Создать' : 'Дальше'}</button>
          </div>
        </form>
      </main>
    </>
  );
}
