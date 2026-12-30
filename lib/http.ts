import 'server-only';
import { currentUser, type User } from './auth';

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ошибка, текст которой можно показать человеку. */
export class UserError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export const NOT_FOUND = () => new UserError(404, 'Ролка не найдена');

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new UserError(400, 'Не удалось прочитать запрос');
  return body as Record<string, unknown>;
}

type Context = { params: Promise<Record<string, string | string[] | undefined>> };

/** Проверяет вход и превращает исключения в понятный JSON. */
export function api(handler: (request: Request, user: User, id: string) => Promise<Response>) {
  return async (request: Request, context: Context): Promise<Response> => {
    try {
      const user = await currentUser();
      if (!user) throw new UserError(401, 'Откройте свою личную ссылку ещё раз');
      const { id } = (await context.params) ?? {};
      if (id !== undefined && (typeof id !== 'string' || !UUID_RE.test(id))) throw NOT_FOUND();
      return await handler(request, user, id ?? '');
    } catch (error) {
      if (error instanceof UserError) return Response.json({ error: error.message }, { status: error.status });
      console.error(error);
      return Response.json({ error: 'Что-то сломалось на сервере. Попробуйте ещё раз.' }, { status: 500 });
    }
  };
}
