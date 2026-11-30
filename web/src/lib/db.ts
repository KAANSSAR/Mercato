import "server-only";
import postgres from "postgres";

// Server-only connection to Supabase Postgres. Visitors never get a key: pages are rendered
// on the server and cached. On Vercel, use the transaction pooler (port 6543) in DATABASE_URL.
// Without DATABASE_URL (a local build with no database) every query returns no rows, so the
// site builds and renders its empty states instead of failing.
const url = process.env.DATABASE_URL;

export const sql = url
  ? postgres(url, { prepare: false, max: 10, idle_timeout: 20, connect_timeout: 10 })
  : null;

export async function rows<T>(
  run: (db: postgres.Sql) => Promise<T[]>,
): Promise<T[]> {
  if (!sql) return [];
  const start = Date.now();
  try {
    return await run(sql);
  } catch (e) {
    console.error("database query failed", e);
    return [];
  } finally {
    // shows up in the Vercel build and function logs when the database is slow
    const ms = Date.now() - start;
    if (ms > 3000) console.warn(`slow database query: ${ms}ms`, run.toString().slice(0, 160));
  }
}
