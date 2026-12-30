// Память ролки: то, что лежит в stories.state. Чистые функции, без базы и сети.

export const KINDS = {
  fact: 'Ключевые факты',
  relation: 'Отношения',
  promise: 'Обещания',
  thread: 'Открытые линии',
} as const;
export type Kind = keyof typeof KINDS;
export type Item = { id: number; kind: Kind; text: string };
export type State = { next: number; items: Item[] };

/** Сколько записей каждого вида помним. Самые старые уступают место новым. */
export const KEEP = 60;

const isKind = (value: unknown): value is Kind => typeof value === 'string' && value in KINDS;

export function toState(raw: unknown): State {
  const s = (raw && typeof raw === 'object' ? raw : {}) as { next?: unknown; items?: unknown };
  const items = (Array.isArray(s.items) ? s.items : []).filter(
    (i): i is Item => !!i && Number.isInteger(i.id) && isKind(i.kind) && typeof i.text === 'string',
  );
  const top = items.reduce((max, i) => Math.max(max, i.id), 0);
  return { next: Math.max(Number.isInteger(s.next) ? (s.next as number) : 1, top + 1), items };
}

/** Вливает ответ модели: до трёх новых записей, закрытия сверх них. Непонятное молча пропускает. */
export function applyChanges(state: State, raw: unknown): State {
  const list = (raw as { changes?: unknown } | null)?.changes;
  let { next } = state;
  let items = [...state.items];
  let added = 0;
  for (const change of (Array.isArray(list) ? list : []).slice(0, 12)) {
    if (!change || typeof change !== 'object') continue;
    const { kind, text, replaces, close } = change as Record<string, unknown>;
    if (Number.isInteger(close)) {
      items = items.filter((i) => i.id !== close);
      continue;
    }
    const clean = typeof text === 'string' ? text.trim().slice(0, 400) : '';
    if (!clean || !isKind(kind) || added >= 3) continue;
    if (Number.isInteger(replaces)) items = items.filter((i) => i.id !== replaces);
    if (items.some((i) => i.kind === kind && i.text.toLowerCase() === clean.toLowerCase())) continue;
    items.push({ id: next++, kind, text: clean });
    added++;
  }
  const kept = (Object.keys(KINDS) as Kind[]).flatMap((k) => items.filter((i) => i.kind === k).slice(-KEEP));
  return { next, items: kept.sort((a, b) => a.id - b.id) };
}

/** Достаёт JSON-объект из ответа, даже если модель обернула его в ```json. */
export function parseJson(text: string): unknown {
  const from = text.indexOf('{');
  const to = text.lastIndexOf('}');
  if (from < 0 || to < from) return null;
  try {
    return JSON.parse(text.slice(from, to + 1));
  } catch {
    return null;
  }
}
