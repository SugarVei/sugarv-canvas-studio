const http = require("node:http");
const { readFile } = require("node:fs/promises");
const { join } = require("node:path");
const { spawn } = require("node:child_process");
const port = 4788;
const url = "http://127.0.0.1:" + port + "/";
const address = "127.0.0.1";
const entry = join(__dirname, "..", "dist", "index.html");
const open = !process.argv.includes("--serve");
function openBrowser() {
  if (!open) return;
  const child = spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url], {
    detached: true,
    windowsHide: true,
    stdio: "ignore",
  });
  child.on("error", () => console.log("Open " + url));
  child.unref();
}
const server = http.createServer(async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405).end();
    return;
  }
  const path = (req.url || "/").split("?")[0];
  if (path === "/_studio") {
    res
      .writeHead(200, { "Content-Type": "text/plain" })
      .end("sugarv-canvas-studio");
    return;
  }
  const isDocument = path === "/" || path === "/index.html";
  const isComponent =
    path === "/component-library.json" ||
    /^\/component-files\/[a-f0-9]{64}\.json$/.test(path) ||
    /^\/widget-sources\/[A-Za-z0-9_-]+\.json$/.test(path);
  const isThumbnail = /^\/component-thumbnails\/[A-Za-z0-9_-]+\.webp$/.test(path);
  if (!isDocument && !isComponent && !isThumbnail) {
    res.writeHead(404).end();
    return;
  }
  try {
    const bytes = await readFile(isDocument ? entry : join(__dirname, "..", "dist", path.slice(1)));
    res.writeHead(200, {
      "Content-Type": isDocument ? "text/html; charset=utf-8" :
        isThumbnail ? "image/webp" : "application/json; charset=utf-8",
      "Cache-Control": "no-cache",
    });
    res.end(req.method === "HEAD" ? undefined : bytes);
  } catch {
    res
      .writeHead(503, { "Content-Type": "text/plain" })
      .end("Build the editor with npm run build first.");
  }
});
server.on("error", async (error) => {
  if (error.code === "EADDRINUSE") {
    try {
      const response = await fetch(url + "_studio", {
        signal: AbortSignal.timeout(2500),
      });
      if ((await response.text()) === "sugarv-canvas-studio") {
        openBrowser();
        return;
      }
    } catch {}
  }
  console.error("Could not start SugarV Canvas: " + error.message);
  process.exitCode = 1;
});
server.listen(port, address, () => {
  console.log("SugarV Canvas: " + url);
  openBrowser();
});
