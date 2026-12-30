import { after } from 'next/server';
import { api, readBody, UserError, UUID_RE } from '@/lib/http';
import { remember } from '@/lib/memory';
import { saveDraft } from '@/lib/scenes';
import { requireStory } from '@/lib/stories';
import { TEXT_MAX } from '@/lib/types';

const save = (final: boolean) =>
  api(async (request, user, id) => {
    const body = await readBody(request);
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, TEXT_MAX) : '';
    if (typeof body.id !== 'string' || !UUID_RE.test(body.id)) throw new UserError(400, 'Не удалось прочитать запрос');
    if (!text) throw new UserError(400, 'Черновик пустой. Напишите текст или нажмите «Переписать».');
    const story = await requireStory(user.token, id);
    const postId = body.id;
    if (await saveDraft(story.id, postId, text, final)) after(() => remember(user.token, story, postId));
    return Response.json({ ok: true });
  });

/** Промежуточная правка черновика. */
export const PUT = save(false);
/** «Сохранить»: черновик становится каноном. */
export const POST = save(true);
