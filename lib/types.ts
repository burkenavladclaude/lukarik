// Общие типы и значения по умолчанию. Без серверных импортов: файл нужен и в браузере.

export type Mode = 'character' | 'world';
export type Person = 'first' | 'third';
export type Length = 'short' | 'medium' | 'long';
export type Provider = 'gemini' | 'openrouter';

export type Style = {
  mode: Mode;
  person: Person;
  length: Length;
  romance: number;
  drama: number;
  literary: number;
  stops: string[];
  provider: Provider;
};

export const DEFAULT_STYLE: Style = {
  mode: 'character',
  person: 'third',
  length: 'long',
  romance: 1,
  drama: 1,
  literary: 2,
  stops: [],
  provider: 'gemini',
};

export const WORDS: Record<Length, [number, number]> = {
  short: [80, 140],
  medium: [180, 260],
  long: [350, 500],
};

const oneOf = <T extends string>(value: unknown, all: readonly T[], fallback: T): T =>
  all.includes(value as T) ? (value as T) : fallback;

const level = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : fallback;

/** Приводит что угодно из базы или запроса к корректному стилю. */
export function toStyle(raw: unknown, base: Style = DEFAULT_STYLE): Style {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    mode: oneOf(s.mode, ['character', 'world'], base.mode),
    person: oneOf(s.person, ['first', 'third'], base.person),
    length: oneOf(s.length, ['short', 'medium', 'long'], base.length),
    romance: level(s.romance, 0, 3, base.romance),
    drama: level(s.drama, 0, 3, base.drama),
    literary: level(s.literary, 1, 3, base.literary),
    stops: Array.isArray(s.stops)
      ? s.stops.filter((x): x is string => typeof x === 'string').map((x) => x.trim().slice(0, 200)).filter(Boolean).slice(0, 30)
      : base.stops,
    provider: oneOf(s.provider, ['gemini', 'openrouter'], base.provider),
  };
}

export type Owner = 'player' | 'ai';

export const CARD_FIELDS = ['name', 'role', 'appearance', 'personality', 'speech', 'secrets', 'public_facts'] as const;
export type Card = Record<(typeof CARD_FIELDS)[number], string>;

export const EMPTY_CARD: Card = {
  name: '', role: '', appearance: '', personality: '', speech: '', secrets: '', public_facts: '',
};

export const DEFAULT_NAMES: Record<Owner, string> = { player: 'Мой персонаж', ai: 'Персонаж ИИ' };

export type World = { title: string; world: string; rules: string };

export const TEXT_MAX = 20_000;
const str = (value: unknown, max = TEXT_MAX): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');

export function toWorld(raw: unknown): World {
  const w = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { title: str(w.title, 200) || 'Без названия', world: str(w.world), rules: str(w.rules) };
}

export function toCard(raw: unknown, owner: Owner): Card {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const card = Object.fromEntries(CARD_FIELDS.map((f) => [f, str(c[f])])) as Card;
  card.name = card.name.slice(0, 200) || DEFAULT_NAMES[owner];
  return card;
}

export type Post = { id: string; author: Owner; text: string; position: number; status: 'draft' | 'final' };
export type SceneInfo = { id: string; title: string; place: string };

/** Всё, что нужно экрану сцены. */
export type SceneView = { scene: SceneInfo; posts: Post[]; generating: boolean };
