// Tumbleworks — a tiny static server for game/ (Node 22, standard library
// only): `node serve.ts` serves game/ on http://localhost:8080 for local
// play. It answers only files under game/, so a crafted path can never
// walk out of the folder.
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('./game', import.meta.url)));
const portFlag = process.argv.indexOf('--port');
const port = portFlag === -1 ? 8080 : Number(process.argv[portFlag + 1]) || 8080;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

// Turn a request URL into the file it asks for. The result carries the
// file, or the status to answer with when the request is no good: 400 for
// a URL that will not decode, 403 for a path that escapes the game folder.
function resolveRequest(url: string | undefined): { file: string | null; status: number } {
  let path = '/';
  try {
    path = decodeURIComponent(new URL(url ?? '/', 'http://localhost').pathname);
  } catch {
    return { file: null, status: 400 };
  }
  if (path.endsWith('/')) path += 'index.html';
  const file = resolve(join(root, normalize(path)));
  if (file !== root && !file.startsWith(root + sep)) return { file: null, status: 403 };
  return { file, status: 200 };
}

createServer((req, res) => {
  const { file, status } = resolveRequest(req.url);
  if (file === null) {
    res.writeHead(status).end(status === 403 ? 'forbidden' : undefined);
    return;
  }
  let size: number;
  try {
    const st = statSync(file);
    if (!st.isFile()) throw new Error('not a file');
    size = st.size;
  } catch {
    res.writeHead(404).end('not found');
    return;
  }
  res.writeHead(200, {
    'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': size,
    'cache-control': 'no-store',
  });
  createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`game/ is on http://localhost:${port}`));
