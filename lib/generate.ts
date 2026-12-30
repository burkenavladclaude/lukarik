import 'server-only';
import { randomUUID } from 'node:crypto';
import type { User } from './auth';
import { db } from './db';
import { UserError } from './http';
import { takePost } from './limits';
import { callModel, ModelError } from './models';
import { systemPrompt, userPrompt, type Context } from './prompt';
import { currentScene, type CurrentScene } from './scenes';
import { toState } from './state';
import type { Story } from './stories';
import type { Post } from './types';

/** Строки потока, который читает экран сцены. */
export type StreamEvent =
  | { type: 'text'; text: string }
  | { type: 'reset' }
  | { type: 'done'; post: Post }
  | { type: 'error'; error: string };

// Дольше любой честной генерации: повтор, второй провайдер и поворот укладываются с запасом.
const LOCK_SECONDS = 360;

async function loadContext(story: Story, scene: CurrentScene, hint: string): Promise<Context> {
  const sql = db();
  const [arcs, past, posts] = await Promise.all([
    sql<{ title: string; summary: string }[]>`
      select title, summary from arcs where story_id = ${story.id} order by created_at`,
    sql<{ title: string; summary: string }[]>`
      select title, summary from (
        select title, summary, created_at from scenes
        where story_id = ${story.id} and id <> ${scene.id} and arc_id is null and summary <> ''
        order by created_at desc limit 15) s order by created_at`,
    // Последние 10 постов и всё, что ещё не вошло в резюме сцены, но не больше 30.
    sql<{ author: 'player' | 'ai'; text: string }[]>`
      select author, text from (
        select author, text, position, row_number() over (order by position desc) as n
        from posts where scene_id = ${scene.id} and status = 'final') p
      where n <= 10 or (position > ${scene.summarized_to} and n <= 30) order by position`,
  ]);
  return {
    world: story, player: story.player, ai: story.ai, state: toState(story.state), arcs,
    scenes: scene.summary ? [...past, { title: 'Эта сцена до сих пор', summary: scene.summary }] : past,
    scene, posts, style: story.style, hint,
  };
}

/** Пишет ответ в черновик. Отвалившийся браузер генерацию не прерывает. */
export async function generateReply(user: User, story: Story): Promise<Response> {
  const sql = db();
  const scene = await currentScene(story.id);
  const genId = randomUUID();
  const [locked] = await sql`
    update scenes set gen_id = ${genId}, gen_until = now() + ${LOCK_SECONDS} * interval '1 second'
    where id = ${scene.id} and coalesce(gen_until <= now(), true) returning 1`;
  if (!locked) throw new UserError(409, 'Ответ уже пишется, подождите немного');
  const unlock = () => sql`update scenes set gen_id = null, gen_until = null where id = ${scene.id} and gen_id = ${genId}`;

  let refund: () => Promise<void>;
  let context: Context;
  let hint: string;
  try {
    const [draft] = await sql<{ hint: string }[]>`select hint from posts where scene_id = ${scene.id} and status = 'draft'`;
    hint = draft?.hint ?? '';
    context = await loadContext(story, scene, hint);
    refund = await takePost(user.token, story.style.length);
  } catch (error) {
    await unlock();
    throw error;
  }

  let emit: (event: StreamEvent) => void = () => {};
  let close = () => {};
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      emit = (event) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      close = () => controller.close();
    },
    cancel() {
      emit = () => {};
      close = () => {};
    },
  });

  void (async () => {
    try {
      const names = { player: story.player.name, ai: story.ai.name };
      const text = await callModel({
        storyId: story.id,
        kind: 'reply',
        provider: story.style.provider,
        system: systemPrompt(story.style, names),
        user: userPrompt(context),
        onText: (delta) => emit({ type: 'text', text: delta }),
        onReset: () => emit({ type: 'reset' }),
      });
      const post = await sql.begin(async (tx) => {
        const [mine] = await tx`
          update scenes set gen_id = null, gen_until = null where id = ${scene.id} and gen_id = ${genId} returning 1`;
        if (!mine) throw new Error('Блокировка генерации истекла');
        await tx`delete from posts where scene_id = ${scene.id} and status = 'draft'`;
        const [row] = await tx<Post[]>`
          insert into posts (scene_id, author, text, status, hint, position)
          values (${scene.id}, 'ai', ${text}, 'draft', ${hint},
            (select coalesce(max(position), 0) + 1 from posts where scene_id = ${scene.id}))
          returning id, author, text, position, status`;
        return row!;
      });
      emit({ type: 'done', post });
    } catch (error) {
      if (!(error instanceof ModelError)) console.error(error);
      await Promise.allSettled([refund(), unlock()]);
      emit({ type: 'error', error: error instanceof ModelError ? error.human : 'Не удалось сохранить ответ. Попробуйте ещё раз.' });
    } finally {
      close();
    }
  })();

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
