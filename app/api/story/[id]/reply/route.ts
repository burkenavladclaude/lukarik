import { generateReply } from '@/lib/generate';
import { api } from '@/lib/http';
import { requireStory } from '@/lib/stories';

// Ответ модели и «Переписать»: одно и то же действие, новый текст встаёт на место черновика.
export const POST = api(async (_request, user, id) => generateReply(user, await requireStory(user.token, id)));
