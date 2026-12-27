// Le pagine della chat, solo nel server avviato sul proprio computer.
//   GET  /api/agente      c'è Claude, ed è collegato?
//   POST /api/agente      un messaggio della persona; la risposta è una riga JSON per ogni evento
//   POST /api/agente/mcp  gli strumenti, chiamati da Claude con il segreto di quella chat
// Su Netlify questo file non viene pubblicato: là non c'è niente che possa usare un abbonamento.

import { randomUUID, timingSafeEqual } from 'node:crypto';
import { Banco, rispondiMcp } from './attrezzi.mjs';
import { Claude, stato } from './claude.mjs';

const MASSIMO_BYTE = 3 * 1024 * 1024; // un Excel con 5.000 consegne sta in circa 1 MB
const MASSIMO_CHAT = 6;
const RIPOSO = 20 * 60_000;
const chat = new Map();

const json = (res, codice, corpo) => {
  res.writeHead(codice, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(corpo === null ? undefined : JSON.stringify(corpo));
};

async function leggi(req) {
  const pezzi = [];
  let byte = 0;
  for await (const p of req) {
    byte += p.length;
    if (byte > MASSIMO_BYTE) throw new Error('Richiesta troppo grande.');
    pezzi.push(p);
  }
  return JSON.parse(Buffer.concat(pezzi).toString('utf8'));
}

function chiudi(id) {
  const c = chat.get(id);
  if (!c) return;
  clearTimeout(c.sonno);
  c.claude.chiudi();
  chat.delete(id);
}

function nuova(porta) {
  if (chat.size >= MASSIMO_CHAT) {
    const libera = [...chat.values()].find((c) => !c.occupata);
    if (!libera) throw new Error('Ci sono troppe chat aperte. Chiudine una.');
    chiudi(libera.id);
  }
  const id = randomUUID();
  const segreto = randomUUID();
  const c = { id, segreto, banco: new Banco(), occupata: false,
    claude: new Claude({ indirizzoMcp: `http://127.0.0.1:${porta}/api/agente/mcp`, segreto }) };
  chat.set(id, c);
  return c;
}

const uguali = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

async function strumenti(req, res) {
  const segreto = (req.headers.authorization ?? '').replace('Bearer ', '');
  const c = [...chat.values()].find((x) => uguali(x.segreto, segreto));
  if (!c) return json(res, 401, { errore: 'Non autorizzato.' });
  if (req.method !== 'POST') return json(res, 405, { errore: 'Usa POST.' });
  const risposta = rispondiMcp(c.banco, await leggi(req));
  return json(res, risposta ? 200 : 202, risposta);
}

async function messaggio(req, res, porta) {
  const { chat: id, testo, ...carte } = await leggi(req);
  if (typeof testo !== 'string' || !testo.trim() || testo.length > 4000) return json(res, 400, { errore: 'Scrivi un messaggio, al massimo 4.000 caratteri.' });
  const c = chat.get(id)?.claude.acceso ? chat.get(id) : nuova(porta);
  if (c.occupata) return json(res, 409, { errore: 'Sto ancora lavorando alla richiesta di prima.' });
  c.banco.aggiorna(carte, testo);
  c.occupata = true;
  clearTimeout(c.sonno);

  res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  const manda = (evento) => { if (!res.writableEnded) res.write(`${JSON.stringify(evento)}\n`); };
  // Se la persona ferma o chiude la pagina, si ferma anche Claude.
  res.on('close', () => { if (c.occupata) chiudi(c.id); });
  manda({ tipo: 'chat', id: c.id });
  c.banco.emetti = manda;
  try {
    const tutto = await c.claude.chiedi(testo, manda);
    manda({ tipo: 'fine', sconosciuti: c.banco.sconosciuti(tutto) });
  } catch (e) {
    manda({ tipo: 'errore', testo: e.message });
    chiudi(c.id);
  }
  c.occupata = false;
  c.sonno = setTimeout(() => chiudi(c.id), RIPOSO);
  c.sonno.unref();
  return res.end();
}

/** Solo la pagina servita da questo computer può parlare con l'agente: un altro sito aperto nel browser no. */
function daQui(req, porta) {
  const case_ = [`localhost:${porta}`, `127.0.0.1:${porta}`];
  if (!case_.includes(req.headers.host)) return false;
  const { origin } = req.headers;
  return origin === undefined ? req.method === 'GET' || req.url === '/api/agente/mcp' : case_.some((c) => origin === `http://${c}`);
}

export async function agente(req, res, porta) {
  if (!daQui(req, porta)) return json(res, 403, { errore: 'Vietato.' });
  try {
    if (req.url === '/api/agente/mcp') return await strumenti(req, res);
    if (req.url !== '/api/agente') return json(res, 404, { errore: 'Non trovato.' });
    if (req.method === 'GET') return json(res, 200, await stato());
    if (req.method === 'POST') return await messaggio(req, res, porta);
    return json(res, 405, { errore: 'Usa GET o POST.' });
  } catch (e) {
    return res.headersSent ? res.end() : json(res, 400, { errore: e.message });
  }
}

for (const segnale of ['SIGINT', 'SIGTERM']) {
  process.on(segnale, () => { for (const id of chat.keys()) chiudi(id); process.exit(0); });
}
