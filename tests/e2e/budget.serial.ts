// Отдельный проход: бюджет общий, поэтому рядом с другими тестами его исчерпывать нельзя.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BASE, person, sql, story } from './helpers';

const admin = process.env.ADMIN_TOKEN!;

test('расход Gemini считается по токенам, OpenRouter по его данным', async () => {
  const s = await story(await person('К'));
  await s.reply();
  await s.save((await s.view()).posts.at(-1)!.id, 'дальше');
  await s.post('[отказ]');
  await s.reply();
  const rows = await sql`select provider, model, tokens_in, tokens_out, cost_usd::float8 as usd from calls
    where story_id = ${s.id} and kind = 'reply' and ok order by created_at`;
  // 900 входных по $1.5 и 150 выходных вместе с размышлениями по $7.5 за миллион.
  assert.deepEqual({ ...rows[0] }, { provider: 'gemini', model: 'mock-flash-1', tokens_in: 900, tokens_out: 150, usd: 0.002475 });
  assert.deepEqual([rows[1]!.provider, rows[1]!.usd], ['openrouter', 0.0012]);
});

test('исчерпанный бюджет останавливает ответы, прошлый месяц не мешает', async () => {
  const who = await person('Л');
  const s = await story(who);
  const [old] = await sql`insert into calls (cost_usd, created_at) values (1000, now() - interval '40 days') returning id`;
  assert.equal((await s.reply()).status, 200);
  const [now] = await sql`insert into calls (cost_usd) values (1000) returning id`;
  try {
    for (const blocked of [await s.reply(), await s.turn()]) {
      assert.deepEqual([blocked.status, blocked.end.error], [429, 'Дневной бюджет закончился, скажи Владу']);
    }
    assert.equal((await sql`select posts from limits where user_token = ${who.token}`)[0]!.posts, 1, 'отказ не тратит лимит');
    assert.equal((await s.view()).generating, false);
    assert.match(await (await fetch(`${BASE}/spend/${admin}`)).text(), /Бюджет исчерпан/);
  } finally {
    await sql`delete from calls where id = any(${[old!.id, now!.id]})`;
  }
  assert.equal((await s.reply()).status, 200);
});

test('экран «Расход» открывается только по ADMIN_TOKEN', async () => {
  const who = await person('М');
  assert.equal((await fetch(`${BASE}/spend/${admin}`)).status, 200);
  for (const token of ['', 'x', `${admin}x`, who.token]) {
    assert.equal((await who.call('GET', `/spend/${token}`)).status, 404, token);
  }
});
