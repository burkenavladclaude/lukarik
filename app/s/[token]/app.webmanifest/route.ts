import { userByToken } from '@/lib/auth';

// Манифест личный: у приложения с домашнего экрана своё хранилище cookie, и вход туда идёт по start_url.
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await userByToken(token))) return new Response(null, { status: 404 });
  return Response.json(
    {
      name: 'Lukarik',
      short_name: 'Lukarik',
      lang: 'ru',
      id: '/',
      start_url: `/s/${token}`,
      scope: '/',
      display: 'standalone',
      background_color: '#0D0D0F',
      theme_color: '#0D0D0F',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'private, no-cache' } },
  );
}
