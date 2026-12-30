'use client';

import type { Card, Owner, World } from '@/lib/types';
import { Field } from './ui';

export function WorldFields({ value, onChange }: { value: World; onChange: (value: World) => void }) {
  const set = (key: keyof World) => (text: string) => onChange({ ...value, [key]: text });
  return (
    <>
      <Field label="Название" value={value.title} onChange={set('title')} hint="Без названия" />
      <Field label="Описание мира" long value={value.world} onChange={set('world')} hint="Где и когда всё происходит, что здесь обычно, а что нет" />
      <Field label="Правила" long value={value.rules} onChange={set('rules')} hint="Что в этом мире нельзя нарушать" />
    </>
  );
}

export function CardFields({ owner, value, onChange }: { owner: Owner; value: Card; onChange: (value: Card) => void }) {
  const set = (key: keyof Card) => (text: string) => onChange({ ...value, [key]: text });
  return (
    <>
      <Field label="Имя" value={value.name} onChange={set('name')} />
      <Field label="Роль" long value={value.role} onChange={set('role')} hint="Кто это и чем занят" />
      <Field label="Внешность" long value={value.appearance} onChange={set('appearance')} />
      <Field label="Характер" long value={value.personality} onChange={set('personality')} />
      <Field label="Манера речи" long value={value.speech} onChange={set('speech')} hint="Как строит фразы, любимые словечки, паузы" />
      <Field label="Что о нём знают все" long value={value.public_facts} onChange={set('public_facts')} />
      <Field
        label="Тайные мотивы"
        long
        value={value.secrets}
        onChange={set('secrets')}
        hint={owner === 'ai' ? 'ИИ будет действовать исходя из них, но не раскроет сразу' : 'Заметка для вас: ИИ её не увидит'}
      />
    </>
  );
}
