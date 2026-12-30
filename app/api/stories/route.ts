import { api, readBody } from '@/lib/http';
import { createStory } from '@/lib/stories';
import { toCard, toWorld } from '@/lib/types';

export const POST = api(async (request, user) => {
  const body = await readBody(request);
  const id = await createStory(user.token, toWorld(body.world), toCard(body.player, 'player'), toCard(body.ai, 'ai'));
  return Response.json({ id }, { status: 201 });
});
