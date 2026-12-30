import { createHmac, timingSafeEqual } from 'node:crypto';

export const COOKIE = 'lukarik';
export const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

function mac(token: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) throw new Error('SESSION_SECRET не задан или короче 16 символов');
  return createHmac('sha256', secret).update(token).digest('base64url');
}

export const sign = (token: string): string => `${token}.${mac(token)}`;

export function unsign(value: string | undefined): string | null {
  if (!value) return null;
  const dot = value.indexOf('.');
  const token = value.slice(0, dot);
  if (dot < 0 || !TOKEN_RE.test(token)) return null;
  const given = Buffer.from(value.slice(dot + 1));
  const expected = Buffer.from(mac(token));
  return given.length === expected.length && timingSafeEqual(given, expected) ? token : null;
}
