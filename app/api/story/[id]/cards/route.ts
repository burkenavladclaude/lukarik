import { api, readBody } from '@/lib/http';
import { requireStory, saveCards } from '@/lib/stories';
import { toCard, toWorld } from '@/lib/types';

export const PUT = api(async (request, user, id) => {
  const body = await readBody(request);
  const story = await requireStory(user.token, id);
  await saveCards(story, toWorld(body.world), toCard(body.player, 'player'), toCard(body.ai, 'ai'));
  return Response.json({ ok: true });
});
