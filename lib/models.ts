import 'server-only';
import { db } from './db';
import type { Provider } from './types';

export type FailKind = 'refusal' | 'forbidden' | 'quota' | 'busy' | 'timeout' | 'config' | 'bad';

export const LIMIT_TEXT = 'На сегодня лимит исчерпан, продолжим завтра';

const HUMAN: Record<FailKind, string> = {
  refusal: 'Модель отказалась продолжать эту сцену. Попробуйте смягчить последний пост.',
  forbidden: 'Модель не станет писать такую сцену. Поверните сюжет в другую сторону.',
  quota: LIMIT_TEXT,
  busy: 'Модель сейчас перегружена. Ваш пост сохранён, попробуйте через минуту.',
  timeout: 'Модель не ответила вовремя. Ваш пост сохранён, попробуйте ещё раз.',
  config: 'Модель не настроена на сервере. Напишите тому, кто дал вам ссылку.',
  bad: 'Модель прислала непонятный ответ. Ваш пост сохранён, попробуйте ещё раз.',
};

export class ModelError extends Error {
  readonly human: string;
  constructor(readonly kind: FailKind, detail: string) {
    super(detail);
    this.human = HUMAN[kind];
  }
}

// Доллары за миллион токенов. По умолчанию цена Gemini Flash с 1 января 2027.
const price = (name: string, fallback: number): number => {
  const raw = process.env[name]?.trim();
  const value = raw ? Number(raw) : fallback;
  return Number.isFinite(value) && value >= 0 ? value : fallback;
};

/** Пусто: модель размышляет как обычно. LOW примерно вдвое удешевляет ответы персонажа. */
export const replyThinking = (): string | undefined => {
  const level = process.env.GEMINI_REPLY_THINKING?.trim().toUpperCase();
  return level && ['LOW', 'MEDIUM', 'HIGH'].includes(level) ? level : undefined;
};

type Usage = {
  model: string | null; tokensIn: number | null; tokensOut: number | null; cached: number | null; thought: number | null; cost: number | null;
};
const NO_USAGE: Usage = { model: null, tokensIn: null, tokensOut: null, cached: null, thought: null, cost: null };

type GeminiUsage = { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; cachedContentTokenCount?: number };

/** Вход из кэша Gemini стоит десятую часть обычного, размышления идут по цене выхода. */
export function geminiUsage(u: GeminiUsage): Omit<Usage, 'model'> {
  const [tokensIn, cached, thought] = [u.promptTokenCount ?? 0, u.cachedContentTokenCount ?? 0, u.thoughtsTokenCount ?? 0];
  const tokensOut = (u.candidatesTokenCount ?? 0) + thought;
  const input = (tokensIn - cached + cached * 0.1) * price('GEMINI_PRICE_IN', 1.5);
  return { tokensIn, tokensOut, cached, thought, cost: (input + tokensOut * price('GEMINI_PRICE_OUT', 7.5)) / 1e6 };
}

type Ask = { system: string; user: string; json?: boolean; thinking?: string; maxTokens: number; signal: AbortSignal; onText: (delta: string) => void; usage: Usage };

/** Читает SSE и отдаёт содержимое полей data. */
export async function* sse(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = '';
  const events = function* (final: boolean) {
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = final ? '' : parts.pop()!;
    for (const part of parts) {
      const data = part.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
      if (data) yield data;
    }
  };
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    yield* events(false);
  }
  buffer += decoder.decode();
  yield* events(true);
}

const parse = <T>(data: string): T => {
  try {
    return JSON.parse(data) as T;
  } catch {
    throw new ModelError('bad', `не JSON: ${data.slice(0, 200)}`);
  }
};

const byStatus = (status: number, body: string): ModelError => {
  const detail = `HTTP ${status}: ${body.slice(0, 500)}`;
  if (status === 429) return new ModelError(/PerDay|per day|daily/i.test(body) ? 'quota' : 'busy', detail);
  if (status === 408 || status === 504) return new ModelError('timeout', detail);
  if (status >= 500) return new ModelError('busy', detail);
  // 400 с API key, 401, 402 (кончились деньги), 403, 404 (нет такой модели): чинит только владелец сервера.
  return new ModelError('config', detail);
};

