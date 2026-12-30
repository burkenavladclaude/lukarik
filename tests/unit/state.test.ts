import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyChanges, KEEP, parseJson, toState } from '../../lib/state';

test('пустое и битое состояние превращается в чистое', () => {
  assert.deepEqual(toState({}), { next: 1, items: [] });
  assert.deepEqual(toState({ next: 'x', items: [{ id: 4, kind: 'fact', text: 'а' }, { id: 5, kind: 'чужое', text: 'б' }, null] }),
    { next: 5, items: [{ id: 4, kind: 'fact', text: 'а' }] });
});

test('изменения добавляют, уточняют и закрывают записи', () => {
  let s = applyChanges(toState({}), { changes: [{ kind: 'fact', text: 'Марк хромает' }, { kind: 'thread', text: 'Кто прислал письмо' }] });
  assert.deepEqual(s.items.map((i) => i.id), [1, 2]);
  s = applyChanges(s, { changes: [{ kind: 'fact', text: 'Марк хромает на левую ногу', replaces: 1 }, { close: 2 }] });
  assert.deepEqual(s.items, [{ id: 3, kind: 'fact', text: 'Марк хромает на левую ногу' }]);
});

test('повторы, мусор и всё сверх трёх пропускаются', () => {
  const s = applyChanges(toState({}), { changes: [{ kind: 'fact', text: 'А' }, { kind: 'fact', text: 'а' }, { kind: 'нет', text: 'в' }, { kind: 'fact', text: 'четвёртое' }] });
  assert.deepEqual(s.items.map((i) => i.text), ['А']);
  assert.deepEqual(applyChanges(s, null), s);
});

test('старые записи уступают место новым, другие виды не страдают', () => {
  let s = applyChanges(toState({}), { changes: [{ kind: 'promise', text: 'вернуть книгу' }] });
  for (let i = 0; i < KEEP + 5; i++) s = applyChanges(s, { changes: [{ kind: 'fact', text: `факт ${i}` }] });
  assert.equal(s.items.filter((i) => i.kind === 'fact').length, KEEP);
  assert.equal(s.items.filter((i) => i.kind === 'promise').length, 1);
});

test('JSON достаётся из обёртки', () => {
  assert.deepEqual(parseJson('```json\n{"changes": []}\n```'), { changes: [] });
  assert.equal(parseJson('извините, не могу'), null);
  assert.equal(parseJson('{"a": '), null);
});
