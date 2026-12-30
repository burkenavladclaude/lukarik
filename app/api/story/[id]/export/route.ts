import { exportText } from '@/lib/export';
import { api } from '@/lib/http';
import { requireStory } from '@/lib/stories';

export const GET = api(async (_request, user, id) => {
  const story = await requireStory(user.token, id);
  const name = encodeURIComponent(`${story.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim() || 'Lukarik'}.txt`)
    .replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Response(await exportText(story), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="lukarik.txt"; filename*=UTF-8''${name}`,
      'Cache-Control': 'no-store',
    },
  });
});
