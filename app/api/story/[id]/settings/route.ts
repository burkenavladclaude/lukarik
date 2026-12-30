import { api, readBody } from '@/lib/http';
import { requireStory, saveStyle } from '@/lib/stories';

export const PUT = api(async (request, user, id) => {
  const body = await readBody(request);
  return Response.json(await saveStyle(await requireStory(user.token, id), body));
});
