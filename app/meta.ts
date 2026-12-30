import type { Metadata } from 'next';

/** Метаданные страницы с личным манифестом, чтобы иконка на домашнем экране открывала нужного человека. */
export function personal(token: string | undefined, title?: string): Metadata {
  return { title: title ? `${title} · Lukarik` : 'Lukarik', manifest: token ? `/s/${token}/app.webmanifest` : undefined };
}
