// Dependency-free static file server for the local fixture.
// Kept intentionally small: the fuzz target is the fixture, not this server.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../fixtures', import.meta.url)));
const port = Number(process.env.PORT ?? 8080);

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
};

// Refuse anything that escapes the fixtures directory.
function safePath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const rel = normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  const full = join(root, rel);
  return full.startsWith(root) ? full : null;
}

createServer(async (req, res) => {
  const requested = req.url === '/' ? '/index.html' : req.url;
  const file = safePath(requested);

  if (!file) {
    res.writeHead(400).end('Bad request');
    return;
  }

  try {
    const body = await readFile(file);
    res.writeHead(200, {
      'content-type': types[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`fixture server listening on http://localhost:${port}`);
});
