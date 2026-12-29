// Avvio in locale, senza installare niente: node strumenti/server.mjs
// Serve public/ con le stesse intestazioni di netlify.toml e la stessa funzione per /mcp e /api.
// In più, solo qui, c'è la chat con l'agente: usa il Claude Code di questo computer. CHAT=no la spegne.
// DA_ZERO=si apre l'app vuota ogni volta, per una dimostrazione. Vale anche con un file .da-zero in questa cartella.

import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const { default: funzione } = await import('../netlify/functions/server.mjs');
const { agente } = process.env.CHAT === 'no' ? {} : await import('./agente/rotte.mjs');
const csp = (await readFile('netlify.toml', 'utf8')).match(/Content-Security-Policy = "(.+)"/)[1];
const tipi = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.wasm': 'application/wasm',
  '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
const porta = Number(process.env.PORT) || 8787;
const daZero = process.env.DA_ZERO ? process.env.DA_ZERO === 'si' : existsSync('.da-zero');

createServer(async (req, res) => {
  if (/^\/api\/agente(\/|$)/.test(req.url)) {
    if (agente) return agente(req, res, porta);
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end('{"spenta":true}');
  }
  const url = new URL(req.url, `http://localhost:${porta}`);
  if (url.pathname === '/mcp' || url.pathname.startsWith('/api/')) {
    const pezzi = [];
    for await (const p of req) pezzi.push(p);
    const corpo = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(pezzi);
    const r = await funzione(new Request(url, { method: req.method, headers: req.headers, body: corpo }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(Buffer.from(await r.arrayBuffer()));
  }
  const pagina = ['/', '/calcolatore', '/calcolatore/'].includes(url.pathname);
  const file = join('public', pagina ? 'index.html' : normalize(decodeURIComponent(url.pathname)));
  try {
    let corpo = await readFile(file);
    if (pagina && daZero) corpo = corpo.toString('utf8').replace('<body>', '<body data-da-zero>');
    res.writeHead(200, { 'content-type': tipi[extname(file)] ?? 'application/octet-stream', 'content-security-policy': csp });
    res.end(corpo);
  } catch {
    res.writeHead(404).end('Non trovato');
  }
}).listen(porta, '127.0.0.1', () => console.log(`http://localhost:${porta}${daZero ? ' (da zero: niente dati caricati, niente salvato)' : ''}`));
