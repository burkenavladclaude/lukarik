import 'server-only';
import { db } from './db';
import { takeSummary } from './limits';
import { callModel, ModelError } from './models';
import { postsText, stateText } from './prompt';
import { applyChanges, parseJson, toState } from './state';
import type { Story } from './stories';
import type { Owner } from './types';

const SCENE_EVERY = 10;
// Арка собирается, когда закрытых сцен 11: восемь старших уходят в неё, три свежих остаются подробными.
const ARC_WHEN = 11;
const ARC_SIZE = 8;

const STATE_SYSTEM = `Ты ведёшь память ролёвки. По последним постам определи, что изменилось надолго.
Верни от 1 до 3 самых важных изменений: новые факты, сдвиги в отношениях, данные обещания, новые открытые линии. Мелочи одной минуты пропускай.
Каждое изменение: одно короткое предложение на русском с именами, понятное через месяц без контекста.
kind: "fact", "relation", "promise" или "thread".
Записывай только то, что прямо сказано или сделано в постах. Слова одного персонажа не означают согласия другого: предложение, просьба и намёк не становятся обещанием или решением того, к кому обращены. Своих догадок не добавляй. Но странность, улику, ложь или недоверие, которые показаны в постах и ещё не объяснены, записывай обязательно, как они показаны: это важнее бытовых дел. Так же и с зацепкой: персонаж назвал документ, предмет или тайну, но ещё не показал.
quote: дословный отрывок из последних постов, 3-12 слов подряд, который это подтверждает. Сначала найди цитату, потом пиши по ней text. Нет цитаты, нет записи.
Если изменение уточняет старую запись, укажи её номер в replaces. Если старая линия закрыта или обещание исполнено, верни {"close": номер}.
Если нового нет, верни пустой список.
Ответ только в JSON: {"changes": [{"quote": "...", "kind": "relation", "text": "...", "replaces": 12}, {"close": 7}]}`;

const SCENE_SYSTEM = `Ты пишешь резюме сцены ролёвки, чтобы через месяц можно было продолжить без перечитывания.
5-7 предложений на русском, прошедшее время, третье лицо. Кто что сделал и сказал важного, что узнали, чем закончилось, что осталось открытым.
Если дано прежнее резюме, объедини его с новыми постами в одно. Пиши только то, что прямо есть в постах: не достраивай промежуточные действия, мотивы, угрозы и то, что может случиться дальше. Открытым называй лишь то, о чём в постах спросили или договорились. Только текст резюме.`;

const ARC_SYSTEM = `Ты пишешь резюме арки ролёвки: нескольких сцен подряд.
15-20 предложений на русском, прошедшее время, третье лицо, по порядку событий. Сохрани имена, решения, обещания, перемены в отношениях и всё, что ещё не разрешилось. Ничего не придумывай.
Ответ только в JSON: {"title": "короткое название арки", "summary": "..."}`;

const namesOf = (story: Story) => ({ player: story.player.name, ai: story.ai.name });

async function updateState(story: Story, postId: string): Promise<void> {
  const sql = db();
  const posts = await sql<{ author: Owner; text: string }[]>`
    select author, text from (
      select p.author, p.text, p.position from posts p join posts saved on saved.id = ${postId}
      where p.scene_id = saved.scene_id and p.status = 'final' and p.position <= saved.position
      order by p.position desc limit 4) t order by position`;
  if (!posts.length) return;
  const [before] = await sql<{ state: unknown }[]>`select state from stories where id = ${story.id}`;
  const answer = await callModel({
    storyId: story.id, kind: 'state', provider: story.style.provider, json: true, quick: true, system: STATE_SYSTEM,
    user: `## Уже записано\n${stateText(toState(before?.state), true) || 'Пока ничего.'}\n\n## Последние посты\n${postsText(posts, namesOf(story))}`,
  });
  const parsed = parseJson(answer);
  // Модель отвечала вне транзакции, поэтому вливаем изменения в самую свежую версию памяти.
  await sql.begin(async (tx) => {
    const [row] = await tx<{ state: unknown }[]>`select state from stories where id = ${story.id} for update`;
    if (row) await tx`update stories set state = ${tx.json(applyChanges(toState(row.state), parsed))} where id = ${story.id}`;
  });
}

