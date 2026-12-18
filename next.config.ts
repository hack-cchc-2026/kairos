import type { NextConfig } from "next";
const config: NextConfig = {
  serverExternalPackages: [
    "pg",
    "deepagents",
    "langchain",
    "@langchain/core",
    "@langchain/openai",
    "unpdf",
    "better-auth",
  ],
  devIndicators: false,
};
export default config;
