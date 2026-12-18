import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "path";

const rootPackageJson = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "../../package.json"), "utf8"),
) as {
  version?: string;
  imifyMetadata?: {
    versionType?: string;
  };
};

const appVersion = String(rootPackageJson.version ?? "0.0.0");
const appVersionType = String(
  rootPackageJson.imifyMetadata?.versionType ?? "Stable",
);

export default defineConfig({
  plugins: [react()],
  worker: {
    format: "es",
  },
  clearScreen: false,
  define: {
    "process.env.IMIFY_PUBLIC_VERSION": JSON.stringify(appVersion),
    "process.env.IMIFY_PUBLIC_VERSION_TYPE": JSON.stringify(appVersionType),
    "process.env.PLASMO_PUBLIC_VERSION": JSON.stringify(appVersion),
    "process.env.PLASMO_PUBLIC_VERSION_TYPE": JSON.stringify(appVersionType),
    "process.env.NEXT_PUBLIC_VERSION": JSON.stringify(appVersion),
    "process.env.NEXT_PUBLIC_VERSION_TYPE": JSON.stringify(appVersionType),
    "process.env.NODE_ENV": JSON.stringify(
      process.env.NODE_ENV ?? "development",
    ),
  },
  server: {
    host: "127.0.0.1",
    port: Number(process.env.WAILS_VITE_PORT) || 9245,
    strictPort: true,
    fs: {
      allow: [path.resolve(__dirname, "../..")],
    },
  },
  resolve: {
    alias: [
      { find: "@", replacement: path.resolve(__dirname, "./src") },
      {
        find: /^@imify\/([a-z0-9-]+)\/(.*)$/,
        replacement: path.resolve(__dirname, "../../packages/$1/src/$2"),
      },
      {
        find: /^@imify\/([a-z0-9-]+)$/,
        replacement: path.resolve(__dirname, "../../packages/$1/src/index.ts"),
      },
    ],
  },
});
