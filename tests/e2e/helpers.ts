// Сквозные тесты идут против запущенного приложения, локальной базы и заглушки моделей.
import { randomBytes, randomUUID } from 'node:crypto';
import { after } from 'node:test';
import nextEnv from '@next/env';
import postgres from 'postgres';

nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error: console.error });
export const BASE = process.env.TEST_BASE_URL || 'http://localhost:3100';
const url = process.env.DATABASE_URL ?? '';
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(url) || !/127\.0\.0\.1|localhost/.test(process.env.GEMINI_BASE_URL ?? '')) {
  throw new Error('Тесты работают только с локальной базой и заглушкой моделей');
}
export const sql = postgres(url, { max: 2 });
const tokens: string[] = [];
after(async () => {
  await sql`delete from users where token = any(${tokens})`;
  await sql.end();
});

export type Event = { type: string; text?: string; error?: string; post?: { id: string; text: string; position: number } };

export async function person(name: string) {
  const token = randomBytes(24).toString('base64url');
  tokens.push(token);
  await sql`insert into users (token, name) values (${token}, ${name})`;
  const entry = await fetch(`${BASE}/s/${token}`);
  const cookie = entry.headers.get('set-cookie')?.split(';')[0] ?? '';
  const call = (method: string, path: string, body?: unknown) =>
    fetch(BASE + path, {
      method,
      headers: { cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  return { token, cookie, call };
}
export type Person = Awaited<ReturnType<typeof person>>;

export async function story(who: Person, style: object = { length: 'short' }) {
  const made = await who.call('POST', '/api/stories', { world: { title: 'Порт «Север»' }, player: { name: 'Лиза' }, ai: { name: 'Марк' } });
  const { id } = (await made.json()) as { id: string };
  await who.call('PUT', `/api/story/${id}/settings`, style);
  const path = `/api/story/${id}`;
  const read = async (response: Response) => {
    if (!response.headers.get('content-type')?.includes('ndjson')) {
      return { status: response.status, events: [] as Event[], end: (await response.json()) as Event };
    }
    const events = (await response.text()).trim().split('\n').map((line) => JSON.parse(line) as Event);
    return { status: response.status, events, end: events.at(-1)! };
  };
  return {
    id,
    post: (text: string, postId: string = randomUUID()) => who.call('POST', `${path}/post`, { id: postId, text }),
    reply: async () => read(await who.call('POST', `${path}/reply`)),
    turn: async () => read(await who.call('POST', '/api/turn', { storyId: id })),
    save: (postId: string, text: string) => who.call('POST', `${path}/draft`, { id: postId, text }),
    scene: (title = '', place = '') => who.call('POST', `${path}/scene`, { title, place }),
    view: async () => (await (await who.call('GET', `${path}/scene`)).json()) as {
      posts: { id: string; author: string; text: string; status: string; position: number }[]; generating: boolean;
    },
  };
}

/** Память обновляется в фоне, поэтому ждём её, но недолго. */
export async function until<T>(check: () => Promise<T | false | undefined | null>, what: string): Promise<T> {
  for (let i = 0; i < 100; i++) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Не дождались: ${what}`);
}
