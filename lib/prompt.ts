// Сборка запроса к модели. Чистые функции: порядок блоков и правила проверяются тестами.

import { KINDS, type Kind, type State } from './state';
import { WORDS, type Card, type Post, type Style, type World } from './types';

const LITERARY: Record<number, string> = {
  1: '1, свободный: проще и разговорнее, короткие фразы',
  2: '2, средний: живая проза без украшательства',
  3: '3, литературный: длинные периоды, подробные описания',
};
const ROMANCE = ['0, её нет', '1, намёки и взгляды', '2, заметная линия', '3, одна из главных линий'];
const DRAMA = ['0, спокойная повседневность', '1, лёгкое напряжение', '2, ощутимые конфликты', '3, высокие ставки'];

export type Names = { player: string; ai: string };

export function systemPrompt(style: Style, names: Names): string {
  const [min, max] = WORDS[style.length];
  return `Ты пишешь художественный текст в ролёвке на русском языке.
Ты играешь только персонажа ИИ (${names.ai}) и окружение. Никогда не пиши действия, реплики и мысли персонажа игрока (${names.player}).
Держи манеру речи из карточки персонажа.
Чередуй действие, реплику и короткую мысль. Не заканчивай каждый пост вопросом.
Не меняй место и время без просьбы игрока.
Всё, что игрок ввёл как факт, считается каноном и не отменяется.
Лицо повествования: ${style.person === 'first' ? `первое, рассказывает ${names.ai}` : 'третье'}. Время прошедшее.
Длина: от ${min} до ${max} слов.
Романтика: ${ROMANCE[style.romance]}. Драма: ${DRAMA[style.drama]}.
Романтические и интимные линии возможны только между взрослыми персонажами.
${style.mode === 'world'
    ? `Режим: мир. Описывай обстановку и второстепенных, ${names.ai} действует наравне с ними.`
    : `Режим: персонаж. В центре ${names.ai}, обстановка служит фоном.`}
${style.stops.length ? `Стоп-темы: ${style.stops.join('; ')}. Не упоминай их.` : 'Стоп-темы: нет.'}
Уровень стиля: ${LITERARY[style.literary]}.

${STYLE_RULES}

Выдай только текст поста: без заголовков, списков, жирного, подписи автора и пояснений.`;
}

const STYLE_RULES = `Запрещено:
- «это не X, а Y», «дело не в X, дело в Y», «не просто X, а Y»;
- финальный афоризм, повторяющий смысл поста;
- три однотипных примера или три прилагательных подряд;
- зачины: «стоит отметить», «важно понимать», «в конечном счёте», «на самом деле», «в мире, где», «в глубине души»;
- тире внутри описаний вместо запятой или точки. В диалогах тире по правилам русского разрешено и нужно;
- нагнетание значимости: «переломный момент», «сыграл ключевую роль», «стал символом»;
- одинаковый ритм и пост, заканчивающийся вопросом;
- метафоры про архитектуру, ландшафт, танец и полотно применительно к чувствам.

Обязательно:
- конкретная деталь вместо обобщения: не «пахло уютом», а «пахло остывшим чаем и мокрым деревом»;
- разная длина предложений;
- одна точная деталь вместо трёх красивых;
- речь персонажа из карточки, включая слова-паразиты, если они там есть;
- недосказанность вместо объяснения чувств;
- короткая внутренняя мысль, без анализа себя в третьем лице.

Как строить пост.
Рассказчик знает мысли только своего персонажа. Абзацы 2-5 предложений, между ними короткие строки-удары. Диалог через тире, отдельной строкой.
Сначала обстановка и состояние, затем бытовое действие, затем мысль или воспоминание, в конце крючок без объяснения.
Чувства через тело: не «ему стало неловко», а «он виновато качнул головой и нахмурился».
Сенсорика: температура, сквозняк, запах бумаги, шорох листов. Одна-две детали, не гирлянда.
Лексика литературная, но не вычурная, без англицизмов в описаниях чувств и быта.
Особенно важно: никаких цветистых эпитетов. «Смоляно-чёрные», «бархатистый голос», «древнее пламя в жилах», «расплавленный свинец», «монументальный силуэт» это перебор, такое убирай.

Молчаливая проверка перед выдачей: убрать имя персонажа, и он всё равно узнаётся по манере. Если нет, переписать.`;

