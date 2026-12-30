import assert from 'node:assert/strict';
import { test } from 'node:test';
import { person, sql, story, until } from './helpers';

const fill = (sceneId: string, from: number, to: number) => sql`
  insert into posts (scene_id, author, text, position)
  select ${sceneId}, case when n % 2 = 1 then 'player' else 'ai' end, 'пост ' || n, n from generate_series(${from}::int, ${to}::int) n`;
const lastScene = async (id: string) => (await sql`select * from scenes where story_id = ${id} order by created_at desc limit 1`)[0]!;

test('состояние пополняется после сохранения, резюме после десяти постов', async () => {
  const s = await story(await person('Ж'));
  const scene = await lastScene(s.id);
  await fill(scene.id, 1, 7);
  await s.save((await s.reply()).end.post!.id, 'восьмой');
  await until(async () => (await sql`select 1 from stories where id = ${s.id} and state->'items'->0->>'kind' = 'fact'`)[0], 'факт в памяти');
  assert.equal((await lastScene(s.id)).summary, '', 'восьми постов мало');
  await s.post('девятый');
  await s.save((await s.reply()).end.post!.id, 'десятый');
  const done = await until(async () => { const r = await lastScene(s.id); return r.summary && r; }, 'резюме сцены');
  assert.equal(done.summarized_to, 10);
  const log = (await (await fetch(process.env.GEMINI_BASE_URL!.replace('/gemini', '/log'))).json()) as { system: string; thinking?: string }[];
  const level = (start: string) => new Set(log.filter((x) => x.system.startsWith(start)).map((x) => x.thinking));
  assert.deepEqual([...level('Ты ведёшь память')], ['LOW']);
  assert.deepEqual([...level('Ты пишешь резюме сцены')], [undefined], 'на LOW резюме додумывает лишнее');
  assert.deepEqual([...level('Ты пишешь художественный')], [undefined], 'проза размышляет как прежде');
});

test('закрытая сцена пересказывается, одиннадцать сцен дают арку', async () => {
  const who = await person('З');
  const s = await story(who);
  await sql`insert into scenes (story_id, title, summary, summarized_to, created_at)
    select ${s.id}, 'Старая ' || n, 'Резюме ' || n, 1, now() - (20 - n) * interval '1 day' from generate_series(1, 10) n`;
  await fill((await lastScene(s.id)).id, 1, 2);
  assert.equal((await s.scene('Новая', 'пристань')).status, 200);
  const arc = await until(async () => (await sql`select * from arcs where story_id = ${s.id}`)[0], 'арка');
  const inside = await sql`select title from scenes where arc_id = ${arc.id} order by created_at`;
  assert.deepEqual(inside.map((r) => r.title), Array.from({ length: 8 }, (_, i) => `Старая ${i + 1}`));
  assert.equal((await sql`select summaries from limits where user_token = ${who.token}`)[0]!.summaries, 2);
});

test('без лимита резюме ждёт следующего дня, игра идёт', async () => {
  const who = await person('И');
  const s = await story(who);
  await fill((await lastScene(s.id)).id, 1, 11);
  const draft = (await s.reply()).end.post!.id;
  await sql`update limits set summaries = 20 where user_token = ${who.token}`;
  assert.equal((await s.save(draft, 'двенадцатый')).status, 200);
  await until(async () => (await sql`select 1 from calls where story_id = ${s.id} and kind = 'state'`)[0], 'обновление памяти');
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.equal((await lastScene(s.id)).summary, '');
});
