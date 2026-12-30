import 'server-only';
import { db } from './db';
import { UserError } from './http';
import { LIMIT_TEXT } from './models';

const BUDGET_TEXT = 'Дневной бюджет закончился, скажи Владу';

const setting = (name: string, fallback: number): number => {
  const raw = process.env[name]?.trim();
  const value = raw ? Number(raw) : fallback;
  return Number.isFinite(value) && value >= 0 ? value : fallback;
};

/** Читаются при каждом обращении: после правки .env достаточно перезапустить сервис. */
export const limits = () => ({
  posts: setting('DAILY_POST_LIMIT', 60),
  turns: setting('DAILY_TURN_LIMIT', 10),
  summaries: setting('DAILY_SUMMARY_LIMIT', 20),
  budget: setting('MONTHLY_BUDGET_USD', 3),
});

export const zone = () => process.env.LIMIT_TIMEZONE || 'Europe/Vilnius';
export const today = () => db()`(now() at time zone ${zone()})::date`;
export const monthStart = () => db()`(date_trunc('month', now() at time zone ${zone()}) at time zone ${zone()})`;

/** Потрачено с начала месяца всеми пользователями вместе. */
export async function monthSpent(): Promise<number> {
  const [row] = await db()<{ usd: number }[]>`
    select coalesce(sum(cost_usd), 0)::float8 as usd from calls where created_at >= ${monthStart()}`;
  return row?.usd ?? 0;
}

const overBudget = async () => (await monthSpent()) >= limits().budget;

export async function checkBudget(): Promise<void> {
  if (await overBudget()) throw new UserError(429, BUDGET_TEXT);
}

type Counter = 'posts' | 'turns' | 'summaries';

/** Списывает единицу и возвращает функцию возврата, либо null, если лимит исчерпан. */
async function take(token: string, counter: Counter): Promise<(() => Promise<void>) | null> {
  const max = limits()[counter];
  if (max < 1) return null;
  const sql = db();
  const column = sql(counter);
  const [row] = await sql<{ day: string }[]>`
    insert into limits as l (user_token, day, ${column}) values (${token}, ${today()}, 1)
    on conflict (user_token, day) do update set ${column} = l.${column} + 1 where l.${column} < ${max}
    returning day::text`;
  if (!row) return null;
  return async () => {
    await sql`update limits set ${column} = greatest(${column} - 1, 0) where user_token = ${token} and day = ${row.day}`;
  };
}

export async function takeReply(token: string, counter: 'posts' | 'turns'): Promise<() => Promise<void>> {
  const refund = await take(token, counter);
  if (!refund) throw new UserError(429, LIMIT_TEXT);
  return refund;
}

/** Резюме делаются в фоне, поэтому исчерпанный лимит или бюджет здесь не ошибка, а «в другой раз». */
export async function takeSummary(token: string): Promise<boolean> {
  return !(await overBudget()) && !!(await take(token, 'summaries'));
}
