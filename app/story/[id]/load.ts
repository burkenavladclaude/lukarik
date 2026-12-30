import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { personal } from '@/app/meta';
import { currentUser } from '@/lib/auth';
import { getStory } from '@/lib/stories';

export type StoryProps = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Ролка и её хозяин или 404: чужую ролку от несуществующей не отличить. */
export async function loadStory(params: StoryProps['params']) {
  const user = await currentUser();
  const story = user && (await getStory(user.token, (await params).id));
  if (!story) notFound();
  return { user, story };
}

export async function storyMetadata({ params }: Pick<StoryProps, 'params'>): Promise<Metadata> {
  const user = await currentUser();
  const story = user && (await getStory(user.token, (await params).id));
  return personal(user?.token, story?.title);
}
