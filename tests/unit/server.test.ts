import assert from 'node:assert/strict';
import { test } from 'node:test';
import { geminiUsage, replyThinking, sse } from '../../lib/models';
import { sign, unsign } from '../../lib/session';

process.env.SESSION_SECRET = 'секрет-для-проверки-подписи';
const token = 'a'.repeat(32);

test('подпись cookie проверяется', () => {
  assert.equal(unsign(sign(token)), token);
  assert.equal(unsign(`${token}.подделка`), null);
  assert.equal(unsign(sign(token).replace('a', 'b')), null);
  assert.equal(unsign(token), null);
  assert.equal(unsign(undefined), null);
});

test('цена Gemini: кэш в десять раз дешевле, размышления по цене выхода', () => {
  const u = geminiUsage({ promptTokenCount: 5000, cachedContentTokenCount: 3000, candidatesTokenCount: 700, thoughtsTokenCount: 300 });
  assert.equal(u.tokensOut, 1000);
  assert.ok(Math.abs(u.cost! - (2000 * 1.5 + 3000 * 0.15 + 1000 * 7.5) / 1e6) < 1e-12);
});

test('размышления в ответах меняются только понятным значением env', () => {
  const before = process.env.GEMINI_REPLY_THINKING;
  const seen = ['', ' low ', 'чуть-чуть'].map((value) => { process.env.GEMINI_REPLY_THINKING = value; return replyThinking(); });
  if (before === undefined) delete process.env.GEMINI_REPLY_THINKING; else process.env.GEMINI_REPLY_THINKING = before;
  assert.deepEqual(seen, [undefined, 'LOW', undefined]);
});

test('SSE собирается, даже если кусок разрезал букву и событие', async () => {
  const bytes = new TextEncoder().encode(': комментарий\n\ndata: {"т":"щ"}\r\n\r\ndata: [DONE]\n\ndata: хвост');
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const byte of bytes) c.enqueue(Uint8Array.of(byte));
      c.close();
    },
  });
  const seen: string[] = [];
  for await (const data of sse(body)) seen.push(data);
  assert.deepEqual(seen, ['{"т":"щ"}', '[DONE]', 'хвост']);
});
