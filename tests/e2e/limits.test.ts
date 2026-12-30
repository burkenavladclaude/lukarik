import assert from 'node:assert/strict';
import { test } from 'node:test';
import { person, sql, story } from './helpers';

const LIMIT = 'На сегодня лимит исчерпан, продолжим завтра';
const used = async (token: string) => (await sql`select posts, turns from limits where user_token = ${token}`)[0];

test('длинный пост весит два, 31-й короткий и 16-й длинный не проходят', async () => {
  const who = await person('Д');
  const s = await story(who, { length: 'long' });
  await s.reply();
  assert.equal((await used(who.token))!.posts, 2);
  await sql`update limits set posts = 29 where user_token = ${who.token}`;
  const long = await s.reply();
  assert.deepEqual([long.status, long.end.error], [429, LIMIT]);
  await who.call('PUT', `/api/story/${s.id}/settings`, { length: 'medium' });
  assert.equal((await s.reply()).status, 200);
  assert.equal((await s.reply()).status, 429);
  assert.equal((await used(who.token))!.posts, 30);
  assert.equal((await s.view()).generating, false, 'после отказа сцена не заперта');
});

test('поворотов три на ролку, у другой ролки свой счёт', async () => {
  const who = await person('Е');
  const [s, other] = [await story(who), await story(who)];
  for (let i = 0; i < 3; i++) assert.equal((await s.turn()).status, 200);
  const before = (await used(who.token))!.posts;
  const fourth = await s.turn();
  assert.deepEqual([fourth.status, fourth.end.error], [429, LIMIT]);
  assert.equal((await used(who.token))!.posts, before, 'неудавшийся поворот не съедает пост');
  assert.equal((await other.turn()).status, 200);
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
