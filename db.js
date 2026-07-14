'use strict';

// Postgres-backed data layer (Supabase). Exposes a tiny better-sqlite3-style
// API — db.prepare(sql).get()/.all()/.run() — but every call is ASYNC and
// returns a Promise, because node-postgres is async. Callers must `await`.
//
// Placeholders: write queries with `?` (like before); they are auto-converted
// to Postgres `$1, $2, …` positional params. Inserts that need the new row id
// must include `RETURNING id` so .run() can report lastInsertRowid.

const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  // Fail loudly at first query rather than silently doing nothing.
  console.warn('[db] DATABASE_URL is not set — database calls will fail.');
}

// One pool per warm serverless instance. Keep it small: Supabase's transaction
// pooler multiplexes, and serverless spins up many instances.
const pool = new Pool({
  connectionString,
  ssl: connectionString ? { rejectUnauthorized: false } : undefined,
  max: 3,
  idleTimeoutMillis: 10_000,
});

// Without this listener, an error on an idle pooled connection is thrown as an
// uncaught exception and crashes the whole serverless function. Log it instead;
// the failing query already rejects and surfaces a clean 500 to the caller.
pool.on('error', (err) => {
  console.error('[db] idle client error:', err.message);
});

// Convert "... WHERE x = ? AND y = ?" → "... WHERE x = $1 AND y = $2".
function toPg(sql) {
  let n = 0;
  return sql.replace(/\?/g, () => `$${++n}`);
}

function prepare(sql) {
  const text = toPg(sql);
  return {
    async get(...params) {
      const r = await pool.query(text, params);
      return r.rows[0];
    },
    async all(...params) {
      const r = await pool.query(text, params);
      return r.rows;
    },
    async run(...params) {
      const r = await pool.query(text, params);
      // If the query used RETURNING id, expose it as lastInsertRowid.
      const lastInsertRowid = r.rows[0] ? r.rows[0].id : undefined;
      return { lastInsertRowid, changes: r.rowCount };
    },
  };
}

// Run `fn` inside a single-connection BEGIN/COMMIT transaction (ROLLBACK on
// throw). `fn` receives a `prepare` function bound to the checked-out client so
// every statement runs on the same connection.
function tx(fn) {
  return async (...args) => {
    const client = await pool.connect();
    const boundPrepare = (sql) => {
      const text = toPg(sql);
      return {
        async get(...p) { return (await client.query(text, p)).rows[0]; },
        async all(...p) { return (await client.query(text, p)).rows; },
        async run(...p) {
          const r = await client.query(text, p);
          return { lastInsertRowid: r.rows[0] ? r.rows[0].id : undefined, changes: r.rowCount };
        },
      };
    };
    try {
      await client.query('BEGIN');
      const result = await fn(boundPrepare, ...args);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch { /* ignore */ }
      throw err;
    } finally {
      client.release();
    }
  };
}

module.exports = { prepare, tx, pool };
