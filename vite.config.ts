import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { componentCatalog } from "./scripts/component-catalog.ts";

function portableEditor(): Plugin {
  return {
    name: "sugarv-offline-editor",
    enforce: "post",
    generateBundle(_, bundle) {
      const document = bundle["index.html"];
      if (!document || document.type !== "asset") throw new Error("Missing index.html");
      let html = String(document.source);
      for (const [file, asset] of Object.entries(bundle)) {
        if (asset.type === "chunk") {
          const tag = /<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/g;
          html = html.replace(tag, (match, src) => src.replace(/^\.\//, "") === file
            ? "<script type=\"module\">" + asset.code.replace(/<\/script/gi, "<\\/script") + "</script>"
            : match);
          delete bundle[file];
        } else if (file.endsWith(".css")) {
          const tag = /<link\b[^>]*\bhref="([^"]+)"[^>]*>/g;
          html = html.replace(tag, (match, href) => href.replace(/^\.\//, "") === file
            ? "<style>" + String(asset.source).replace(/<\/style/gi, "<\\/style") + "</style>"
            : match);
          delete bundle[file];
        }
      }
      const notices = ["LICENSE","THIRD_PARTY.md","Inter-OFL.txt","PACKAGE_LICENSES.txt"]
        .map(file => readFileSync(new URL("./library/" + file, import.meta.url), "utf8"));
      const authPackages = ["@supabase/supabase-js", "@supabase/auth-js", "@supabase/functions-js",
        "@supabase/postgrest-js", "@supabase/realtime-js", "@supabase/storage-js", "@supabase/phoenix", "iceberg-js"];
      for (const name of authPackages) {
        const file = name === "@supabase/phoenix" ? "LICENSE.md" : "LICENSE";
        notices.push(name + "\n\n" + readFileSync(new URL(`./node_modules/${name}/${file}`, import.meta.url), "utf8"));
      }
      const charset = '<meta charset="utf-8">';
      if (!html.includes(charset)) throw new Error("Missing UTF-8 charset declaration");
      const licenseTag = '<script type="text/plain" id="licenses">' + notices.join("\n\n").replace(/<\/script/gi, "<\\/script") + "</script>";
      document.source = html.replace(charset, () => charset + licenseTag);
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), componentCatalog(), portableEditor()],
  build: {
    assetsInlineLimit: Infinity,
    modulePreload: false,
    cssCodeSplit: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
