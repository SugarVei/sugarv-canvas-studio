import type { Project } from "./model";
import { widgetNotices } from "./library";
import { playerScript, playerStyle } from "./generated/player";

function embeddedJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function escapeHtml(value: string): string {
  return value.replace(
    /[<>&"']/g,
    (char) =>
      ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[
        char
      ]!,
  );
}

export async function makePageHtml(project: Project): Promise<string> {
  const title = escapeHtml(project.name.trim() || "我的网页");
  const script = playerScript.replace(/<\/script/gi, "<\\/script");
  const css = playerStyle.replace(/<\/style/gi, "<\\/style");
  const documentData = embeddedJson(project);
  const notices = escapeHtml(widgetNotices);
  return [
    '<!doctype html><html lang="zh-CN" data-theme="light"><head>',
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    "<title>" + title + "</title><style>" + css + "</style></head><body>",
    '<div id="sv-page-mount"></div>',
    '<script id="sv-page-data" type="application/json">' +
      documentData +
      "</script>",
    '<template id="third-party-licenses"><pre>' + notices + "</pre></template>",
    "<script>" + script + "</script></body></html>",
  ].join("\n");
}

export async function downloadPage(project: Project): Promise<void> {
  const html = await makePageHtml(project);
  let filename =
    (project.name || "我的网页")
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
      .replace(/[.\s]+$/g, "")
      .trim()
      .slice(0, 120) || "我的网页";
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(filename))
    filename = "_" + filename;
  const url = URL.createObjectURL(
    new Blob([html], { type: "text/html;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename + ".html";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
