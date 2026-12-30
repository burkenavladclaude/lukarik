import { limits } from '@/lib/limits';
import { configured } from '@/lib/models';
import { loadStory, storyMetadata, type StoryProps } from '../load';
import { SettingsForm } from './settings-form';

export const generateMetadata = storyMetadata;

export default async function SettingsPage({ params }: StoryProps) {
  const { story } = await loadStory(params);
  return <SettingsForm storyId={story.id} initial={story.style} second={configured('openrouter')} dailyPosts={limits().posts} />;
}
