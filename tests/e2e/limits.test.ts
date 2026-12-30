import assert from 'node:assert/strict';
import { test } from 'node:test';
import { person, sql, story } from './helpers';

const LIMIT = 'На сегодня лимит исчерпан, продолжим завтра';
const used = async (token: string) => (await sql`select posts, turns from limits where user_token = ${token}`)[0];

test('дневной лимит ответов один для любой длины', async () => {
  const who = await person('Д');
  const s = await story(who, { length: 'long' });
  await s.reply();
  assert.equal((await used(who.token))!.posts, 1);
  await sql`update limits set posts = 59 where user_token = ${who.token}`;
  assert.equal((await s.reply()).status, 200);
  const over = await s.reply();
  assert.deepEqual([over.status, over.end.error], [429, LIMIT]);
  assert.equal((await used(who.token))!.posts, 60);
  assert.equal((await s.view()).generating, false, 'после отказа сцена не заперта');
});

test('лимит поворотов общий на все ролки человека', async () => {
  const who = await person('Е');
  const [s, other] = [await story(who), await story(who)];
  assert.equal((await s.turn()).status, 200);
  await sql`update limits set turns = 9 where user_token = ${who.token}`;
  assert.equal((await other.turn()).status, 200);
  const before = (await used(who.token))!.posts;
  const over = await s.turn();
  assert.deepEqual([over.status, over.end.error], [429, LIMIT]);
  assert.equal((await used(who.token))!.posts, before, 'неудавшийся поворот не съедает ответ');
  assert.equal((await s.reply()).status, 200, 'обычные ответы ещё доступны');
});

// Каждый случай независим, поэтому идут одновременно.
const cases: [string, RegExp | null, string[]][] = [
  ['отказ', null, ['gemini:false', 'openrouter:true']],
  ['обрыв', null, ['gemini:false', 'openrouter:true']],
  ['запрет', /не станет писать/, ['gemini:false']],
  ['квота', /На сегодня лимит исчерпан/, ['gemini:false']],
  ['занято', /перегружена/, ['gemini:false', 'gemini:false']],
  ['пусто', /непонятный ответ/, ['gemini:false']],
];
test('сбои моделей', { concurrency: true }, async (t) => {
  await Promise.all(cases.map(([mark, error, calls]) => t.test(mark, async () => {
    const who = await person(mark);
    const s = await story(who);
    await s.post(`Лиза ждёт [${mark}]`);
    const { events, end } = await s.reply();
    if (error) {
      assert.match(end.error!, error);
      assert.equal((await used(who.token))!.posts, 0, 'попытка возвращается');
    } else {
      assert.match(end.post!.text, /Заглушка openrouter/);
      assert.equal(events.some((e) => e.type === 'reset'), mark === 'обрыв');
    }
    const view = await s.view();
    assert.equal(view.generating, false);
    assert.equal(view.posts[0]!.text, `Лиза ждёт [${mark}]`, 'пост игрока цел');
    const log = await sql`select provider, ok from calls where story_id = ${s.id} order by created_at`;
    assert.deepEqual(log.map((r) => `${r.provider}:${r.ok}`), calls);
  })));
});
