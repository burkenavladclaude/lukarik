import { notFound } from 'next/navigation';
import { personal } from '@/app/meta';
import { userByToken } from '@/lib/auth';
import { NewStory } from './new-story';

export const metadata = personal(undefined, 'Новая ролка');

export default async function NewPage({ params }: { params: Promise<{ token: string }> }) {
  const user = await userByToken((await params).token);
  if (!user) notFound();
  return <NewStory home={`/s/${user.token}`} />;
}
