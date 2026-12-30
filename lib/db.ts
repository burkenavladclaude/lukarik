import 'server-only';
import postgres from 'postgres';

type Sql = ReturnType<typeof postgres>;
const store = globalThis as typeof globalThis & { __lukarikSql?: Sql };

// Соединение создаётся при первом запросе, чтобы сборка не требовала базы.
export function db(): Sql {
  if (!store.__lukarikSql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL не задан');
    store.__lukarikSql = postgres(url, { max: 8, idle_timeout: 60, connect_timeout: 10, onnotice() {} });
  }
  return store.__lukarikSql;
}
