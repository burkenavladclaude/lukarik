// Заглушка обеих моделей для разработки и тестов без ключей. Говорит на тех же протоколах,
// что Gemini и OpenRouter. Поведение задаётся меткой в последнем посте игрока:
// [отказ] [обрыв] [запрет] [квота] [занято] [пусто]
import { createServer, type ServerResponse } from 'node:http';

const port = Number(process.env.MOCK_PORT || 3199);
const delay = Number(process.env.MOCK_DELAY_MS || 40);
type Seen = { provider: 'gemini' | 'openrouter'; system: string; user: string; thinking?: string };
const log: Seen[] = [];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function answer({ provider, system, user }: Seen): string {
  if (system.includes('"changes"')) return JSON.stringify({ changes: [{ kind: 'fact', text: `Заглушка запомнила факт ${log.length}` }] });
  if (system.includes('"chosen"')) return JSON.stringify({ now: 'Разговор.', options: ['Стук в дверь', 'Гаснет свет', 'Письмо'], chosen: 'гаснет свет' });
  if (system.includes('"title"')) return JSON.stringify({ title: 'Первая арка', summary: 'Резюме арки от заглушки.' });
  if (system.includes('резюме')) return 'Это резюме от заглушки. Герои встретились и поговорили.';
  const mode = user.split('## Задача').at(-1)!.includes('режим «мир»') ? 'мир' : 'персонаж';
  const turn = user.includes('такой поворот') ? ' Свет моргнул и погас.' : '';
  return [
    `Заглушка ${provider}, режим «${mode}», ответ ${log.length}.${turn}`,
    'Лампа над столом гудела, из-под двери тянуло холодом. Он поправил стопку книг и не сразу поднял глаза.',
    '— Ты всё-таки пришла, — сказал он и отодвинул второй стул.',
    'За окном проехал поздний трамвай.',
  ].join('\n\n');
}

const mark = (user: string, name: string) => (user.split('## Текущая сцена').at(-1) ?? '').split('\n\n[').at(-1)!.includes(`[${name}]`);

async function stream(res: ServerResponse, chunks: unknown[]) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  for (const chunk of chunks) {
    res.write(`data: ${typeof chunk === 'string' ? chunk : JSON.stringify(chunk)}\n\n`);
    await sleep(delay);
  }
  res.end();
}

createServer(async (req, res) => {
  const json = (status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (req.url === '/log') return json(200, log);
  let raw = '';
  req.setEncoding('utf8');
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw || '{}');

  if (req.url?.startsWith('/gemini/')) {
    const seen: Seen = { provider: 'gemini', system: body.systemInstruction.parts[0].text, user: body.contents[0].parts[0].text, thinking: body.generationConfig.thinkingConfig?.thinkingLevel };
    log.push(seen);
    const story = seen.system.startsWith('Ты пишешь художественный');
    if (story && mark(seen.user, 'квота')) return json(429, { error: { code: 429, message: 'Quota exceeded', details: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] } });
    if (story && mark(seen.user, 'занято')) return json(503, { error: { code: 503, message: 'The model is overloaded' } });
    if (story && mark(seen.user, 'отказ')) return stream(res, [{ promptFeedback: { blockReason: 'SAFETY' } }]);
    if (story && mark(seen.user, 'запрет')) return stream(res, [{ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } }]);
    if (story && mark(seen.user, 'пусто')) return stream(res, [{ candidates: [{ finishReason: 'STOP' }] }]);
    const words = answer(seen).match(/\S+\s*/g) ?? [];
    const parts = words.map((text) => ({ candidates: [{ content: { parts: [{ text }] } }] }));
    if (story && mark(seen.user, 'обрыв')) return stream(res, [...parts.slice(0, 5), { candidates: [{ finishReason: 'SAFETY' }] }]);
    return stream(res, [...parts, { candidates: [{ finishReason: 'STOP' }], modelVersion: 'mock-flash-1', usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 120, thoughtsTokenCount: 30 } }]);
  }

  if (req.url === '/openrouter/chat/completions') {
    const seen: Seen = { provider: 'openrouter', system: body.messages[0].content, user: body.messages[1].content };
    log.push(seen);
    const words = answer(seen).match(/\S+\s*/g) ?? [];
    return stream(res, [
      ...words.map((content) => ({ choices: [{ delta: { content }, finish_reason: null }] })),
      { choices: [{ delta: { content: '' }, finish_reason: 'stop' }], usage: { prompt_tokens: 900, completion_tokens: 120, cost: 0.0012 } },
      '[DONE]',
    ]);
  }
  json(404, { error: 'нет такого адреса' });
}).listen(port, '127.0.0.1', () => console.log(`Заглушка моделей: http://127.0.0.1:${port}`));
