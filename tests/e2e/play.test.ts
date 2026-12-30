import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { BASE, person, sql, story } from './helpers';

test('вход: чужая ссылка не пускает, чужая ролка не видна', async () => {
  const [a, b] = [await person('А'), await person('Б')];
  assert.equal((await fetch(`${BASE}/s/${'x'.repeat(32)}`)).status, 404);
  assert.equal((await fetch(`${BASE}/api/stories`, { method: 'POST', body: '{}' })).status, 401);
  const mine = await story(a);
  for (const [method, path, body] of [
    ['GET', `/story/${mine.id}`], ['GET', `/story/${mine.id}/cards`], ['GET', `/story/${mine.id}/settings`],
    ['GET', `/api/story/${mine.id}/scene`], ['GET', `/api/story/${mine.id}/export`], ['POST', `/api/story/${mine.id}/reply`],
    ['POST', `/api/story/${mine.id}/post`, { id: randomUUID(), text: 'взлом' }], ['PUT', `/api/story/${mine.id}/cards`, {}],
    ['PUT', `/api/story/${mine.id}/settings`, { mode: 'world' }], ['POST', `/api/story/${mine.id}/scene`, {}],
    ['POST', '/api/turn', { storyId: mine.id }],
  ] as const) {
    assert.equal((await b.call(method, path, body)).status, 404, `${method} ${path}`);
  }
  assert.equal((await a.call('GET', `/story/${mine.id}`)).status, 200);
  const manifest = (await (await fetch(`${BASE}/s/${a.token}/app.webmanifest`)).json()) as { start_url: string };
  assert.equal(manifest.start_url, `/s/${a.token}`);
});

test('пост, черновик, правка, «Переписать», «Сохранить»', async () => {
  const s = await story(await person('В'));
  const id = randomUUID();
  assert.equal((await s.post('Лиза вошла.', id)).status, 200);
  assert.equal((await s.post('Лиза вошла.', id)).status, 200);
  assert.equal((await s.view()).posts.length, 1, 'повтор не создаёт второй пост');

  const [one, two] = await Promise.all([s.reply(), s.reply()]);
  assert.deepEqual([one.status, two.status].sort(), [200, 409], 'две генерации сразу невозможны');
  const first = (await s.view()).posts.at(-1)!;
  assert.equal(first.status, 'draft');
  assert.equal((await s.post('Рано')).status, 409);
  assert.equal((await s.scene('Рано')).status, 409);

  const again = await s.reply();
  assert.equal(again.end.type, 'done');
  assert.ok(again.events.filter((e) => e.type === 'text').length > 5, 'ответ приходит потоком');
  assert.equal((await s.save(first.id, 'старый')).status, 409, 'переписанный черновик не сохранить');
  assert.equal((await s.save(again.end.post!.id, '  ')).status, 400);
  assert.equal((await s.save(again.end.post!.id, 'Моя правка')).status, 200);
  assert.equal((await s.save(again.end.post!.id, 'Вторая')).status, 200);
  const { posts, generating } = await s.view();
  assert.equal(generating, false);
  assert.deepEqual(posts.map((p) => [p.author, p.text, p.status, p.position]), [['player', 'Лиза вошла.', 'final', 1], ['ai', 'Моя правка', 'final', 2]]);
});

test('режимы, поворот, экспорт', async () => {
  const who = await person('Г');
  const s = await story(who);
  await s.post('Привет');
  assert.match((await s.reply()).end.post!.text, /режим «персонаж»/);
  await who.call('PUT', `/api/story/${s.id}/settings`, { mode: 'world' });
  const turned = await s.turn();
  assert.match(turned.end.post!.text, /режим «мир».*Свет моргнул и погас/);
  assert.ok(!JSON.stringify(turned.events).includes('Стук в дверь'), 'рассуждение человеку не видно');
  assert.match((await s.reply()).end.post!.text, /погас/, '«Переписать» помнит поворот');
  await who.call('PUT', `/api/story/${s.id}/settings`, { mode: 'character' });
  assert.match((await s.reply()).end.post!.text, /режим «персонаж»/);

  assert.ok(!(await (await who.call('GET', `/api/story/${s.id}/export`)).text()).includes('Заглушка'), 'черновик не экспортируется');
  await s.save((await s.view()).posts.at(-1)!.id, 'КАНОН');
  const file = await who.call('GET', `/api/story/${s.id}/export`);
  assert.match(file.headers.get('content-disposition')!, /filename\*=UTF-8''%D0%9F/);
  const text = await file.text();
  assert.ok(text.indexOf('Привет') < text.indexOf('КАНОН') && text.includes('Имя: Марк'));
  const kinds = await sql`select distinct kind from calls where story_id = ${s.id} and tokens_in > 0 and ms >= 0`;
  assert.ok(kinds.some((r) => r.kind === 'turn') && kinds.some((r) => r.kind === 'reply'));
});
