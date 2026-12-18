import "dotenv/config";
import { defineConfig } from "drizzle-kit";
export default defineConfig({
  schema: ["./src/server/auth-schema.ts", "./src/server/schema.ts"],
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL! },
});
