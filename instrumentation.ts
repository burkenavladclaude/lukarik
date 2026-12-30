// Сервер один, поэтому после его перезапуска никто уже не пишет: снимаем блокировки оборванных ответов.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { db } = await import('./lib/db');
  try {
    await db()`update scenes set gen_id = null, gen_until = null where gen_id is not null`;
  } catch (error) {
    console.error('Не удалось снять старые блокировки, они истекут сами', error);
  }
}