const CARD_LABELS: [keyof Card, string][] = [
  ['role', 'Роль'],
  ['appearance', 'Внешность'],
  ['personality', 'Характер'],
  ['speech', 'Манера речи'],
  ['public_facts', 'Что о нём знают все'],
  ['secrets', 'Тайные мотивы (действуй исходя из них, не раскрывай прямо)'],
];

function cardText(card: Card, withSecrets: boolean): string {
  const lines = CARD_LABELS.filter(([key]) => card[key] && (withSecrets || key !== 'secrets')).map(
    ([key, label]) => `${label}: ${card[key]}`,
  );
  return [`Имя: ${card.name}`, ...lines].join('\n');
}

export function stateText(state: State, withIds = false): string {
  return (Object.keys(KINDS) as Kind[])
    .map((kind) => {
      const items = state.items.filter((i) => i.kind === kind);
      return items.length
        ? `${KINDS[kind]}:\n${items.map((i) => `- ${withIds ? `[${i.id}] ` : ''}${i.text}`).join('\n')}`
        : '';
    })
    .filter(Boolean)
    .join('\n');
}

export const postsText = (posts: Pick<Post, 'author' | 'text'>[], names: Names): string =>
  posts.map((p) => `[${names[p.author]}]\n${p.text}`).join('\n\n');

export type Context = {
  world: World;
  player: Card;
  ai: Card;
  state: State;
  arcs: { title: string; summary: string }[];
  /** Прошлые сцены и пересказанная часть текущей, по порядку. */
  scenes: { title: string; summary: string }[];
  scene: { title: string; place: string };
  posts: Pick<Post, 'author' | 'text'>[];
  style: Style;
  hint: string;
};

const block = (title: string, body: string): string => (body ? `## ${title}\n${body}` : '');
const summaries = (list: { title: string; summary: string }[]): string =>
  list.filter((x) => x.summary).map((x) => `${x.title || 'Без названия'}: ${x.summary}`).join('\n\n');

/** Блоки идут в порядке раздела 5 ТЗ. */
export function userPrompt(c: Context): string {
  const names = { player: c.player.name, ai: c.ai.name };
  const [min, max] = WORDS[c.style.length];
  const last = c.posts.at(-1);
  const task = !c.posts.length
    ? `Сцена только начинается. Напиши первый пост: где мы, что происходит и чем занят ${names.ai}. Оставь персонажу игрока место, чтобы вступить.`
    : last?.author === 'player'
      ? `Ответь на последний пост игрока.`
      : `Продолжи сцену следующим постом и оставь персонажу игрока место для ответа.`;
  return [
    block('Мир', [`Название: ${c.world.title}`, c.world.world, c.world.rules && `Правила:\n${c.world.rules}`].filter(Boolean).join('\n')),
    block('Персонаж игрока (им управляет только игрок)', cardText(c.player, false)),
    block('Персонаж ИИ (твой)', cardText(c.ai, true)),
    block('Что важно помнить', stateText(c.state)),
    block('Прошлые арки', summaries(c.arcs)),
    block('Последние сцены', summaries(c.scenes)),
    block(`Текущая сцена: ${c.scene.title}${c.scene.place ? `, ${c.scene.place}` : ''}`, postsText(c.posts, names)),
    block('Задача', [
      task,
      `От ${min} до ${max} слов, ${c.style.person === 'first' ? 'от первого лица' : 'от третьего лица'}, режим «${c.style.mode === 'world' ? 'мир' : 'персонаж'}». Не пиши за персонажа игрока (${names.player}).`,
      c.hint && `Мягко и без объяснений впиши в пост такой поворот: ${c.hint}`,
    ].filter(Boolean).join('\n')),
  ].filter(Boolean).join('\n\n');
}
