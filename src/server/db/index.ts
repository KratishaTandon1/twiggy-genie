import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import { CONFIG } from '../config.js';

export type SqlParam = string | number | boolean | null | undefined;

export interface RunResult {
  changes: number;
}

export interface DbClient {
  readonly dialect: 'sqlite' | 'postgres';
  exec(sql: string): Promise<void>;
  query<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | null>;
  run(sql: string, params?: SqlParam[]): Promise<RunResult>;
  transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/**
 * Converts `?` positional placeholders to Postgres `$1, $2, ...` while ignoring `?`
 * inside single-quoted string literals.
 */
function toPgParams(sql: string): string {
  let out = '';
  let idx = 0;
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
      continue;
    }
    if (ch === '?' && !inSingleQuote) {
      idx++;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function normalizeSqliteParams(params: SqlParam[] = []): (string | number | null)[] {
  return params.map((p) => {
    if (p === undefined || p === null) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p;
  });
}

function cloneRow<T>(row: unknown): T {
  return Object.assign({}, row) as T;
}

export class SqliteDb implements DbClient {
  readonly dialect = 'sqlite' as const;
  private db: DatabaseSync;

  constructor(filePath: string) {
    this.db = new DatabaseSync(filePath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
  }

  async exec(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...normalizeSqliteParams(params));
    return rows.map((r) => cloneRow<T>(r));
  }

  async queryOne<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T | null> {
    const stmt = this.db.prepare(sql);
    const row = stmt.get(...normalizeSqliteParams(params));
    return row ? cloneRow<T>(row) : null;
  }

  async run(sql: string, params: SqlParam[] = []): Promise<RunResult> {
    const stmt = this.db.prepare(sql);
    const res = stmt.run(...normalizeSqliteParams(params));
    return { changes: Number(res.changes ?? 0) };
  }

  async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = await fn(this);
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

class PgExecutor implements DbClient {
  readonly dialect = 'postgres' as const;

  constructor(
    private executor: pg.Pool | pg.PoolClient,
    private pool: pg.Pool,
    private inTx: boolean,
  ) {}

  async exec(sql: string): Promise<void> {
    await this.executor.query(sql);
  }

  async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    const normalized = params.map((p) => (p === undefined ? null : p));
    const res = await this.executor.query(toPgParams(sql), normalized);
    return res.rows.map((r) => cloneRow<T>(r));
  }

  async queryOne<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  async run(sql: string, params: SqlParam[] = []): Promise<RunResult> {
    const normalized = params.map((p) => (p === undefined ? null : p));
    const res = await this.executor.query(toPgParams(sql), normalized);
    return { changes: Number(res.rowCount ?? 0) };
  }

  async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
    if (this.inTx) {
      return fn(this);
    }
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const tx = new PgExecutor(client, this.pool, true);
      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    if (!this.inTx) {
      await this.pool.end();
    }
  }
}

export function createDatabase(opts?: { sqlitePath?: string; databaseUrl?: string }): DbClient {
  const databaseUrl = opts?.databaseUrl ?? CONFIG.databaseUrl;
  if (databaseUrl) {
    const pool = new pg.Pool({
      connectionString: databaseUrl,
      ssl: databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1')
        ? false
        : { rejectUnauthorized: false },
      max: 10,
    });
    return new PgExecutor(pool, pool, false);
  }
  const sqlitePath = opts?.sqlitePath ?? CONFIG.sqlitePath;
  return new SqliteDb(sqlitePath);
}
