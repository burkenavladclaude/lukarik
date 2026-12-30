import { NextResponse, type NextRequest } from 'next/server';
import { userByToken } from './lib/auth';
import { COOKIE, sign } from './lib/session';

// Переход по личной ссылке запоминает человека: дальше страницы /story работают по cookie.
export async function proxy(request: NextRequest) {
  const token = request.nextUrl.pathname.split('/')[2] ?? '';
  const response = NextResponse.next();
  const value = (await userByToken(token)) ? sign(token) : null;
  if (value) {
    response.cookies.set(COOKIE, value, {
      httpOnly: true,
      sameSite: 'lax',
      secure: (process.env.APP_URL ?? '').startsWith('https://'),
      path: '/',
      maxAge: 60 * 60 * 24 * 400,
    });
  }
  return response;
}

export const config = { matcher: '/s/:path*' };
