// L'unica funzione sul server: passa le richieste MCP allo stesso programma Rust che gira nel browser.
// Non salva niente e non riceve mai i preventivi caricati nella pagina.

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { creaMotore } from '../../public/js/motore.js';

const MASSIMO_BYTE = 64 * 1024;
const motore = readFile(resolve('public/motore.wasm')).then((b) => WebAssembly.compile(b)).then(creaMotore);

const json = (corpo, status = 200, altre = {}) =>
  Response.json(corpo, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...altre } });

async function mcp(richiesta) {
  if (richiesta.method !== 'POST') return json({ errore: 'Usa POST.' }, 405, { allow: 'POST' });
  if (Number(richiesta.headers.get('content-length')) > MASSIMO_BYTE) return json({ errore: 'Richiesta troppo grande.' }, 413);
  const { stato, corpo } = (await motore)({ op: 'mcp', corpo: await richiesta.text() });
  return corpo === null ? new Response(null, { status: stato }) : json(corpo, stato);
}

export default async function server(richiesta) {
  const { pathname } = new URL(richiesta.url);
  try {
    if (pathname === '/mcp') return await mcp(richiesta);
    if (richiesta.method !== 'GET') return json({ errore: 'Usa GET.' }, 405, { allow: 'GET' });
    const demo = (await motore)({ op: 'demo' });
    if (pathname === '/api/salute') return json({ stato: 'ok', versione: demo.versione });
    if (pathname === '/api/demo') return json(demo);
    return json({ errore: 'Non trovato.' }, 404);
  } catch (errore) {
    console.error(errore);
    return json({ errore: 'Qualcosa non ha funzionato.' }, 500);
  }
}

export const config = { path: ['/mcp', '/api/*'] };
