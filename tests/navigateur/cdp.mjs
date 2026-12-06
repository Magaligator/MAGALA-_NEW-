// Mini-pilote Chrome (protocole DevTools) sans dépendance : Chrome installé sur le poste, lancé sans fenêtre, piloté par
// le WebSocket natif de Node (≥ 22). Rien n'est installé ni téléchargé. Autre emplacement de Chrome : CHROME_PATH=…
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';

const EXE = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch(scratch) {
  const dir = mkdtempSync(path.join(scratch, 'chrome-'));
  const proc = spawn(EXE, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--disable-extensions', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((res, rej) => { let buf = ''; proc.stderr.on('data', (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) res(m[1]); }); setTimeout(() => rej(new Error('Chrome ne répond pas')), 20000); });
  const ws = new WebSocket(wsUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let n = 0; const pending = new Map(); const listeners = new Set();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(`${p.method}: ${m.error.message}`)) : p.res(m.result); } else for (const f of listeners) f(m); };
  const send = (method, params = {}, sessionId) => { const id = ++n; ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); return new Promise((res, rej) => pending.set(id, { res, rej, method })); };
  const browser = {
    async newPage({ width = 390, height = 844, label = 'page' } = {}) {
      const { browserContextId } = await send('Target.createBrowserContext', { disposeOnDetach: true });
      const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId: s } = await send('Target.attachToTarget', { targetId, flatten: true });
      const logs = []; let loaded = 0;
      listeners.add((m) => {
        if (m.sessionId !== s) return;
        if (m.method === 'Page.loadEventFired') loaded++;
        if (m.method === 'Runtime.exceptionThrown') logs.push(`[${label}] exception: ${m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text}`);
        if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) logs.push(`[${label}] ${m.params.type}: ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
        if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') logs.push(`[${label}] log: ${m.params.entry.text} ${m.params.entry.url || ''}`);
      });
      await send('Page.enable', {}, s); await send('Runtime.enable', {}, s); await send('Log.enable', {}, s);
      const metrics = { width, height, deviceScaleFactor: 2, mobile: true };
      await send('Emulation.setDeviceMetricsOverride', metrics, s); await send('Emulation.setTouchEmulationEnabled', { enabled: true }, s);
      const page = {
        logs, s,
        async goto(url) { const before = loaded; await send('Page.navigate', { url }, s); for (let i = 0; i < 100 && loaded === before; i++) await sleep(50); await sleep(400); },
        async eval(expression) { const r = await send('Runtime.evaluate', { expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true }, s); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; },
        async waitFor(sel, ms = 8000) { for (let t = 0; t < ms; t += 100) { if (await page.eval(`return !!document.querySelector(${JSON.stringify(sel)})`)) return true; await sleep(100); } throw new Error(`introuvable : ${sel}`); },
        async waitUrl(re, ms = 8000) { for (let t = 0; t < ms; t += 100) { const u = await page.eval('return location.pathname'); if (re.test(u)) { await sleep(500); return u; } await sleep(100); } throw new Error(`URL attendue ${re}`); },
        async click(sel) { await page.eval(`const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('absent : ${sel.replace(/'/g, '')}'); e.scrollIntoView({ block: 'center' }); e.click();`); await sleep(250); },
        async type(sel, text) { await page.eval(`const e = document.querySelector(${JSON.stringify(sel)}); e.focus(); e.select?.();`); await send('Input.insertText', { text }, s); await sleep(80); },
        url: () => page.eval('return location.pathname + location.search'),
        overflow: () => page.eval('return document.documentElement.scrollWidth - innerWidth'),
        async shot(file, full = false) {
          if (full) { const h = await page.eval('return Math.ceil(document.documentElement.scrollHeight)'); await send('Emulation.setDeviceMetricsOverride', { ...metrics, height: Math.min(h, 6000) }, s); await sleep(250); }
          else await page.eval('scrollTo(0, 0)');
          const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 72 }, s); writeFileSync(file, Buffer.from(data, 'base64'));
          if (full) { await send('Emulation.setDeviceMetricsOverride', metrics, s); await sleep(150); }
        },
      };
      return page;
    },
    async close() { try { await send('Browser.close'); } catch { /* */ } proc.kill(); await sleep(300); try { rmSync(dir, { recursive: true, force: true }); } catch { /* */ } },
  };
  return browser;
}
