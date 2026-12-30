import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import postgres from 'postgres';
import { need } from './env.ts';

const dir = path.join(import.meta.dirname, '..', 'migrations');
const sql = postgres(need('DATABASE_URL'), { max: 1, onnotice() {} });

try {
  await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    const body = await readFile(path.join(dir, file), 'utf8');
    const applied = await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(7252019)`;
      const [done] = await tx`select 1 from schema_migrations where name = ${file}`;
      if (done) return false;
      await tx.unsafe(body);
      await tx`insert into schema_migrations (name) values (${file})`;
      return true;
    });
    console.log(`${applied ? 'применена' : 'уже есть '} ${file}`);
  }
} finally {
  await sql.end();
}
