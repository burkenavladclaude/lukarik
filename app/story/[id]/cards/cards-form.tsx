'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import { CardFields, WorldFields } from '@/components/cards';
import { Banner, errorText, Segments, send } from '@/components/ui';
import type { Card, World } from '@/lib/types';

const TABS = [['world', 'Мир'], ['player', 'Мой'], ['ai', 'ИИ']] as const;

export function CardsForm({ storyId, children, ...initial }: {
  storyId: string; world: World; player: Card; ai: Card; children: ReactNode;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('world');
  const [form, setForm] = useState({ world: initial.world, player: initial.player, ai: initial.ai });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await send(`/api/story/${storyId}/cards`, 'PUT', form);
      router.push(`/story/${storyId}`);
      router.refresh();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <>
      <Banner text={error} onClose={() => setError('')} />
      <main className="page stack">
        <h1>Карточки</h1>
        <Segments label="Что править" value={tab} options={TABS} onChange={setTab} />
        <form className="stack" onSubmit={save}>
          {tab === 'world' && <WorldFields value={form.world} onChange={(world) => setForm({ ...form, world })} />}
          {tab === 'player' && <CardFields owner="player" value={form.player} onChange={(player) => setForm({ ...form, player })} />}
          {tab === 'ai' && <CardFields owner="ai" value={form.ai} onChange={(ai) => setForm({ ...form, ai })} />}
          <div className="row">
            <Link className="btn" href={`/story/${storyId}`}>Отмена</Link>
            <button className="btn primary" disabled={busy}>Сохранить</button>
          </div>
        </form>
        {children}
      </main>
    </>
  );
}
