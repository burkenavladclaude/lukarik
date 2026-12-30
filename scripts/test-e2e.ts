// Сквозные тесты целиком: отдельная база <имя>_test, заглушка моделей и собранное приложение на своём порту.
// Настоящие ключи из .env.local сюда не попадают. Перед запуском нужен npm run build.
import { spawn, type ChildProcess } from 'node:child_process';
import { readdirSync } from 'node:fs';
import postgres from 'postgres';
import { need } from './env.ts';

const APP = 3101;
const MOCK = 3198;
const url = new URL(need('DATABASE_URL'));
if (!['127.0.0.1', 'localhost'].includes(url.hostname)) throw new Error('Тесты работают только с локальной базой');
const main = url.pathname.slice(1).replace(/_test$/, '');
const server = postgres(url.href, { max: 1, onnotice() {} });
const [exists] = await server`select 1 from pg_database where datname = ${`${main}_test`}`;
if (!exists) await server`create database ${server(`${main}_test`)}`;
await server.end();
url.pathname = `/${main}_test`;

const env: NodeJS.ProcessEnv = {
  ...process.env,
  NODE_ENV: 'production',
  DATABASE_URL: url.href,
  APP_URL: `http://localhost:${APP}`,
  TEST_BASE_URL: `http://localhost:${APP}`,
  SESSION_SECRET: 'только-для-сквозных-тестов',
  ADMIN_TOKEN: 'admin-token-for-e2e-tests',
  GEMINI_API_KEY: 'mock', GEMINI_MODEL: 'gemini-flash-latest', GEMINI_REPLY_THINKING: '', GEMINI_BASE_URL: `http://127.0.0.1:${MOCK}/gemini`,
  GEMINI_PRICE_IN: '', GEMINI_PRICE_OUT: '',
  OPENROUTER_API_KEY: 'mock', OPENROUTER_MODEL: 'mock/second', OPENROUTER_BASE_URL: `http://127.0.0.1:${MOCK}/openrouter`,
  DAILY_POST_LIMIT: '60', DAILY_TURN_LIMIT: '10', DAILY_SUMMARY_LIMIT: '20', MONTHLY_BUDGET_USD: '500',
  MOCK_PORT: String(MOCK), MOCK_DELAY_MS: '5',
};
const run = (...args: string[]) => spawn(process.execPath, args, { env, stdio: 'inherit' });
const finish = (child: ChildProcess) => new Promise<number>((resolve) => child.on('exit', (code) => resolve(code ?? 1)));
const ready = async (address: string) => {
  for (let i = 0; i < 100; i++) {
    if (await fetch(address).then(() => true, () => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Не запустилось: ${address}`);
};

let code = await finish(run('--import', 'tsx', 'scripts/migrate.ts'));
if (code === 0) {
  const services = [
    run('--import', 'tsx', 'scripts/mock-model.ts'),
    run('node_modules/next/dist/bin/next', 'start', '-p', String(APP), '-H', '127.0.0.1'),
  ];
  try {
    await Promise.all([ready(`http://127.0.0.1:${MOCK}/log`), ready(`http://127.0.0.1:${APP}/`)]);
    const files = readdirSync('tests/e2e').map((file) => `tests/e2e/${file}`);
    for (const group of [files.filter((f) => f.endsWith('.test.ts')), files.filter((f) => f.endsWith('.serial.ts'))]) {
      code = (await finish(run('--import', 'tsx', '--test', ...group))) || code;
    }
  } finally {
    for (const service of services) service.kill();
  }
}
process.exit(code);