type GeminiChunk = {
  modelVersion?: string;
  promptFeedback?: { blockReason?: string };
  candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  usageMetadata?: GeminiUsage;
  error?: { code?: number; message?: string };
};

const GEMINI_REFUSAL = new Set(['SAFETY', 'BLOCKLIST', 'SPII', 'RECITATION']);

async function gemini(ask: Ask): Promise<void> {
  const base = process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta';
  // generateContent, а не Interactions API: последний по умолчанию хранит переписку у Google.
  const response = await fetch(`${base}/models/${modelName('gemini')}:streamGenerateContent?alt=sse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY! },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: ask.system }] },
      contents: [{ role: 'user', parts: [{ text: ask.user }] }],
      generationConfig: {
        maxOutputTokens: ask.maxTokens, ...(ask.json && { responseMimeType: 'application/json' }),
        ...(ask.thinking && { thinkingConfig: { thinkingLevel: ask.thinking } }),
      },
    }),
    signal: ask.signal,
  });
  if (!response.ok || !response.body) throw byStatus(response.status, await response.text());
  for await (const data of sse(response.body)) {
    const chunk = parse<GeminiChunk>(data);
    if (chunk.error) throw byStatus(chunk.error.code ?? 500, chunk.error.message ?? '');
    // За псевдонимом latest стоит конкретная модель, в журнал пишем её.
    ask.usage.model = chunk.modelVersion ?? ask.usage.model;
    if (chunk.usageMetadata) Object.assign(ask.usage, geminiUsage(chunk.usageMetadata));
    const candidate = chunk.candidates?.[0];
    const stop = chunk.promptFeedback?.blockReason ?? candidate?.finishReason;
    if (stop === 'PROHIBITED_CONTENT') throw new ModelError('forbidden', stop);
    if (chunk.promptFeedback?.blockReason || (stop && GEMINI_REFUSAL.has(stop))) throw new ModelError('refusal', stop!);
    for (const part of candidate?.content?.parts ?? []) if (part.text && !part.thought) ask.onText(part.text);
  }
}

type RouterChunk = {
  choices?: { delta?: { content?: string | null; refusal?: string | null }; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  error?: { code?: number; message?: string; metadata?: { error_type?: string; reasons?: string[] } };
};

const routerError = (status: number, error: RouterChunk['error'], raw: string): ModelError => {
  const type = error?.metadata?.error_type;
  if (type === 'content_policy_violation' || type === 'refusal' || error?.metadata?.reasons) return new ModelError('refusal', raw.slice(0, 500));
  return byStatus(error?.code ?? status, raw);
};

async function openrouter(ask: Ask): Promise<void> {
  const base = process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1';
  const response = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` },
    body: JSON.stringify({
      model: modelName('openrouter'),
      stream: true,
      stream_options: { include_usage: true },
      max_tokens: ask.maxTokens,
      messages: [{ role: 'system', content: ask.system }, { role: 'user', content: ask.user }],
    }),
    signal: ask.signal,
  });
  if (!response.ok || !response.body) {
    const raw = await response.text();
    let error: RouterChunk['error'];
    try { error = (JSON.parse(raw) as RouterChunk).error; } catch { /* не JSON: хватит статуса */ }
    throw routerError(response.status, error, raw);
  }
  for await (const data of sse(response.body)) {
    if (data === '[DONE]') break;
    const chunk = parse<RouterChunk>(data);
    if (chunk.error) throw routerError(500, chunk.error, data);
    if (chunk.usage) {
      ask.usage.tokensIn = chunk.usage.prompt_tokens ?? null;
      ask.usage.tokensOut = chunk.usage.completion_tokens ?? null;
      ask.usage.cost = chunk.usage.cost ?? null;
    }
    const choice = chunk.choices?.[0];
    if (choice?.delta?.refusal || choice?.finish_reason === 'content_filter') throw new ModelError('refusal', 'content_filter');
    if (choice?.delta?.content) ask.onText(choice.delta.content);
  }
}

