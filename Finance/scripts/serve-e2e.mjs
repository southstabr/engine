import { createServer } from "node:http";
import { readFile, realpath, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const MIME_TYPES = Object.freeze({
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2"
});

function inside(root, target) {
  return target === root || target.startsWith(root + sep);
}

export function resolveFinanceE2EFile(requestUrl, {
  financeRoot = process.cwd(),
  sharedSiteRoot = process.env.SOUTHSTABR_SHARED_SITE_ROOT || ""
} = {}) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(requestUrl, "http://127.0.0.1").pathname);
  } catch {
    return null;
  }
  if (!pathname.startsWith("/") || pathname.includes("\u0000")) return null;

  const sharedAsset = pathname === "/assets" || pathname.startsWith("/assets/");
  const root = resolve(sharedAsset ? sharedSiteRoot : financeRoot);
  if (sharedAsset && !sharedSiteRoot) return null;

  const relative = pathname.endsWith("/") ? pathname + "index.html" : pathname;
  const file = resolve(root, "." + relative);
  if (!inside(root, file)) return null;
  return file;
}

export function createFinanceE2EServer({
  financeRoot = process.cwd(),
  sharedSiteRoot = process.env.SOUTHSTABR_SHARED_SITE_ROOT || ""
} = {}) {
  const roots = { financeRoot: resolve(financeRoot), sharedSiteRoot: sharedSiteRoot ? resolve(sharedSiteRoot) : "" };

  return createServer(async (request, response) => {
    const method = String(request.method || "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      response.writeHead(405, { "Allow": "GET, HEAD", "Cache-Control": "no-store" });
      response.end();
      return;
    }

    const file = resolveFinanceE2EFile(request.url || "/", roots);
    if (!file) {
      response.writeHead(404, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
      });
      response.end("Not found");
      return;
    }

    try {
      const isSharedAsset = Boolean(roots.sharedSiteRoot) &&
        (file === roots.sharedSiteRoot || file.startsWith(roots.sharedSiteRoot + sep));
      const [realRoot, realFile] = await Promise.all([
        realpath(isSharedAsset ? roots.sharedSiteRoot : roots.financeRoot),
        realpath(file)
      ]);
      if (!inside(realRoot, realFile)) throw Object.assign(new Error("Static path escaped its permitted root."), { code: "EACCES" });
      const info = await stat(realFile);
      if (!info.isFile()) throw new Error("Not a file");
      const body = method === "HEAD" ? null : await readFile(realFile);
      response.writeHead(200, {
        "Content-Type": MIME_TYPES[extname(file).toLowerCase()] || "application/octet-stream",
        "Content-Length": info.size,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer"
      });
      response.end(body || undefined);
    } catch (error) {
      const status = error?.code === "ENOENT" || error?.code === "ENOTDIR" ? 404 : 500;
      response.writeHead(status, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
      });
      response.end(status === 404 ? "Not found" : "Static test server error");
    }
  });
}

async function main() {
  const host = "127.0.0.1";
  const port = Number(process.env.PORT || 4173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new TypeError("PORT must be a valid TCP port.");
  }
  if (!process.env.SOUTHSTABR_SHARED_SITE_ROOT) {
    throw new Error("SOUTHSTABR_SHARED_SITE_ROOT is required; Finance E2E must serve the real shared site assets.");
  }
  const server = createFinanceE2EServer();
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolveListen);
  });
  console.log(`Finance E2E server listening at http://${host}:${port}; shared site assets mounted from ${resolve(process.env.SOUTHSTABR_SHARED_SITE_ROOT)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error("Finance E2E server failed:", error.message);
    process.exitCode = 1;
  });
}
