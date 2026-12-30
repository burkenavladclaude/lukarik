import assert from 'node:assert/strict';
import { test } from 'node:test';
import { systemPrompt, userPrompt, type Context } from '../../lib/prompt';
import { DEFAULT_STYLE, EMPTY_CARD, toStyle } from '../../lib/types';

const names = { player: 'Лиза', ai: 'Марк' };
const context: Context = {
  world: { title: 'Порт', world: 'ОПИСАНИЕ', rules: 'ЗАКОНЫ' },
  player: { ...EMPTY_CARD, name: 'Лиза', role: 'РОЛЬ-ИГРОКА', secrets: 'ТАЙНА-ИГРОКА' },
  ai: { ...EMPTY_CARD, name: 'Марк', role: 'РОЛЬ-ИИ', secrets: 'ТАЙНА-ИИ' },
  state: { next: 2, items: [{ id: 1, kind: 'fact', text: 'ФАКТ' }] },
  arcs: [{ title: 'Арка', summary: 'РЕЗЮМЕ-АРКИ' }],
  scenes: [{ title: 'Сцена 1', summary: 'РЕЗЮМЕ-СЦЕНЫ' }],
  scene: { title: 'Сцена 2', place: 'пристань' },
  posts: [{ author: 'player', text: 'ПОСТ-ИГРОКА' }],
  style: DEFAULT_STYLE,
  hint: '',
};

test('блоки идут в порядке раздела 5', () => {
  const text = userPrompt(context);
  const order = ['ОПИСАНИЕ', 'ЗАКОНЫ', 'РОЛЬ-ИГРОКА', 'РОЛЬ-ИИ', 'ТАЙНА-ИИ', 'ФАКТ', 'РЕЗЮМЕ-АРКИ', 'РЕЗЮМЕ-СЦЕНЫ', 'ПОСТ-ИГРОКА', '## Задача'].map((x) => text.indexOf(x));
  assert.ok(order.every((at) => at >= 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test('тайны персонажа игрока модель не видит', () => {
  assert.ok(!userPrompt(context).includes('ТАЙНА-ИГРОКА'));
});

test('поворот попадает в задачу', () => {
  assert.match(userPrompt({ ...context, hint: 'гаснет свет' }), /поворот: гаснет свет$/);
});

test('настройки меняют системный промпт', () => {
  const base = systemPrompt(DEFAULT_STYLE, names);
  assert.match(base, /от 350 до 500 слов/);
  assert.match(base, /Режим: персонаж/);
  assert.match(base, /повествования: третье/);
  const other = systemPrompt({ ...DEFAULT_STYLE, mode: 'world', length: 'short', person: 'first', stops: ['пауки', 'война'] }, names);
  assert.match(other, /от 80 до 140 слов/);
  assert.match(other, /Режим: мир/);
  assert.match(other, /повествования: первое, рассказывает Марк/);
  assert.match(other, /Стоп-темы: пауки; война/);
});

test('запрет писать за игрока и правила стиля есть в каждом запросе', () => {
  for (const mode of ['character', 'world'] as const) {
    const text = systemPrompt({ ...DEFAULT_STYLE, mode }, names);
    assert.match(text, /Никогда не пиши действия, реплики и мысли персонажа игрока \(Лиза\)/);
    for (const rule of ['тире внутри описаний вместо запятой или точки', 'одна точная деталь вместо трёх красивых', '«расплавленный свинец»', 'Молчаливая проверка перед выдачей']) {
      assert.ok(text.includes(rule), rule);
    }
  }
});

test('некорректные настройки не портят сохранённые', () => {
  const saved = { ...DEFAULT_STYLE, romance: 3, length: 'short' as const };
  assert.deepEqual(toStyle({ romance: 9, length: 'огромная', drama: '2', stops: ['  а ', '', 5] }, saved), { ...saved, stops: ['а'] });
});

test('модель не додумывает факты об игроке, не ставит звёздочки и меняет зачины', () => {
  const text = systemPrompt(DEFAULT_STYLE, { player: 'Тая', ai: 'Глеб' });
  for (const rule of ['Не придумывай факты о персонаже игрока и его близких', 'звёздочек', 'Начинай пост иначе, чем прошлые посты сцены']) assert.ok(text.includes(rule), rule);
});
