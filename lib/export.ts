import 'server-only';
import { db } from './db';
import type { Story } from './stories';
import type { Card, Owner } from './types';

const LABELS: [keyof Card, string][] = [
  ['name', 'Имя'], ['role', 'Роль'], ['appearance', 'Внешность'], ['personality', 'Характер'],
  ['speech', 'Манера речи'], ['public_facts', 'Что о нём знают все'], ['secrets', 'Тайные мотивы'],
];
const card = (c: Card) => LABELS.filter(([key]) => c[key]).map(([key, label]) => `${label}: ${c[key]}`).join('\n');

/** Мир, карточки и весь канон по порядку. Черновики не входят. */
export async function exportText(story: Story): Promise<string> {
  const rows = await db()<{ id: string; title: string; place: string; author: Owner | null; text: string | null }[]>`
    select s.id, s.title, s.place, p.author, p.text
    from scenes s left join posts p on p.scene_id = s.id and p.status = 'final'
    where s.story_id = ${story.id} order by s.created_at, s.id, p.position`;
  const parts = [story.title.toUpperCase()];
  if (story.world) parts.push(`МИР\n${story.world}`);
  if (story.rules) parts.push(`ПРАВИЛА\n${story.rules}`);
  parts.push(`ПЕРСОНАЖ ИГРОКА\n${card(story.player)}`, `ПЕРСОНАЖ ИИ\n${card(story.ai)}`);
  let scene = '';
  for (const row of rows) {
    if (row.id !== scene) {
      scene = row.id;
      parts.push(`${'='.repeat(40)}\n${[row.title, row.place].filter(Boolean).join(', ')}\n${'='.repeat(40)}`);
    }
    if (row.author) parts.push(`${story[row.author].name}\n${row.text}`);
  }
  return `${parts.join('\n\n')}\n`;
}
