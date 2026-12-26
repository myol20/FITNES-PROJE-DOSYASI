import { mkdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

export type SqlParam = string | number | boolean | Date | null;

export type Db = {
  query<T extends Record<string, unknown>>(
    sql: string,
    params?: SqlParam[],
  ): Promise<T[]>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
};

export async function openPglite(dataDir?: string): Promise<Db> {
  if (dataDir) {
    mkdirSync(dataDir, { recursive: true });
  }
  const client = dataDir ? new PGlite(dataDir) : new PGlite();
  return {
    async query<T extends Record<string, unknown>>(
      sql: string,
      params: SqlParam[] = [],
    ): Promise<T[]> {
      const result = await client.query<T>(sql, params);
      return result.rows;
    },
    async exec(sql: string): Promise<void> {
      await client.exec(sql);
    },
    async close(): Promise<void> {
      await client.close();
    },
  };
}

export async function openPostgres(connectionString: string): Promise<Db> {
  const pool = new pg.Pool({ connectionString, max: 8 });
  return {
    async query<T extends Record<string, unknown>>(
      sql: string,
      params: SqlParam[] = [],
    ): Promise<T[]> {
      const result = await pool.query<T>(sql, params);
      return result.rows;
    },
    async exec(sql: string): Promise<void> {
      await pool.query(sql);
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };
}

const DEV_PGLITE_DIR = ".data/pglite-dev";

export async function openDb(databaseUrl: string | undefined): Promise<Db> {
  if (databaseUrl && databaseUrl.length > 0) {
    return openPostgres(databaseUrl);
  }
  const nodeEnv = process.env.NODE_ENV ?? "development";
  if (nodeEnv === "development") {
    return openPglite(DEV_PGLITE_DIR);
  }
  return openPglite();
}
