// Render several still frames from one bundle: node scripts/stills.mjs outDir 20 100 200 ...
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import path from "node:path";
import fs from "node:fs";

const [outDir, ...frames] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
const browserExecutable = fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : null;
const id = process.env.COMP ?? "ChirpLaunch";
const composition = await selectComposition({ serveUrl, id, browserExecutable });
for (const f of frames) {
  await renderStill({
    composition, serveUrl, browserExecutable, frame: Number(f),
    output: path.join(outDir, `f${String(f).padStart(4, "0")}.png`),
    scale: Number(process.env.SCALE ?? 0.5),
  });
  console.log("frame", f);
}
