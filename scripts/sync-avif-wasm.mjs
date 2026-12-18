import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"

const projectRoot = process.cwd()
const sourceDir = resolve(projectRoot, "node_modules/@jsquash/avif/codec/enc")
const targetDir = resolve(projectRoot, "../../assets/wasm")

const AVIF_ASSETS = [
  {
    jsFile: "avif_enc.js",
    wasmFile: "avif_enc.wasm",
    workerFile: null,
    runtimeToken: "__avifRuntimeUrl",
    urlBaseVar: "url"
  },
  {
    jsFile: "avif_enc_mt.js",
    wasmFile: "avif_enc_mt.wasm",
    workerFile: "avif_enc_mt.worker.mjs",
    runtimeToken: "__avifMtRuntimeUrl",
    urlBaseVar: "import.meta.url"
  }
]

mkdirSync(targetDir, { recursive: true })

for (const asset of AVIF_ASSETS) {
  const targetJs = resolve(targetDir, asset.jsFile)
  copyFileSync(resolve(sourceDir, asset.jsFile), targetJs)
  copyFileSync(resolve(sourceDir, asset.wasmFile), resolve(targetDir, asset.wasmFile))
  if (asset.workerFile) {
    copyFileSync(resolve(sourceDir, asset.workerFile), resolve(targetDir, asset.workerFile))
  }

  // Parcel rewrites some `url`/`import.meta.url` assignments into invalid code for this glue file.
  let js = readFileSync(targetJs, "utf8")
  js = js.replace(
    "if(import.meta.url===undefined){import.meta.url=\"https://localhost\"}",
    `if(typeof globalThis.${asset.runtimeToken}==="undefined"){globalThis.${asset.runtimeToken}="https://localhost"}`
  )
  js = js.replace(
    `wasmBinaryFile=new URL("${asset.wasmFile}",${asset.urlBaseVar}).href`,
    `wasmBinaryFile=new URL("${asset.wasmFile}",_scriptDir||globalThis.${asset.runtimeToken}||self.location.href).href`
  )
  writeFileSync(targetJs, js, "utf8")
}

console.log("Synced AVIF WASM + MT assets and applied Parcel compatibility patch.")
