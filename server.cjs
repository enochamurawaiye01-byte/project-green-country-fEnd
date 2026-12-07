const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const root = __dirname;
const sourceRoot = path.join(root, "src");
const publicRoot = path.join(root, "public");
const port = Number(process.env.PORT || process.env.FRONTEND_PORT || 5173);
const host = process.env.HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};

function resolveFile(pathname) {
  const isPublicAsset = pathname === "/public" || pathname.startsWith("/public/");
  const base = isPublicAsset ? publicRoot : sourceRoot;
  const relativePath = isPublicAsset ? pathname.slice("/public".length) : pathname;
  const resolved = path.resolve(base, `.${relativePath || "/"}`);
  if (resolved !== base && !resolved.startsWith(`${base}${path.sep}`)) return null;
  return resolved === base ? path.join(base, "index.html") : resolved;
}

const server = http.createServer((request, response) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  } catch {
    response.writeHead(400).end("Invalid request path");
    return;
  }
  if (pathname === "/admin" || pathname === "/admin/") {
    pathname = "/admin/index.html";
  }
  const filename = resolveFile(pathname);
  if (!filename) {
    response.writeHead(403).end("Forbidden");
    return;
  }
  fs.readFile(filename, (error, content) => {
    if (error) {
      response.writeHead(error.code === "ENOENT" ? 404 : 500, {
        "Content-Type": "text/plain; charset=utf-8",
      }).end(error.code === "ENOENT" ? "Not found" : "Unable to read file");
      return;
    }
    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filename).toLowerCase()] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(content);
  });
});

server.listen(port, host, () => {
  console.log(`Frontend preview available at http://127.0.0.1:${port}`);
});
