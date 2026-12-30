import 'server-only';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { db } from './db';
import { COOKIE, TOKEN_RE, unsign } from './session';

export type User = { token: string; name: string };

export const userByToken = cache(async (token: string): Promise<User | null> => {
  if (!TOKEN_RE.test(token)) return null;
  const [user] = await db()<User[]>`select token, name from users where token = ${token}`;
  return user ?? null;
});

export async function currentUser(): Promise<User | null> {
  const token = unsign((await cookies()).get(COOKIE)?.value);
  return token ? userByToken(token) : null;
}
