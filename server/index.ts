// Serveur HTTP : API, fichiers statiques de l'interface.
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from './db.ts';
import { routes, readBody, HttpError, notFound } from './http.ts';
import { PORT, HOST, DATA_DIR, DOFUSDB_URL } from './config.ts';
import './routes.ts';

const STATIC = path.resolve(process.env.STATIC_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist'));

const SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'content-security-policy': `default-src 'self'; img-src 'self' data: https: ${new URL(DOFUSDB_URL).origin}; style-src 'self' 'unsafe-inline'; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; script-src 'self'`,
};

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};

/** Une requête qui modifie des données doit venir de l'app elle-même, ou d'un outil sans navigateur (raccourci clavier). */
function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

function sendFile(res: ServerResponse, file: string, cache: string) {
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': cache });
  fs.createReadStream(file).pipe(res);
}

const isFile = (file: string) => file.startsWith(STATIC + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile();

function serveFile(res: ServerResponse, pathname: string) {
  const file = path.join(STATIC, path.normalize(pathname).replace(/^(\.\.[/\\])+/, ''));
  if (pathname !== '/' && isFile(file)) return sendFile(res, file, pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
  if (path.extname(pathname) || pathname.startsWith('/api/')) throw notFound();
  const index = path.join(STATIC, 'index.html');
  if (!fs.existsSync(index)) throw new HttpError(503, 'Interface non compilée : lance « npm run build ».');
  sendFile(res, index, 'no-cache');
}

async function handle(req: IncomingMessage, res: ServerResponse, url: URL, send: (status: number, data: unknown) => void) {
  const method = req.method || 'GET';
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  if (url.pathname === '/healthz') return send(200, 'ok');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && !sameOrigin(req)) throw new HttpError(403, 'Origine refusée');
  if (url.pathname.startsWith('/api/')) {
    for (const r of routes) {
      if (r.method !== method) continue;
      const m = r.re.exec(url.pathname);
      if (!m) continue;
      const body = ['POST', 'PUT', 'PATCH'].includes(method) ? await readBody(req) : {};
      const out = await r.handler({ params: { ...m.groups }, body, query: url.searchParams });
      return send(200, out === undefined ? { ok: true } : out);
    }
    throw notFound();
  }
  serveFile(res, url.pathname);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const send = (status: number, data: unknown) => {
    const isStr = typeof data === 'string';
    res.writeHead(status, { 'content-type': isStr ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(isStr ? data : JSON.stringify(data));
  };
  try {
    await handle(req, res, url, send);
  } catch (e) {
    const known = e instanceof HttpError;
    if (!known) console.error(e);
    if (!res.headersSent) send(known ? e.status : 500, { error: known ? e.message : (e as Error).message || 'Erreur serveur' });
    else res.destroy();
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\n  Dofus Kamas → http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}\n  Données : ${DATA_DIR}\n`);
});

function shutdown() {
  server.close();
  server.closeAllConnections?.();
  try { db.close(); } catch { /* déjà fermée */ }
  process.exit(0);
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
