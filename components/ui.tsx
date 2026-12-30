'use client';

import { useEffect, useState, type ComponentProps, type Dispatch, type SetStateAction } from 'react';

export function Banner({ text, onClose }: { text: string; onClose: () => void }) {
  if (!text) return null;
  return (
    <div className="banner" role="alert">
      <span>{text}</span>
      <button type="button" onClick={onClose} aria-label="Закрыть">×</button>
    </div>
  );
}

export function Grow({ value, className = '', ...props }: { value: string } & Omit<ComponentProps<'textarea'>, 'value'>) {
  return (
    <span className={`grow ${className}`} data-value={value}>
      <textarea className="input" rows={1} value={value} {...props} />
    </span>
  );
}

export function Field({ label, value, onChange, hint, long }: {
  label: string; value: string; onChange: (value: string) => void; hint?: string; long?: boolean;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {long
        ? <Grow value={value} placeholder={hint} maxLength={20_000} onChange={(e) => onChange(e.target.value)} />
        : <input className="input" type="text" value={value} placeholder={hint} maxLength={200} onChange={(e) => onChange(e.target.value)} />}
    </label>
  );
}

export function Segments<T extends string | number>({ label, value, options, onChange, disabled }: {
  label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void; disabled?: boolean;
}) {
  return (
    <div className="segments" role="group" aria-label={label}>
      {options.map(([option, text]) => (
        <button key={option} type="button" aria-pressed={option === value} disabled={disabled} onClick={() => onChange(option)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** Состояние, которое переживает перезагрузку вкладки. */
export function useSaved<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>, () => void] {
  const [value, setValue] = useState(initial);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) setValue(JSON.parse(saved) as T);
    } catch { /* приватный режим: просто не сохраняем */ }
    setReady(true);
  }, [key]);
  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* то же */ }
  }, [key, ready, value]);
  const clear = () => { try { localStorage.removeItem(key); } catch { /* то же */ } };
  return [value, setValue, clear];
}

export const OFFLINE = 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.';

/** JSON-запрос. Бросает Error с текстом, который можно показать. */
export async function send<T>(url: string, method: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error(OFFLINE);
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !data) throw new Error(data?.error || 'Сервер не ответил. Попробуйте ещё раз.');
  return data;
}

export const errorText = (error: unknown): string => (error instanceof Error ? error.message : OFFLINE);
