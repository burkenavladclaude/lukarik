import 'server-only';
import { db } from './db';
import { UserError } from './http';
import { LIMIT_TEXT } from './models';
import type { Length } from './types';

const DAY_POSTS = 30;
export const DAY_TURNS = 3;
export const DAY_SUMMARIES = 5;

// 30 коротких или средних, 15 длинных. Длинный весит два, поэтому смешанный день считается честно.
const weight = (length: Length): number => (length === 'long' ? 2 : 1);

const zone = () => process.env.LIMIT_TIMEZONE || 'Europe/Vilnius';
const today = () => db()`(now() at time zone ${zone()})::date`;
const exhausted = () => new UserError(429, LIMIT_TEXT);

/** Списывает ответ модели. Возвращает функцию, которая вернёт его при неудаче. */
export async function takePost(token: string, length: Length): Promise<() => Promise<void>> {
  const n = weight(length);
  const [row] = await db()<{ day: string }[]>`
    insert into limits as l (user_token, day, posts) values (${token}, ${today()}, ${n})
    on conflict (user_token, day) do update set posts = l.posts + ${n} where l.posts + ${n} <= ${DAY_POSTS}
    returning day::text`;
  if (!row) throw exhausted();
  return async () => {
    await db()`update limits set posts = greatest(posts - ${n}, 0) where user_token = ${token} and day = ${row.day}`;
  };
}

/** Резюме делаются в фоне, поэтому исчерпанный лимит здесь не ошибка, а «в другой раз». */
export async function takeSummary(token: string): Promise<boolean> {
  const rows = await db()`
    insert into limits as l (user_token, day, summaries) values (${token}, ${today()}, 1)
    on conflict (user_token, day) do update set summaries = l.summaries + 1 where l.summaries < ${DAY_SUMMARIES}
    returning 1`;
  return rows.length > 0;
}

export async function takeTurn(token: string, storyId: string): Promise<() => Promise<void>> {
  return db().begin(async (tx) => {
    const [row] = await tx<{ day: string }[]>`
      insert into story_limits as l (story_id, day, turns) values (${storyId}, ${today()}, 1)
      on conflict (story_id, day) do update set turns = l.turns + 1 where l.turns < ${DAY_TURNS}
      returning day::text`;
    if (!row) throw exhausted();
    await tx`
      insert into limits as l (user_token, day, turns) values (${token}, ${row.day}, 1)
      on conflict (user_token, day) do update set turns = l.turns + 1`;
    return async () => {
      await db()`update story_limits set turns = greatest(turns - 1, 0) where story_id = ${storyId} and day = ${row.day}`;
      await db()`update limits set turns = greatest(turns - 1, 0) where user_token = ${token} and day = ${row.day}`;
    };
  });
}
