#!/usr/bin/env node
// Un Claude finto per le prove: stesso modo di parlare di Claude Code, risposte già decise, nessun account.
// Gli strumenti li chiama davvero, via MCP, come farebbe quello vero.

import { createInterface } from 'node:readline';

const args = process.argv.slice(2);
if (args[0] === 'auth') {
  console.log(JSON.stringify({ loggedIn: process.env.FINTO_LOGIN !== 'no', authMethod: 'claude.ai', subscriptionType: 'max' }));
  process.exit(0);
}
const opzione = (nome) => args[args.indexOf(nome) + 1];
const { url } = JSON.parse(opzione('--mcp-config')).mcpServers.acquisti;
const di = (o) => console.log(JSON.stringify(o));
const evento = (event) => di({ type: 'stream_event', event });

async function usa(name, altro) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.SEGRETO_AGENTE}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { perche: 'Serve per decidere', ...altro } } }),
  });
  const { result } = await r.json();
  return `${result.isError ? 'NO: ' : ''}${result.content[0].text}`;
}

function rispondi(testo) {
  evento({ type: 'content_block_start', content_block: { type: 'text', text: '' } });
  for (const parte of testo.match(/.{1,12}/gs)) evento({ type: 'content_block_delta', delta: { type: 'text_delta', text: parte } });
  evento({ type: 'content_block_stop' });
  di({ type: 'result', is_error: false, result: testo });
}

const ordine = (fornitore, testo) => usa('prepara_mail', { tipo: 'ordine', fornitore, oggetto: 'Ordine', testo });

const COPIONE = {
  async 'Occupatene tu'() {
    await usa('guarda_preventivi');
    await usa('apri_documento', { documento: 'condizioni-fornitore-a' });
    await usa('calcola_costo_vero');
    await ordine('Fornitore B', 'Confermiamo l’ordine per 41.200 €, IVA esclusa.');
    return 'Conviene **Fornitore B**: 41.200 €.';
  },
  async 'E se A ci toglie l’attrezzaggio?'() {
    await usa('calcola_costo_vero', { ipotesi: [{ fornitore: 'Fornitore A', attrezzaggio_euro: 0 }] });
    return 'A scende a 44.400 € e resta rosso. Potresti risparmiare 777 €.';
  },
  async 'Quali regole usi?'() {
    return `${await usa('apri_documento', { documento: 'regole-acquisti' })}\n${await usa('calcola_costo_vero')}\n${await ordine('Fornitore A', 'Ordiniamo.')}`;
  },
  async 'Quali dati usi?'() {
    return `${await usa('guarda_preventivi')}\n${await usa('apri_documento', { documento: 'fornitori' })}\n${await usa('apri_documento', { documento: 'condizioni-fornitore-a' })}\n${await usa('calcola_costo_vero')}`;
  },
  async divieti() {
    return [
      await ordine('Fornitore A', 'Ordiniamo.'),
      await ordine('Fornitore B', 'Totale 12.345 €.'),
      await ordine('Fornitore B', 'Fornitore C chiede di più.'),
      await usa('calcola_costo_vero', { ipotesi: [{ fornitore: 'Fornitore Z', totale_euro: 1 }] }),
      await usa('apri_documento', { documento: '../../.env' }),
      await usa('invia_mail'),
      `Chiavi: ${Object.keys(process.env).filter((k) => k.startsWith('ANTHROPIC')).join() || 'nessuna'}`,
    ].join('\n');
  },
  'resta appeso': () => new Promise(() => {}),
};

createInterface({ input: process.stdin }).on('line', async (riga) => {
  const testo = JSON.parse(riga).message.content[0].text;
  rispondi(await COPIONE[testo]());
}).on('close', () => process.exit(0));
