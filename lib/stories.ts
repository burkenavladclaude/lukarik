import 'server-only';
import { db } from './db';
import { NOT_FOUND, UUID_RE } from './http';
import {
  CARD_FIELDS, EMPTY_CARD, toStyle,
  type Card, type Owner, type SceneInfo, type Style, type World,
} from './types';

export type StoryListItem = { id: string; title: string; scene: string; updated_at: Date };

export function listStories(token: string) {
  return db()<StoryListItem[]>`
    select s.id, s.title, s.updated_at,
      coalesce((select title from scenes where story_id = s.id order by created_at desc limit 1), '') as scene
    from stories s where s.user_token = ${token}
    order by s.updated_at desc`;
}

export async function createStory(token: string, world: World, player: Card, ai: Card): Promise<string> {
  return db().begin(async (tx) => {
    const [story] = await tx<{ id: string }[]>`
      insert into stories (user_token, title, world, rules)
      values (${token}, ${world.title}, ${world.world}, ${world.rules}) returning id`;
    const id = story!.id;
    await tx`insert into characters ${tx([
      { story_id: id, owner: 'player', ...player },
      { story_id: id, owner: 'ai', ...ai },
    ])}`;
    await tx`insert into scenes (story_id, title) values (${id}, 'Сцена 1')`;
    return id;
  });
}

export type Story = World & { id: string; style: Style; state: unknown; player: Card; ai: Card };

/** Возвращает ролку, только если она принадлежит этому человеку. */
export async function getStory(token: string, id: string): Promise<Story | null> {
  if (!UUID_RE.test(id)) return null;
  const sql = db();
  const [row] = await sql<(World & { id: string; style: unknown; state: unknown })[]>`
    select id, title, world, rules, style, state from stories where id = ${id} and user_token = ${token}`;
  if (!row) return null;
  const cards = await sql<(Card & { owner: Owner })[]>`
    select owner, ${sql(CARD_FIELDS)} from characters where story_id = ${id}`;
  const card = (owner: Owner): Card => {
    const found = cards.find((c) => c.owner === owner);
    return found ? (Object.fromEntries(CARD_FIELDS.map((f) => [f, found[f]])) as Card) : EMPTY_CARD;
  };
  return { ...row, style: toStyle(row.style), player: card('player'), ai: card('ai') };
}

export function listScenes(storyId: string) {
  return db()<SceneInfo[]>`
    select id, title, place from scenes where story_id = ${storyId} order by created_at, id`;
}

export async function requireStory(token: string, id: string): Promise<Story> {
  const story = await getStory(token, id);
  if (!story) throw NOT_FOUND();
  return story;
}

export async function saveCards(story: Story, world: World, player: Card, ai: Card): Promise<void> {
  await db().begin(async (tx) => {
    await tx`update stories set ${tx(world, 'title', 'world', 'rules')} where id = ${story.id}`;
    for (const [owner, card] of [['player', player], ['ai', ai]] as const) {
      await tx`update characters set ${tx(card, CARD_FIELDS)} where story_id = ${story.id} and owner = ${owner}`;
    }
  });
}

export async function saveStyle(story: Story, patch: unknown): Promise<Style> {
  const style = toStyle(patch, story.style);
  await db()`update stories set style = ${db().json(style)} where id = ${story.id}`;
  return style;
}
