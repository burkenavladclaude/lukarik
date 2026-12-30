import { randomBytes } from 'node:crypto';
import postgres from 'postgres';
import { need } from './env.ts';

const MAX_USERS = 5;
const name = process.argv.slice(2).join(' ').trim();
if (!name) {
  console.error('Использование: npm run create-user -- Имя');
  process.exit(1);
}

const sql = postgres(need('DATABASE_URL'), { max: 1, onnotice() {} });
try {
  const token = randomBytes(24).toString('base64url');
  const created = await sql.begin(async (tx) => {
    await tx`lock table users in exclusive mode`;
    const [row] = await tx<{ n: number }[]>`select count(*)::int as n from users`;
    if ((row?.n ?? 0) >= MAX_USERS) return false;
    await tx`insert into users (token, name) values (${token}, ${name})`;
    return true;
  });
  if (created) {
    const base = (process.env.APP_URL || 'http://localhost:3100').replace(/\/+$/, '');
    console.log(`${name}: ${base}/s/${token}`);
  } else {
    console.error(`Уже есть ${MAX_USERS} пользователей, это предел.`);
    process.exitCode = 1;
  }
} finally {
  await sql.end();
}
