import { api, readBody, UserError, UUID_RE } from '@/lib/http';
import { addPlayerPost, currentScene } from '@/lib/scenes';
import { requireStory } from '@/lib/stories';
import { TEXT_MAX } from '@/lib/types';

// Пост игрока. id придумывает браузер, поэтому повтор после обрыва безопасен.
export const POST = api(async (request, user, id) => {
  const body = await readBody(request);
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text) throw new UserError(400, 'Пост пустой');
  if (text.length > TEXT_MAX) throw new UserError(400, `Пост длиннее ${TEXT_MAX} знаков, разделите его на два`);
  if (typeof body.id !== 'string' || !UUID_RE.test(body.id)) throw new UserError(400, 'Не удалось прочитать запрос');
  const story = await requireStory(user.token, id);
  await addPlayerPost(story.id, (await currentScene(story.id)).id, body.id, text);
  return Response.json({ ok: true });
});
