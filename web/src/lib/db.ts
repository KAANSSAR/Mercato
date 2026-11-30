import "server-only";
import postgres from "postgres";

// Server-only connection to Supabase Postgres. Visitors never get a key: pages are rendered
// on the server and cached. On Vercel, use the transaction pooler (port 6543) in DATABASE_URL.
// Without DATABASE_URL (a local build with no database) every query returns no rows, so the
// site builds and renders its empty states instead of failing.
const url = process.env.DATABASE_URL;
// max_pipeline 1: postgres.js normally pipelines up to 100 queries on one connection, and
// through Supabase's transaction pooler a pipelined query can wait forever for its answer.
// One query per connection at a time avoids that.
const OPTIONS = { prepare: false, connect_timeout: 10, max_pipeline: 1 } as const;

// During `next build`, Next abandons and restarts prerenders, and a shared pool can be left
// waiting on a connection that belonged to an abandoned one, which hangs every later query.
// So the build gives each query its own short-lived connection; the running site shares a pool.
const BUILD = process.env.NEXT_PHASE === "phase-production-build";

export const sql = url && !BUILD ? postgres(url, { ...OPTIONS, max: 10, idle_timeout: 20 }) : null;

const TIMEOUT_MS = 25_000;

class QueryTimeout extends Error {}

export async function rows<T>(
  run: (db: postgres.Sql) => Promise<T[]>,
): Promise<T[]> {
  if (!url) return [];
  const db = sql ?? postgres(url, { ...OPTIONS, max: 1, idle_timeout: 1 });
  const start = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // a query that hangs fails loudly instead of stalling the page (or the build) forever
    return await Promise.race([
      run(db),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new QueryTimeout(
          `database query timed out after ${TIMEOUT_MS / 1000}s: ${run.toString().slice(0, 160)}`)),
          TIMEOUT_MS);
      }),
    ]);
  } catch (e) {
    if (e instanceof QueryTimeout) throw e;
    console.error("database query failed", e);
    return [];
  } finally {
    clearTimeout(timer);
    if (db !== sql) db.end({ timeout: 1 }).catch(() => {});
    const ms = Date.now() - start;
    if (ms > 3000) console.warn(`slow database query: ${ms}ms`, run.toString().slice(0, 160));
  }
}
