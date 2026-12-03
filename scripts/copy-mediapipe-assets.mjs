// Copies the pinned MediaPipe packages from node_modules into public/mediapipe/<package>-<version>/,
// so games and TV screens load hand tracking from our own origin instead of a CDN.
// The files are fully determined by the pinned versions, so they are generated on every dev/build run, never committed.
// Versioned folders can be cached as immutable: an upgrade lands at a new URL instead of a stale cache on a TV.
// Older versions some games still use are installed under npm aliases (mediapipe-<package>-<version>).
// Models (public/mediapipe/models/*.task) are not in the npm packages and are committed instead.

import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = join(root, "public", "mediapipe");
const { dependencies } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const installs = Object.keys(dependencies).filter((d) => d.startsWith("@mediapipe/") || d.startsWith("mediapipe-"));

for (const install of installs) {
  const pkgDir = join(root, "node_modules", install);
  if (!existsSync(pkgDir)) {
    console.error(`[mediapipe] ${install} is not installed; run npm install.`);
    process.exit(1);
  }
  const { name, version } = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
  const short = name.replace("@mediapipe/", "");
  if (short === "tasks-vision") copyTasksVision(pkgDir, version);
  else copyPackage(pkgDir, short, version);
}

// Legacy solution packages fetch their .wasm/.data/.tflite through locateFile, so the whole package is served.
function copyPackage(pkgDir, short, version) {
  const target = join(publicDir, `${short}-${version}`);
  if (existsSync(join(target, "package.json"))) {
    console.log(`[mediapipe] ${short} ${version} already in place.`);
    return;
  }
  rmSync(target, { recursive: true, force: true });
  cpSync(pkgDir, target, { recursive: true });
  console.log(`[mediapipe] Copied ${short} ${version} to public/mediapipe/${short}-${version}.`);
}

function copyTasksVision(pkgDir, version) {
  const target = join(publicDir, `tasks-vision-${version}`, "wasm");
  if (existsSync(join(target, "vision_wasm_internal.wasm"))) {
    console.log(`[mediapipe] WASM ${version} already in place.`);
  } else {
    rmSync(target, { recursive: true, force: true });
    cpSync(join(pkgDir, "wasm"), target, { recursive: true });
    console.log(`[mediapipe] Copied WASM ${version} to public/mediapipe/tasks-vision-${version}/wasm.`);
  }

  // ES bundle for games that import the library at runtime, wrapped like patch-game-builds.js does.
  const TAP_RE = /(\w+)\.prototype\.(detectForVideo|recognizeForVideo)=\1\.prototype\.(\w+)/g;
  const bundle = readFileSync(join(pkgDir, "vision_bundle.mjs"), "utf8").replace(
    TAP_RE,
    (_m, cls, method, impl) =>
      `${cls}.prototype.${method}=function(...a){const r=globalThis.__kfDetect?globalThis.__kfDetect(this,a,()=>${cls}.prototype.${impl}.apply(this,a)):${cls}.prototype.${impl}.apply(this,a);globalThis.__kfTap&&globalThis.__kfTap(r);return r}`,
  );
  writeFileSync(join(publicDir, `tasks-vision-${version}`, "vision_bundle.mjs"), bundle);
  console.log(`[mediapipe] Wrote hand-reporting bundle ${version}.`);
}
