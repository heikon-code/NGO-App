// Liefert die App für die Tests aus. Die Schutzregeln in index.html bleiben aktiv,
// nur die Adresse der Datenbank zeigt auf den eigenen Rechner.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const TYP = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

createServer(async (req, res) => {
  let pfad = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (pfad.endsWith('/')) pfad += 'index.html';
  try {
    let inhalt = await readFile(join(REPO, pfad));
    if (pfad === '/index.html') inhalt = inhalt.toString().replace(/https:\/\/[a-z]+\.supabase\.co/, 'http://127.0.0.1:54321');
    res.writeHead(200, { 'content-type': TYP[extname(pfad)] || 'application/octet-stream' }).end(inhalt);
  } catch { res.writeHead(404).end(); }
}).listen(4173, '127.0.0.1');
