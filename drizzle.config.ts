import "dotenv/config";
import { defineConfig } from "drizzle-kit";
import { pinSearchPath } from "./src/server/search-path";
export default defineConfig({
  schema: ["./src/server/auth-schema.ts", "./src/server/schema.ts"],
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: pinSearchPath(process.env.DATABASE_URL!) },
});
