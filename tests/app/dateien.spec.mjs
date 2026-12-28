import { existsSync } from 'node:fs';
import { REPO, expect, lies, test } from '../hilfe/db.mjs';

test('alle Dateien, die die App zum Installieren braucht, sind da', async () => {
  const offline = [...lies('sw.js').match(/const FILES = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  const seite = [...lies('index.html').matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]);
  const symbole = JSON.parse(lies('manifest.webmanifest')).icons.map(i => i.src);
  expect(offline.length).toBeGreaterThan(5);
  for (const d of [...offline, ...seite, ...symbole]) expect(existsSync(REPO + d), d + ' fehlt').toBe(true);
  for (const d of seite.filter(d => /\.(js|css)$/.test(d))) expect(offline, d + ' fehlt in sw.js').toContain(d);
});

test('im Repository steht kein geheimer Schlüssel', async () => {
  expect(lies('js/config.js')).not.toMatch(/sb_secret_|service_role|xkeysib-|xsmtpsib-/);
});
