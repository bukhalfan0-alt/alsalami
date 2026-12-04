import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  turbopack: {
    resolveAlias: {
      "./identity.dev.js": "./identity.dev.ts",
    },
  },
  webpack: (config) => {
    config.resolve.extensionAlias = {
      ".js": [".ts", ".tsx", ".js"],
    };
    config.resolve.alias = {
      ...config.resolve.alias,
      [path.resolve(__dirname, "cursor/identity.dev.js")]: path.resolve(
        __dirname,
        "cursor/identity.dev.ts",
      ),
    };
    return config;
  },
};

export default nextConfig;
