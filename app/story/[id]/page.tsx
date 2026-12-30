import { notFound } from 'next/navigation';
import { UUID_RE } from '@/lib/http';
import { sceneView } from '@/lib/scenes';
import { listScenes } from '@/lib/stories';
import { loadStory, storyMetadata, type StoryProps } from './load';
import { Scene } from './scene';

export const generateMetadata = storyMetadata;

export default async function StoryPage({ params, searchParams }: StoryProps) {
  const { user, story } = await loadStory(params);
  const scenes = await listScenes(story.id);
  const current = scenes.at(-1);
  const wanted = (await searchParams).scene;
  const sceneId = typeof wanted === 'string' && UUID_RE.test(wanted) ? wanted : current?.id;
  const view = sceneId ? await sceneView(story.id, sceneId) : null;
  if (!view || !current) notFound();

  return (
    <Scene
      key={view.scene.id}
      home={`/s/${user.token}`}
      storyId={story.id}
      title={story.title}
      names={{ player: story.player.name, ai: story.ai.name }}
      mode={story.style.mode}
      scenes={[...scenes]}
      initial={view}
      past={view.scene.id !== current.id}
    />
  );
}
