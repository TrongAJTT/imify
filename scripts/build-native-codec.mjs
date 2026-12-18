import { spawnSync } from "node:child_process"
import { copyFileSync, existsSync, mkdirSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, "..")
const manifestPath = path.join(repoRoot, "native", "imify-codec-native", "Cargo.toml")

const cargo = spawnSync("cargo", ["build", "--release", "--manifest-path", manifestPath], {
  stdio: "inherit",
  cwd: repoRoot
})

if (cargo.status !== 0) {
  process.exit(cargo.status ?? 1)
}

const libName =
  process.platform === "win32"
    ? "imify_codec.dll"
    : process.platform === "darwin"
      ? "libimify_codec.dylib"
      : "libimify_codec.so"

const compiledPath = path.join(repoRoot, "native", "imify-codec-native", "target", "release", libName)
const runtimeDir = path.join(repoRoot, "apps", "desktop", "bin", "runtime")

if (existsSync(compiledPath)) {
  mkdirSync(runtimeDir, { recursive: true })
  const dest = path.join(runtimeDir, libName)
  copyFileSync(compiledPath, dest)
  console.log(`[build-native-codec] Copied ${libName} -> ${dest}`)
}
