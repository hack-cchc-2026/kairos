import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { searchPath } from "./search-path";
export const db = drizzle(
  new Pool({ connectionString: process.env.DATABASE_URL, options: searchPath }),
);
