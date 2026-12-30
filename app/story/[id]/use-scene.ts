'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { errorText, OFFLINE, send } from '@/components/ui';
import type { StreamEvent } from '@/lib/generate';
import type { Post, SceneView } from '@/lib/types';

// crypto.randomUUID есть только на HTTPS, а с телефона по локальной сети удобно проверять и без него.
function uuid(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Состояние сцены: посты, живой текст ответа, черновик и ошибки. */
export function useScene(storyId: string, initial: SceneView) {
  const api = `/api/story/${storyId}`;
  const [posts, setPosts] = useState<Post[]>(initial.posts);
  const [live, setLive] = useState<string | null>(initial.generating ? '' : null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  // Номер неотправленного поста: повторная отправка того же текста не создаёт второй.
  const pending = useRef<{ id: string; text: string } | null>(null);
  const autosave = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const refresh = useCallback(async () => {
    const view = await send<SceneView>(`${api}/scene`, 'GET');
    if (view.scene.id !== initial.scene.id) return location.reload();
    setPosts(view.posts);
    setLive((was) => (view.generating ? (was ?? '') : null));
  }, [api, initial.scene.id]);

  // Поток мог оборваться: экран погас, вкладку перезагрузили. Ответ дописывается на сервере, ждём его там.
  const [waiting, setWaiting] = useState(initial.generating);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      refresh().catch(() => { /* сеть вернётся, спросим ещё раз */ });
    }, 3000);
    return () => clearInterval(timer);
  }, [waiting, refresh]);
  useEffect(() => { if (live === null) setWaiting(false); }, [live]);

  const reply = useCallback(async (turn = false) => {
    clearTimeout(autosave.current);
    setError('');
    setLive('');
    let response: Response;
    try {
      response = await (turn
        ? fetch('/api/turn', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ storyId }) })
        : fetch(`${api}/reply`, { method: 'POST' }));
    } catch {
      setLive(null);
      return setError(OFFLINE);
    }
    if (!response.ok || !response.body) {
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      setLive(null);
      return setError(data?.error || 'Сервер не ответил. Попробуйте ещё раз.');
    }
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) throw new Error('поток закончился без итога');
        const lines = (buffer + value).split('\n');
        buffer = lines.pop()!;
        for (const line of lines) {
          const event = JSON.parse(line) as StreamEvent;
          if (event.type === 'text') setLive((text) => (text ?? '') + event.text);
          else if (event.type === 'reset') setLive('');
          else {
            if (event.type === 'done') setPosts((all) => [...all.filter((p) => p.status === 'final'), event.post]);
            else setError(event.error);
            return setLive(null);
          }
        }
      }
    } catch {
      setWaiting(true);
    }
  }, [api, storyId]);

  const post = useCallback(async (text: string): Promise<boolean> => {
    if (pending.current?.text !== text) pending.current = { id: uuid(), text };
    const { id } = pending.current;
    setError('');
    setSaving(true);
    try {
      await send(`${api}/post`, 'POST', { id, text });
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setSaving(false);
    }
    pending.current = null;
    setPosts((all) => [...all, { id, author: 'player', text, position: (all.at(-1)?.position ?? 0) + 1, status: 'final' }]);
    void reply();
    return true;
  }, [api, reply]);

  const editDraft = useCallback((id: string, text: string) => {
    setPosts((all) => all.map((p) => (p.id === id ? { ...p, text } : p)));
    clearTimeout(autosave.current);
    if (text.trim()) {
      autosave.current = setTimeout(() => void send(`${api}/draft`, 'PUT', { id, text }).catch(() => { /* «Сохранить» отправит текст ещё раз */ }), 800);
    }
  }, [api]);

  const saveDraft = useCallback(async (id: string, text: string) => {
    clearTimeout(autosave.current);
    setError('');
    setSaving(true);
    try {
      await send(`${api}/draft`, 'POST', { id, text });
      setPosts((all) => all.map((p) => (p.id === id ? { ...p, text: text.trim(), status: 'final' } : p)));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  }, [api]);

  return { posts, live, error, setError, busy: live !== null || saving, reply, post, editDraft, saveDraft };
}
