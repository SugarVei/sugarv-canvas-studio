import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { parseComponentPackage } from "../src/componentFormat.ts";
import { catalog } from "../library/catalog.ts";
import { agentLoadingStates } from "../library/blocks/agent-loading/states.ts";

function buildWidgetSources(): Map<string, string> {
  const sources = new Map<string, string>();
  const readText = (rel: string) => {
    const url = new URL("../" + rel, import.meta.url);
    return existsSync(url) ? readFileSync(url, "utf8") : "";
  };

  for (const block of catalog) {
    const base = `library/blocks/${block.id}/${block.file}`;
    const tsx = readText(base + ".tsx").trimEnd();
    const css = readText(base + ".css").trimEnd();
    const combined = css ? `${tsx}\n\n/* ${block.file}.css */\n${css}\n` : `${tsx}\n`;
    sources.set(`widget-sources/${block.id}.json`, JSON.stringify(combined));
  }

  const agentTsx = readText("library/blocks/agent-loading/AgentLoading.tsx").trimEnd();
  const agentCss = readText("library/blocks/agent-loading/AgentLoading.css").trimEnd();
  const agentCombined = agentCss
    ? `${agentTsx}\n\n/* AgentLoading.css */\n${agentCss}\n`
    : `${agentTsx}\n`;
  const agentPayload = JSON.stringify(agentCombined);
  for (const state of agentLoadingStates) {
    sources.set(`widget-sources/agent-${state.id}.json`, agentPayload);
  }
  return sources;
}

export function componentCatalog(): Plugin {
  const source = new URL("../public/component-library.json", import.meta.url);
  const rows = existsSync(source)
    ? parseComponentPackage(JSON.parse(readFileSync(source, "utf8").replace(/^\uFEFF/, "")))
    : [];
  const files = buildWidgetSources();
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
