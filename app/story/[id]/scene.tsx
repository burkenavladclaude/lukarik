'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Banner, errorText, Field, Grow, Segments, send, useSaved } from '@/components/ui';
import type { Mode, Owner, SceneInfo, SceneView } from '@/lib/types';
import { useScene } from './use-scene';

const MODES = [['character', 'Персонаж'], ['world', 'Мир']] as const;

type Props = {
  home: string; storyId: string; title: string; names: Record<Owner, string>;
  mode: Mode; scenes: SceneInfo[]; initial: SceneView; past: boolean;
};

/** Держит высоту экрана равной видимой части, чтобы поле ввода стояло над клавиатурой и в iOS. */
function useKeyboardHeight() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const apply = () => {
      document.documentElement.style.setProperty('--app-height', `${viewport.height}px`);
      window.scrollTo(0, 0);
    };
    apply();
    viewport.addEventListener('resize', apply);
    return () => {
      viewport.removeEventListener('resize', apply);
      document.documentElement.style.removeProperty('--app-height');
    };
  }, []);
}

export function Scene({ home, storyId, title, names, mode: savedMode, scenes, initial, past }: Props) {
  const scene = useScene(storyId, initial);
  const [text, setText] = useSaved(`lukarik:post:${storyId}`, '');
  const [mode, setMode] = useState(savedMode);
  const [switching, setSwitching] = useState(false);
  const [menu, setMenu] = useState(false);
  const feed = useRef<HTMLDivElement>(null);
  const livePost = useRef<HTMLElement>(null);
  useKeyboardHeight();

  const draft = scene.posts.find((p) => p.status === 'draft');
  const last = scene.posts.at(-1);
  const writing = scene.live !== null;
  // Пока режим сохраняется, новый ответ не просим: он ушёл бы со старым.
  const busy = scene.busy || switching;

  // При входе показываем конец сцены, при новом ответе его начало: дальше человек читает сам.
  useEffect(() => { feed.current?.scrollTo(0, past ? 0 : feed.current.scrollHeight); }, [past]);
  useEffect(() => { if (writing) livePost.current?.scrollIntoView({ block: 'start' }); }, [writing]);

  async function changeMode(next: Mode) {
    setMode(next);
    setSwitching(true);
    try {
      await send(`/api/story/${storyId}/settings`, 'PUT', { mode: next });
    } catch (e) {
      setMode(mode);
      scene.setError(errorText(e));
    } finally {
      setSwitching(false);
    }
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (busy || draft || !text.trim()) return;
    if (await scene.post(text.trim())) setText('');
  }

  return (
    <div className="scene">
      <header className="scene-top">
        <div className="inner">
          <Link className="icon" href={home} aria-label="К списку ролок">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
          </Link>
          <div className="names">
            <strong>{title}</strong>
            <span className="dim">{[initial.scene.title, initial.scene.place].filter(Boolean).join(', ')}</span>
          </div>
          <button type="button" className="icon" aria-expanded={menu} aria-label="Меню ролки" onClick={() => setMenu(!menu)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
        </div>
        {menu && <Menu storyId={storyId} scenes={scenes} current={initial.scene.id} onError={scene.setError} onClose={() => setMenu(false)} />}
        <Banner text={scene.error} onClose={() => scene.setError('')} />
      </header>

      <div className="feed" ref={feed}>
        <div className="inner">
          {scene.posts.map((post) => (
            post.status === 'draft' ? (!writing && (
              <article key={post.id} className="post ai">
                <p className="author">{names.ai} · черновик</p>
                <Grow className="draft-text" aria-label="Черновик ответа" value={post.text} onChange={(e) => scene.editDraft(post.id, e.target.value)} />
                <div className="row">
                  <button type="button" className="btn" disabled={busy} onClick={() => void scene.reply()}>Переписать</button>
                  <button type="button" className="btn primary" disabled={busy} onClick={() => void scene.saveDraft(post.id, post.text)}>Сохранить</button>
                </div>
              </article>
            )) : (
              <article key={post.id} className={`post ${post.author}`}>
                <p className="author">{names[post.author]}</p>
                <div className="text">{post.text}</div>
              </article>
            )
          ))}
          {writing && (
            <article className="post ai live" ref={livePost} aria-busy="true">
              <p className="author writing">{names.ai} пишет</p>
              <div className="text">{scene.live}</div>
            </article>
          )}
          {!past && !writing && !draft && last?.author !== 'ai' && (
            <div className="empty">
              {!last && <p className="dim">Напишите первый пост или дайте начать персонажу ИИ.</p>}
              <button type="button" className="btn" disabled={busy} onClick={() => void scene.reply()}>
                {last ? 'Получить ответ' : 'Пусть начнёт ИИ'}
              </button>
            </div>
          )}
          {past && <div className="empty"><Link className="btn" href={`/story/${storyId}`}>К текущей сцене</Link></div>}
        </div>
      </div>

      {!past && (
        <form className="composer" onSubmit={submit}>
          <div className="inner">
            <div className="tools">
              <Segments label="Кто отвечает" value={mode} options={MODES} disabled={busy} onChange={(m) => void changeMode(m)} />
              <button type="button" className="btn" disabled={busy} onClick={() => void scene.reply(true)}>Поворот</button>
            </div>
            <div className="write">
              <Grow
                aria-label="Ваш пост"
                placeholder={draft ? 'Сначала сохраните черновик' : 'Ваш пост'}
                value={text}
                maxLength={20_000}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit(); }}
              />
              <button type="submit" className="send" aria-label="Отправить" disabled={busy || !!draft || !text.trim()}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6" /></svg>
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}

function Menu({ storyId, scenes, current, onError, onClose }: {
  storyId: string; scenes: SceneInfo[]; current: string; onError: (text: string) => void; onClose: () => void;
}) {
  const router = useRouter();
  const [form, setForm] = useState<{ title: string; place: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function start(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await send(`/api/story/${storyId}/scene`, 'POST', form);
      onClose();
      router.push(`/story/${storyId}`);
      router.refresh();
    } catch (e) {
      onError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <div className="menu">
      <nav className="grid" aria-label="Ролка">
        <Link className="btn" href={`/story/${storyId}/cards`}>Карточки</Link>
        <Link className="btn" href={`/story/${storyId}/settings`}>Настройки</Link>
        <a className="btn" href={`/api/story/${storyId}/export`} download>Экспорт</a>
        <button type="button" className="btn" aria-expanded={!!form} onClick={() => setForm(form ? null : { title: '', place: '' })}>Новая сцена</button>
      </nav>
      {form && (
        <form className="panel" onSubmit={start}>
          <Field label="Название" value={form.title} hint={`Сцена ${scenes.length + 1}`} onChange={(title) => setForm({ ...form, title })} />
          <Field label="Место и время" value={form.place} hint="Библиотека, поздний вечер" onChange={(place) => setForm({ ...form, place })} />
          <button className="btn primary" disabled={busy}>Начать сцену</button>
        </form>
      )}
      {scenes.length > 1 && (
        <nav className="scenes" aria-label="Сцены">
          {scenes.map((s) => (
            <Link key={s.id} href={`/story/${storyId}?scene=${s.id}`} aria-current={s.id === current ? 'page' : undefined}>
              {[s.title, s.place].filter(Boolean).join(', ')}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
