import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { searchPath } from "../src/server/search-path";

// Published tenders and submitted offers can never be deleted, so each run
// gets its own database instead of leaving fixtures in the development one.
async function run(connectionString: string, sql: string) {
  const client = new Client({ connectionString });

  await client.connect();

  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

export default async function setup() {
  const server = process.env.DATABASE_URL;

  if (!server) throw new Error("Definí DATABASE_URL para test:postgres.");

  const name = "bob_test_" + crypto.randomUUID().replaceAll("-", "");
  const url = new URL(server);

  url.pathname = "/" + name;
  await run(server, `CREATE DATABASE "${name}"`);

  const drop = () => run(server, `DROP DATABASE "${name}" WITH (FORCE)`);

  try {
    await migrateInto(url.toString());
  } catch (error) {
    await drop();
    throw error;
  }

  process.env.DATABASE_URL = url.toString();

  return drop;
}

async function migrateInto(connectionString: string) {
  const client = new Client({ connectionString, options: searchPath });

  await client.connect();

  try {
    await migrate(drizzle(client), { migrationsFolder: "drizzle" });
  } finally {
    await client.end();
  }
}
