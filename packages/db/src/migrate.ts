// Apply the migrations in packages/db/migrations: bun run db:migrate
// Compose runs this once (the `migrate` service) before the workers start.
import path from "node:path";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { closeDb, getDb } from "./client.ts";

const migrationsFolder = path.resolve(import.meta.dir, "../migrations");

try {
  await migrate(getDb(), { migrationsFolder });
  console.log("[db] migrations applied");
} catch (error) {
  console.error(`[db] migration failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  await closeDb();
}
