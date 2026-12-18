import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"

const projectRoot = process.cwd()
const sourceDir = resolve(projectRoot, "node_modules/@jsquash/jxl/codec/enc")
const targetDir = resolve(projectRoot, "../../assets/wasm")

const JXL_ASSETS = [
  {
    jsFile: "jxl_enc.js",
    wasmFile: "jxl_enc.wasm",
    workerFile: null,
    runtimeToken: "__jxlRuntimeUrl"
  },
  {
    jsFile: "jxl_enc_mt_simd.js",
    wasmFile: "jxl_enc_mt_simd.wasm",
    workerFile: "jxl_enc_mt_simd.worker.js",
    runtimeToken: "__jxlMtSimdRuntimeUrl"
  }
]

mkdirSync(targetDir, { recursive: true })

for (const asset of JXL_ASSETS) {
  const targetJs = resolve(targetDir, asset.jsFile)
  copyFileSync(resolve(sourceDir, asset.jsFile), targetJs)
  copyFileSync(resolve(sourceDir, asset.wasmFile), resolve(targetDir, asset.wasmFile))
  if (asset.workerFile) {
    copyFileSync(resolve(sourceDir, asset.workerFile), resolve(targetDir, asset.workerFile))
  }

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

console.log("Synced JXL WASM + MT SIMD assets and applied Parcel compatibility patch.")
