import { generateReply } from '@/lib/generate';
import { api, NOT_FOUND, readBody, UUID_RE } from '@/lib/http';
import { requireStory } from '@/lib/stories';

// «Поворот»: модель придумывает три развития, выбирает одно и вписывает его в ответ. Человек видит только ответ.
export const POST = api(async (request, user) => {
  const { storyId } = await readBody(request);
  if (typeof storyId !== 'string' || !UUID_RE.test(storyId)) throw NOT_FOUND();
  return generateReply(user, await requireStory(user.token, storyId), true);
});
