'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Banner, errorText, Field, Segments, send } from '@/components/ui';
import type { Style } from '@/lib/types';

const LEVELS = [[0, '0'], [1, '1'], [2, '2'], [3, '3']] as const;

export function SettingsForm({ storyId, initial, second, dailyPosts }: {
  storyId: string; initial: Style; second: boolean; dailyPosts: number;
}) {
  const router = useRouter();
  const [style, setStyle] = useState(initial);
  const [stops, setStops] = useState(initial.stops.join('\n'));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Style>(key: K) => (value: Style[K]) => setStyle({ ...style, [key]: value });

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await send(`/api/story/${storyId}/settings`, 'PUT', { ...style, stops: stops.split('\n') });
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
      <main className="page">
        <header className="bar"><h1>Настройки</h1></header>
        <form className="stack" onSubmit={save}>
          <div className="field">
            <span>Кто отвечает</span>
            <Segments label="Кто отвечает" value={style.mode} onChange={set('mode')} options={[['character', 'Персонаж'], ['world', 'Мир']]} />
          </div>
          <div className="field">
            <span>Лицо повествования</span>
            <Segments label="Лицо повествования" value={style.person} onChange={set('person')} options={[['third', 'Третье'], ['first', 'Первое']]} />
          </div>
          <div className="field">
            <span>Длина поста, слов</span>
            <Segments label="Длина поста" value={style.length} onChange={set('length')} options={[['short', '80-140'], ['medium', '180-260'], ['long', '350-500']]} />
            <p className="dim">Ответов в день: {dailyPosts}. «Переписать» тоже считается.</p>
          </div>
          <div className="field">
            <span>Стиль</span>
            <Segments label="Стиль" value={style.literary} onChange={set('literary')} options={[[1, 'Свободный'], [2, 'Средний'], [3, 'Литературный']]} />
          </div>
          <div className="field">
            <span>Романтика</span>
            <Segments label="Романтика" value={style.romance} onChange={set('romance')} options={LEVELS} />
          </div>
          <div className="field">
            <span>Драма</span>
            <Segments label="Драма" value={style.drama} onChange={set('drama')} options={LEVELS} />
          </div>
          <Field label="Стоп-темы, каждая с новой строки" long value={stops} onChange={setStops} />
          <div className="field">
            <span>Модель</span>
            {second
              ? <Segments label="Модель" value={style.provider} onChange={set('provider')} options={[['gemini', 'Основная'], ['openrouter', 'Вторая']]} />
              : <p className="dim">Работает основная. Вторая на сервере не подключена.</p>}
            <p className="dim">Свободы здесь больше, чем в обычных чатах, но не полная: некоторые сцены модели не пишут. Если основная откажется, ответит вторая, когда она подключена.</p>
          </div>
          <div className="row">
            <Link className="btn" href={`/story/${storyId}`}>Отмена</Link>
            <button className="btn primary" disabled={busy}>Сохранить</button>
          </div>
        </form>
      </main>
    </>
  );
}
