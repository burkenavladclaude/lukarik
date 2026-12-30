import 'server-only';
import { db } from './db';
import { UserError } from './http';
import type { Post, SceneInfo, SceneView } from './types';

export type CurrentScene = SceneInfo & { summary: string; summarized_to: number };

/** Текущая сцена всегда последняя. Прошлые только для чтения. */
export async function currentScene(storyId: string): Promise<CurrentScene> {
  const [scene] = await db()<CurrentScene[]>`
    select id, title, place, summary, summarized_to from scenes
    where story_id = ${storyId} order by created_at desc, id desc limit 1`;
  if (!scene) throw new UserError(404, 'В этой ролке нет сцен');
  return scene;
}

export async function sceneView(storyId: string, sceneId: string): Promise<SceneView | null> {
  const sql = db();
  const [scene] = await sql<(SceneInfo & { generating: boolean })[]>`
    select id, title, place, coalesce(gen_until > now(), false) as generating
    from scenes where id = ${sceneId} and story_id = ${storyId}`;
  if (!scene) return null;
  const posts = await sql<Post[]>`
    select id, author, text, position, status from posts where scene_id = ${sceneId} order by position`;
  const { generating, ...info } = scene;
  return { scene: info, posts: [...posts], generating };
}

const WAIT = 'Ответ ещё пишется, подождите немного';
const HAS_DRAFT = 'Сначала сохраните или перепишите черновик';

export async function addPlayerPost(storyId: string, sceneId: string, id: string, text: string): Promise<void> {
  await db().begin(async (tx) => {
    const [scene] = await tx<{ generating: boolean }[]>`
      select coalesce(gen_until > now(), false) as generating from scenes
      where id = ${sceneId} and story_id = ${storyId} for update`;
    // Повтор того же запроса после обрыва связи не создаёт второй пост.
    const [same] = await tx`select 1 from posts where id = ${id} and scene_id = ${sceneId}`;
    if (same) return;
    if (scene?.generating) throw new UserError(409, WAIT);
    const [draft] = await tx`select 1 from posts where scene_id = ${sceneId} and status = 'draft'`;
    if (draft) throw new UserError(409, HAS_DRAFT);
    await tx`
      insert into posts (id, scene_id, author, text, position)
      values (${id}, ${sceneId}, 'player', ${text}, (select coalesce(max(position), 0) + 1 from posts where scene_id = ${sceneId}))`;
    await tx`update stories set updated_at = now() where id = ${storyId}`;
  });
}

/** Правка черновика. С final черновик становится каноном. true, если канон пополнился именно сейчас. */
export async function saveDraft(storyId: string, id: string, text: string, final: boolean): Promise<boolean> {
  const [row] = await db()<{ status: string }[]>`
    update posts p set text = ${text}, status = ${final ? 'final' : 'draft'}
    from scenes s
    where p.id = ${id} and p.status = 'draft' and s.id = p.scene_id and s.story_id = ${storyId}
      and coalesce(s.gen_until <= now(), true)
    returning p.status`;
  if (row) {
    if (final) await db()`update stories set updated_at = now() where id = ${storyId}`;
    return final;
  }
  const [saved] = await db()`
    select 1 from posts p join scenes s on s.id = p.scene_id
    where p.id = ${id} and p.status = 'final' and s.story_id = ${storyId}`;
  if (saved) return false;
  throw new UserError(409, 'Этот черновик уже переписан. Обновите страницу.');
}

export async function startScene(storyId: string, title: string, place: string): Promise<string> {
  return db().begin(async (tx) => {
    await tx`select 1 from stories where id = ${storyId} for update`;
    const [last] = await tx<{ id: string; generating: boolean; posts: number; drafts: number; n: number }[]>`
      select s.id, coalesce(s.gen_until > now(), false) as generating,
        (select count(*)::int from posts where scene_id = s.id) as posts,
        (select count(*)::int from posts where scene_id = s.id and status = 'draft') as drafts,
        (select count(*)::int from scenes where story_id = ${storyId}) as n
      from scenes s where s.story_id = ${storyId} order by s.created_at desc, s.id desc limit 1 for update of s`;
    if (last?.generating) throw new UserError(409, WAIT);
    if (last?.drafts) throw new UserError(409, HAS_DRAFT);
    // Пустую сцену не плодим, а переименовываем.
    if (last && !last.posts) {
      await tx`update scenes set title = ${title || `Сцена ${last.n}`}, place = ${place} where id = ${last.id}`;
      return last.id;
    }
    const [scene] = await tx<{ id: string }[]>`
      insert into scenes (story_id, title, place)
      values (${storyId}, ${title || `Сцена ${(last?.n ?? 0) + 1}`}, ${place}) returning id`;
    await tx`update stories set updated_at = now() where id = ${storyId}`;
    return scene!.id;
  });
}
