import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { personal } from '@/app/meta';
import { userByToken } from '@/lib/auth';
import { listStories } from '@/lib/stories';

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  return personal((await userByToken(token)) ? token : undefined);
}

const date = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', timeZone: process.env.LIMIT_TIMEZONE || 'Europe/Vilnius' });

export default async function Stories({ params }: Props) {
  const user = await userByToken((await params).token);
  if (!user) notFound();
  const stories = await listStories(user.token);

  return (
    <main className="page">
      <header className="bar">
        <h1>Lukarik</h1>
        <Link className="btn primary" href={`/s/${user.token}/new`}>Новая</Link>
      </header>
      {stories.length ? (
        <ul className="list">
          {stories.map((story) => (
            <li key={story.id}>
              <Link href={`/story/${story.id}`}>
                <strong>{story.title}</strong>
                <span className="dim meta">
                  <span>{story.scene}</span>
                  <time dateTime={story.updated_at.toISOString()}>{date.format(story.updated_at)}</time>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="dim">Ролок пока нет. Нажмите «Новая», чтобы придумать мир и двух персонажей.</p>
      )}
    </main>
  );
}
