import { after } from 'next/server';
import { api, readBody } from '@/lib/http';
import { remember } from '@/lib/memory';
import { currentScene, sceneView, startScene } from '@/lib/scenes';
import { requireStory } from '@/lib/stories';

export const GET = api(async (_request, user, id) => {
  const story = await requireStory(user.token, id);
  return Response.json(await sceneView(story.id, (await currentScene(story.id)).id));
});

export const POST = api(async (request, user, id) => {
  const body = await readBody(request);
  const text = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 200) : '');
  const story = await requireStory(user.token, id);
  const sceneId = await startScene(story.id, text(body.title), text(body.place));
  // Прошлая сцена закрылась: дописываем её резюме.
  after(() => remember(user.token, story));
  return Response.json({ id: sceneId });
});