/** Пересказывает самую старую сцену, где накопились непересказанные посты. Пропущенное из-за лимита догоняет позже. */
async function summarizeScene(token: string, story: Story): Promise<void> {
  const sql = db();
  const [scene] = await sql<{ id: string; title: string; summary: string; summarized_to: number }[]>`
    select s.id, s.title, s.summary, s.summarized_to from scenes s
    where s.story_id = ${story.id} and (
      select count(*) from posts p where p.scene_id = s.id and p.status = 'final' and p.position > s.summarized_to
    ) >= case when s.id = (select id from scenes where story_id = ${story.id} order by created_at desc, id desc limit 1)
         then ${SCENE_EVERY}::int else 1 end
    order by s.created_at limit 1`;
  if (!scene || !(await takeSummary(token))) return;
  const posts = await sql<{ author: Owner; text: string; position: number }[]>`
    select author, text, position from posts
    where scene_id = ${scene.id} and status = 'final' and position > ${scene.summarized_to} order by position limit 60`;
  const summary = await callModel({
    storyId: story.id, kind: 'scene_summary', provider: story.style.provider, system: SCENE_SYSTEM,
    user: `${scene.summary ? `## Прежнее резюме\n${scene.summary}\n\n` : ''}## ${scene.title}\n${postsText(posts, namesOf(story))}`,
  });
  await sql`
    update scenes set summary = ${summary}, summarized_to = ${posts.at(-1)!.position}
    where id = ${scene.id} and summarized_to = ${scene.summarized_to}`;
}

async function summarizeArc(token: string, story: Story): Promise<void> {
  const sql = db();
  const scenes = await sql<{ id: string; title: string; summary: string }[]>`
    select id, title, summary from scenes
    where story_id = ${story.id} and arc_id is null and summary <> ''
      and id <> (select id from scenes where story_id = ${story.id} order by created_at desc, id desc limit 1)
    order by created_at`;
  if (scenes.length < ARC_WHEN || !(await takeSummary(token))) return;
  const old = scenes.slice(0, ARC_SIZE);
  const answer = await callModel({
    storyId: story.id, kind: 'arc_summary', provider: story.style.provider, json: true, system: ARC_SYSTEM,
    user: old.map((s) => `## ${s.title}\n${s.summary}`).join('\n\n'),
  });
  const parsed = parseJson(answer) as { title?: unknown; summary?: unknown } | null;
  if (typeof parsed?.summary !== 'string' || !parsed.summary.trim()) return;
  const title = typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim().slice(0, 200) : `${old[0]!.title} и дальше`;
  const summary = parsed.summary.trim();
  await sql.begin(async (tx) => {
    const ids = old.map((s) => s.id);
    const free = await tx`select id from scenes where id = any(${ids}) and arc_id is null for update`;
    if (free.length !== ids.length) return;
    const [arc] = await tx<{ id: string }[]>`
      insert into arcs (story_id, title, summary) values (${story.id}, ${title}, ${summary}) returning id`;
    await tx`update scenes set arc_id = ${arc!.id} where id = any(${ids})`;
  });
}

/** Фоновая работа после ответа человеку. Сбой памяти не мешает игре: ошибка уже записана в calls. */
export async function remember(token: string, story: Story, savedPostId?: string): Promise<void> {
  const steps = [
    ...(savedPostId ? [() => updateState(story, savedPostId)] : []),
    () => summarizeScene(token, story),
    () => summarizeArc(token, story),
  ];
  for (const step of steps) {
    try {
      await step();
    } catch (error) {
      if (!(error instanceof ModelError)) console.error('Память ролки не обновилась', error);
    }
  }
}
