import 'server-only';
import { createHash, timingSafeEqual } from 'node:crypto';
import { db } from './db';
import { monthStart, today, zone } from './limits';

const hash = (value: string) => createHash('sha256').update(value).digest();

/** Без ADMIN_TOKEN или с коротким токеном экран выключен. */
export function isAdmin(token: string): boolean {
  const expected = process.env.ADMIN_TOKEN?.trim() ?? '';
  return expected.length >= 16 && timingSafeEqual(hash(token), hash(expected));
}

export type SpendRow = { name: string; calls: number; tokens_in: number; tokens_out: number; usd: number };

export async function spendReport() {
  const sql = db();
  const totals = sql`
    count(*)::int as calls, coalesce(sum(tokens_in), 0)::int as tokens_in,
    coalesce(sum(tokens_out), 0)::int as tokens_out, coalesce(sum(cost_usd), 0)::float8 as usd`;
  const [kinds, models, people, days, failures, unpriced, shares] = await Promise.all([
    sql<SpendRow[]>`select kind as name, ${totals} from calls where created_at >= ${monthStart()} group by 1 order by usd desc`,
    sql<SpendRow[]>`select coalesce(model, provider, '?') as name, ${totals} from calls where created_at >= ${monthStart()} group by 1 order by usd desc`,
    sql<{ name: string; usd: number; posts: number; turns: number }[]>`
      select u.name, coalesce(l.posts, 0) as posts, coalesce(l.turns, 0) as turns,
        coalesce((select sum(c.cost_usd) from calls c join stories s on s.id = c.story_id
          where s.user_token = u.token and c.created_at >= ${monthStart()}), 0)::float8 as usd
      from users u left join limits l on l.user_token = u.token and l.day = ${today()} order by u.created_at`,
    sql<SpendRow[]>`
      select to_char(day, 'DD.MM') as name, ${totals}
      from (select *, (created_at at time zone ${zone()})::date as day from calls) c
      where day > ${today()} - 14 group by day order by day desc`,
    // Только вид ошибки: в полном тексте провайдер может процитировать пост.
    sql<{ at: string; name: string; error: string }[]>`
      select to_char(created_at at time zone ${zone()}, 'DD.MM HH24:MI') as at, coalesce(provider, '?') as name,
        split_part(coalesce(error, '?'), ':', 1) as error
      from calls where not ok order by created_at desc limit 10`,
    sql<{ n: number }[]>`select count(*)::int as n from calls where ok and cost_usd is null and created_at >= ${monthStart()}`,
    // Старые вызовы без разбивки в доли не входят.
    sql<{ thought: number; cached: number }[]>`
      select coalesce(sum(tokens_thought)::float8 / nullif(sum(tokens_out), 0), 0)::float8 as thought,
        coalesce(sum(tokens_cached)::float8 / nullif(sum(tokens_in), 0), 0)::float8 as cached
      from calls where tokens_thought is not null and created_at >= ${monthStart()}`,
  ]);
  return { kinds, models, people, days, failures, unpriced: unpriced[0]?.n ?? 0, thought: shares[0]?.thought ?? 0, cached: shares[0]?.cached ?? 0 };
}
