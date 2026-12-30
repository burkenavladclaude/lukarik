import nextEnv from '@next/env';

// Те же правила, что у Next: .env.local, .env.production и так далее.
nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV !== 'production', { info() {}, error: console.error });

export function need(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Не задана переменная ${name}`);
    process.exit(1);
  }
  return value;
}
