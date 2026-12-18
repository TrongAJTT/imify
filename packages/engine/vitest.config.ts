import path from "node:path"
import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@imify\/core\/(.*)$/,
        replacement: path.resolve(__dirname, "../core/src/$1")
      },
      {
        find: /^@imify\/core$/,
        replacement: path.resolve(__dirname, "../core/src/index.ts")
      }
    ]
  },
  test: {
    environment: "node",
    include: ["src/__tests__/**/*.test.ts"]
  }
})
