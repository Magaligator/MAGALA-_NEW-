// Service de fichiers statiques (sans dépendance) : types MIME, compression, cache, ETag
import { createReadStream, statSync, readFileSync } from 'node:fs';
import { gzipSync, brotliCompressSync, constants as zc } from 'node:zlib';
import path from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.webmanifest': 'application/manifest+json', '.mp4': 'video/mp4', '.pdf': 'application/pdf',
};
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt', '.xml', '.webmanifest']);
const cache = new Map(); // fichier -> { mtimeMs, size, etag, raw, br, gz }

const REVALIDER = new Set(['.html', '.css', '.js', '.mjs', '.json', '.webmanifest']);
export const mimeOf = (f) => MIME[path.extname(f).toLowerCase()] || 'application/octet-stream';

/**
 * Envoie un fichier. `dev` = true : pas de cache navigateur (on voit tout de suite les modifications).
 * Retourne true si la réponse a été envoyée.
 */
export function sendFile(req, res, file, { dev = false, status = 200, headers = {} } = {}) {
  let st;
  try { st = statSync(file); } catch { return false; }
  if (!st.isFile()) return false;
  const ext = path.extname(file).toLowerCase();
  const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  const base = {
    'Content-Type': mimeOf(file),
    ETag: etag,
    'Last-Modified': new Date(st.mtimeMs).toUTCString(),
    // 11/12/2026 : CSS et JS revalidés à chaque visite (réponse 304 légère grâce à l'ETag). Avec 24 h de cache, un navigateur gardait
    // l'ancienne feuille de style après un déploiement : écran Préparation sans mise en page, page bloquée (impossible de défiler).
    'Cache-Control': dev || REVALIDER.has(ext) ? 'no-cache' : ext === '.woff2' ? 'public, max-age=31536000, immutable' : 'public, max-age=86400',   // polices : 1 an (fichiers jamais modifiés)
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  };
  if (req.headers['if-none-match'] === etag && status === 200) { res.writeHead(304, base); res.end(); return true; }
  const accept = String(req.headers['accept-encoding'] || '');
  if (COMPRESSIBLE.has(ext) && st.size > 600 && req.method !== 'HEAD') {
    let ent = cache.get(file);
    if (!ent || ent.mtimeMs !== st.mtimeMs) {
      const raw = readFileSync(file);
      ent = { mtimeMs: st.mtimeMs, raw, br: null, gz: null };
      cache.set(file, ent);
    }
    if (/\bbr\b/.test(accept)) {
      ent.br ||= brotliCompressSync(ent.raw, { params: { [zc.BROTLI_PARAM_QUALITY]: 5 } });
      res.writeHead(status, { ...base, 'Content-Encoding': 'br', Vary: 'Accept-Encoding', 'Content-Length': ent.br.length });
      res.end(ent.br); return true;
    }
    if (/\bgzip\b/.test(accept)) {
      ent.gz ||= gzipSync(ent.raw, { level: 6 });
      res.writeHead(status, { ...base, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding', 'Content-Length': ent.gz.length });
      res.end(ent.gz); return true;
    }
  }
  res.writeHead(status, { ...base, 'Content-Length': st.size });
  if (req.method === 'HEAD') { res.end(); return true; }
  createReadStream(file).pipe(res);
  return true;
}

/** Résout une URL vers un fichier du dossier `root` (sans sortir du dossier) */
export function resolveSafe(root, urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath.split('?')[0]); } catch { return null; }
  const full = path.normalize(path.join(root, p));
  if (!full.startsWith(root)) return null;
  return full;
}
