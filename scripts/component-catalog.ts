import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { parseComponentPackage } from "../src/componentFormat.ts";

export function componentCatalog(): Plugin {
  const source = new URL("../public/component-library.json", import.meta.url);
  const rows = existsSync(source)
    ? parseComponentPackage(JSON.parse(readFileSync(source, "utf8").replace(/^\uFEFF/, "")))
    : [];
  const files = new Map<string, string>();
  const index = rows.map(({ html, ...info }) => {
    const hash = createHash("sha256").update(html).digest("hex");
    const file = `component-files/${hash}.json`;
    files.set(file, JSON.stringify(html));
    return { ...info, file };
  });
  return {
    name: "sugarv-component-catalog",
    config: () => ({ define: { __SUGARV_UI_INDEX__: JSON.stringify(index) } }),
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = (request.url ?? "").split("?")[0].replace(/^\//, "");
        const json = files.get(path);
        if (json === undefined) return next();
        response.setHeader("Content-Type", "application/json; charset=utf-8");
        response.end(json);
      });
    },
    generateBundle() {
      for (const [fileName, source] of files) this.emitFile({ type: "asset", fileName, source });
    },
  };
}
