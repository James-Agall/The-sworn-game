// Static file server for the built client.  usage: node scripts/serve-dist.mjs <dir> [port]
// This computer only, unless COLONY_HOST says otherwise (the game server reads the same setting).
// Browsers keep what they have: /assets/ names carry a hash, so those never change; everything else is asked about and
// answered "unchanged" (304) without sending it again. Text is sent compressed.
import http from "node:http";
import { createReadStream, statSync } from "node:fs";
import { pipeline } from "node:stream";
import path from "node:path";
import { createGzip } from "node:zlib";

const root = path.resolve(process.argv[2] ?? ".");
const port = Number(process.argv[3] || 5173);
const host = process.env.COLONY_HOST || "127.0.0.1";
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".ico": "image/x-icon", ".wasm": "application/wasm",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".mp3": "audio/mpeg", ".ogg": "audio/ogg",
  ".wav": "audio/wav", ".txt": "text/plain; charset=utf-8", ".map": "application/json",
};
const packed = new Set([".html", ".js", ".mjs", ".css", ".json", ".svg", ".txt", ".map"]);

http.createServer((req, res) => {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { res.writeHead(400).end(); return; }
  let file = path.join(root, rel), stat;
  if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  try { stat = statSync(file); if (stat.isDirectory()) { file = path.join(file, "index.html"); stat = statSync(file); } }
  catch { res.writeHead(404).end("Not found"); return; }
  const ext = path.extname(file).toLowerCase();
  const zip = packed.has(ext) && /\bgzip\b/.test(req.headers["accept-encoding"] ?? "");
  const etag = `"${stat.size.toString(36)}-${Math.round(stat.mtimeMs).toString(36)}${zip ? "-z" : ""}"`;
  const hashed = path.relative(root, file).split(path.sep)[0] === "assets";
  const headers = { ETag: etag, "Cache-Control": hashed ? "public, max-age=31536000, immutable" : "no-cache", ...(packed.has(ext) ? { Vary: "Accept-Encoding" } : {}) };
  if (req.headers["if-none-match"] === etag) { res.writeHead(304, headers).end(); return; }
  res.writeHead(200, { ...headers, "Content-Type": types[ext] || "application/octet-stream", ...(zip ? { "Content-Encoding": "gzip" } : { "Content-Length": stat.size }) });
  if (req.method === "HEAD") { res.end(); return; }
  // pipeline: a visitor who leaves halfway closes the file too.
  pipeline(...(zip ? [createReadStream(file), createGzip({ level: 6 }), res] : [createReadStream(file), res]), () => {});
}).listen(port, host, () => console.log(`serving ${root} on ${host}:${port}`));
