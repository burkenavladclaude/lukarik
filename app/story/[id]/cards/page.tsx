import { KINDS, toState, type Kind } from '@/lib/state';
import { loadStory, storyMetadata, type StoryProps } from '../load';
import { CardsForm } from './cards-form';

export const generateMetadata = storyMetadata;

export default async function CardsPage({ params }: StoryProps) {
  const { story } = await loadStory(params);
  const { items } = toState(story.state);
  return (
    <CardsForm storyId={story.id} world={{ title: story.title, world: story.world, rules: story.rules }} player={story.player} ai={story.ai}>
      <section className="panel">
        <h2>Что помнит история</h2>
        {items.length ? (Object.keys(KINDS) as Kind[]).filter((kind) => items.some((i) => i.kind === kind)).map((kind) => (
          <div key={kind}>
            <p className="dim">{KINDS[kind]}</p>
            <ul>{items.filter((i) => i.kind === kind).map((i) => <li key={i.id}>{i.text}</li>)}</ul>
          </div>
        )) : <p className="dim">Пока ничего. Память пополняется после каждого сохранённого ответа.</p>}
      </section>
    </CardsForm>
  );
}
