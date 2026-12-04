import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { build } from "vite";

const root = fileURLToPath(new URL("../", import.meta.url));
const result = await build({
  root,
  configFile: false,
  publicDir: false,
  base: "./",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    write: false,
    modulePreload: false,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    cssCodeSplit: false,
    reportCompressedSize: false,
    lib: { entry: resolve(root, "src/player.tsx"), name: "SugarVPage", formats: ["iife"], fileName: "player" },
    rolldownOptions: {
      output: { codeSplitting: false },
      onwarn(warning, report) {
        if (warning.code === "MODULE_LEVEL_DIRECTIVE" && warning.message.includes("use client")) return;
        report(warning);
      },
    },
  },
});
const assets = (Array.isArray(result) ? result : [result]).flatMap(bundle => bundle.output);
const script = assets.find(output => output.type === "chunk")?.code;
const cssAsset = assets.find(output => output.type === "asset" && output.fileName.endsWith(".css"));
if (!script || !cssAsset || assets.length !== 2) {
  throw new Error("Expected one embedded player script and one CSS asset: " + assets.map(a => a.fileName).join(", "));
}
const css = typeof cssAsset.source === "string" ? cssAsset.source : new TextDecoder().decode(cssAsset.source);
const target = resolve(root, "src/generated/player.ts");
await mkdir(dirname(target), { recursive: true });
await writeFile(target, "export const playerScript = " + JSON.stringify(script) + ";\nexport const playerStyle = " + JSON.stringify(css) + ";\n");
