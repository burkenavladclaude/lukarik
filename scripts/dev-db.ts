// Локальный Postgres без установки: данные лежат в .pgdata, Ctrl+C останавливает.
import { existsSync } from 'node:fs';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

const databaseDir = process.env.DEV_DB_DIR || path.join(process.cwd(), '.pgdata');
const port = Number(process.env.DEV_DB_PORT || 54329);
const pg = new EmbeddedPostgres({
  databaseDir,
  port,
  user: 'lukarik',
  password: 'lukarik',
  persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog() {},
});

if (!existsSync(path.join(databaseDir, 'PG_VERSION'))) await pg.initialise();
await pg.start();
try {
  await pg.createDatabase('lukarik');
} catch {
  // база уже создана прошлым запуском
}
console.log(`DATABASE_URL=postgres://lukarik:lukarik@127.0.0.1:${port}/lukarik`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void pg.stop().then(() => process.exit(0)));
}
