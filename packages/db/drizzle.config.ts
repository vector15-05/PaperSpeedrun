import { defineConfig } from "drizzle-kit";

// `bun run db:generate` writes SQL migrations from src/schema.ts into migrations/.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./migrations",
});
