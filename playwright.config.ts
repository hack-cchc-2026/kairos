import "dotenv/config";
import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  use: {
    baseURL: process.env.BETTER_AUTH_URL,
    channel: process.env.BROWSER_CHANNEL,
  },
});
