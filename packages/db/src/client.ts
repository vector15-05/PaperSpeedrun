import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { requireConfig } from "@ps/shared";
import * as schema from "./schema.ts";

// One Postgres connection pool per process, created on first use.

export type Db = ReturnType<typeof createDb>;

function createDb(url: string) {
  const client = new SQL({ url, max: 5 });
  return drizzle({ client, schema });
}

let db: Db | undefined;

export function getDb(): Db {
  db ??= createDb(requireConfig("DATABASE_URL"));
  return db;
}

export async function closeDb(): Promise<void> {
  await db?.$client.close();
  db = undefined;
}