const PROVIDERS = { gemini, openrouter };
const modelName = (provider: Provider): string =>
  provider === 'gemini' ? process.env.GEMINI_MODEL || 'gemini-flash-latest' : process.env.OPENROUTER_MODEL || '';

export const configured = (provider: Provider): boolean =>
  provider === 'gemini' ? !!process.env.GEMINI_API_KEY : !!process.env.OPENROUTER_API_KEY && !!process.env.OPENROUTER_MODEL;

export type Call = {
  storyId: string;
  kind: 'reply' | 'turn' | 'state' | 'scene_summary' | 'arc_summary';
  provider: Provider;
  system: string;
  user: string;
  json?: boolean;
  /** Служебная работа с текстом: модель почти не размышляет, выходит впятеро дешевле. Резюме и поворотам нельзя: там LOW додумывал лишнее. */
  quick?: boolean;
  maxTokens?: number;
  timeoutMs?: number;
  onText?: (delta: string) => void;
  /** Начатый текст надо выбросить: отвечать будет другой провайдер. */
  onReset?: () => void;
};

async function once(call: Call, provider: Provider): Promise<string> {
  const started = Date.now();
  const usage: Usage = { ...NO_USAGE };
  let text = '';
  let failure: ModelError | null = null;
  try {
    if (!configured(provider)) throw new ModelError('config', `${provider}: нет ключа или модели`);
    await PROVIDERS[provider]({
      system: call.system,
      user: call.user,
      json: call.json,
      thinking: call.quick ? 'LOW' : call.kind === 'reply' ? replyThinking() : undefined,
      // С запасом: сюда же модель тратит токены на размышления.
      maxTokens: call.maxTokens ?? 8192,
      signal: AbortSignal.timeout(call.timeoutMs ?? 90_000),
      onText(delta) { text += delta; call.onText?.(delta); },
      usage,
    });
    if (!text.trim()) throw new ModelError('bad', 'пустой ответ');
  } catch (error) {
    if (error instanceof ModelError) failure = error;
    else if (error instanceof Error && error.name === 'TimeoutError') failure = new ModelError('timeout', 'таймаут');
    else failure = new ModelError('busy', `сеть: ${error instanceof Error ? error.message : String(error)}`);
  }
  try {
    await db()`
      insert into calls (story_id, kind, model, provider, tokens_in, tokens_out, tokens_cached, tokens_thought, cost_usd, ms, ok, error)
      values (${call.storyId}, ${call.kind}, ${usage.model ?? modelName(provider)}, ${provider}, ${usage.tokensIn}, ${usage.tokensOut},
        ${usage.cached}, ${usage.thought}, ${usage.cost}, ${Date.now() - started}, ${!failure}, ${failure ? `${failure.kind}: ${failure.message}` : null})`;
  } catch (error) {
    console.error('Не удалось записать вызов в calls', error);
  }
  if (failure) throw failure;
  return text.trim();
}

/** Вызов модели: одна повторная попытка при сбое до первого слова и второй провайдер при отказе по содержанию. */
export async function callModel(call: Call): Promise<string> {
  const provider = call.provider === 'openrouter' && !configured('openrouter') ? 'gemini' : call.provider;
  let begun = false;
  const tracked: Call = { ...call, onText(delta) { begun = true; call.onText?.(delta); } };
  try {
    try {
      return await once(tracked, provider);
    } catch (error) {
      if (!(error instanceof ModelError) || error.kind !== 'busy' || begun) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return await once(tracked, provider);
    }
  } catch (error) {
    // forbidden сюда не попадает намеренно: такой запрет другим провайдером не обходим.
    if (!(error instanceof ModelError) || error.kind !== 'refusal' || provider !== 'gemini' || !configured('openrouter')) throw error;
    if (begun) call.onReset?.();
    return once(call, 'openrouter');
  }
}
