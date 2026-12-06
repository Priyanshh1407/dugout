import type { NextConfig } from "next";
import { loadEnvConfig } from "@next/env";
import path from "node:path";

// One .env for the whole repo (GEMINI_API_KEY, GROQ_API_KEY) at the repo root, shared with the
// Python pipeline. On Vercel there's no file: the dashboard's environment variables are used.
loadEnvConfig(path.resolve(process.cwd(), ".."));

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
};

export default nextConfig;
