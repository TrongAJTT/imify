import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"

const projectRoot = process.cwd()
const sourceDir = resolve(projectRoot, "node_modules/@jsquash/webp/codec/enc")
const targetDir = resolve(projectRoot, "../../assets/wasm")

const WEBP_ASSETS = [
  {
    jsFile: "webp_enc.js",
    wasmFile: "webp_enc.wasm",
    runtimeToken: "__webpRuntimeUrl"
  },
  {
    jsFile: "webp_enc_simd.js",
    wasmFile: "webp_enc_simd.wasm",
    runtimeToken: "__webpSimdRuntimeUrl"
  }
]

mkdirSync(targetDir, { recursive: true })

for (const asset of WEBP_ASSETS) {
  const targetJs = resolve(targetDir, asset.jsFile)
  copyFileSync(resolve(sourceDir, asset.jsFile), targetJs)
  copyFileSync(resolve(sourceDir, asset.wasmFile), resolve(targetDir, asset.wasmFile))

  // Parcel may rewrite import.meta.url in a way that breaks runtime URL resolution.
  let js = readFileSync(targetJs, "utf8")
  js = js.replace(
    "if(import.meta.url===undefined){import.meta.url=\"https://localhost\"}",
    `if(typeof globalThis.${asset.runtimeToken}==="undefined"){globalThis.${asset.runtimeToken}="https://localhost"}`
  )
  js = js.replace(
    `wasmBinaryFile=new URL("${asset.wasmFile}",import.meta.url).href`,
    `wasmBinaryFile=new URL("${asset.wasmFile}",_scriptDir||globalThis.${asset.runtimeToken}||self.location.href).href`
  )
  writeFileSync(targetJs, js, "utf8")
}

console.log("Synced WebP WASM + SIMD assets and applied Parcel compatibility patch.")
