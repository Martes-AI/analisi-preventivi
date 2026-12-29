// Quello che l'agente può fare, e nient'altro: guardare i preventivi caricati, aprire i documenti,
// chiedere un conto al motore e preparare una bozza. Nessuno strumento invia, scrive file o esce in rete.

import { readFile } from 'node:fs/promises';
import { euro } from '../../public/js/dom.js';
import { creaMotore } from '../../public/js/motore.js';

const motore = creaMotore(await WebAssembly.compile(await readFile('public/motore.wasm')));
const demo = motore({ op: 'demo' });
// I tre preventivi di esempio non si offrono: l'agente lavora solo su quelli caricati.
const documentiDemo = demo.documenti.filter((d) => !d.nome.startsWith('preventivo-'));
/** Righe di una tabella che si danno da leggere: di più riempiono la conversazione senza servire. */
const MASSIMO_RIGHE = 150;
const MASSIMO_PASSI = 25;

/** Gli importi in euro scritti in un testo, in centesimi. */
export function importi(testo) {
  const cifre = String.raw`(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?(?![\d.,]*\d)`;
  const trovati = [...testo.matchAll(new RegExp(String.raw`(?<![\d.,])${cifre}\s*(?:€|euro\b)|€\s*${cifre}`, 'gi'))];
  return trovati.map((m) => Number((m[1] ?? m[3]).replaceAll('.', '')) * 100 + Number((m[2] ?? m[4] ?? '0').padEnd(2, '0')));
}

const perche = { type: 'string', maxLength: 140, description: 'Il motivo di questo passaggio, in poche parole. Lo legge la persona.' };
const oggetto = (proprieta, obbligatorie) => ({ type: 'object', additionalProperties: false, required: obbligatorie, properties: proprieta });
const importo = { type: 'number', minimum: 0 };

export const STRUMENTI = [
  {
    name: 'guarda_preventivi',
    description: 'Il testo dei preventivi caricati dalla persona e l’elenco dei documenti che l’azienda ha già.',
    inputSchema: oggetto({ perche }, ['perche']),
  },
  {
    name: 'apri_documento',
    description: 'Il testo di un documento dell’azienda: condizioni generali o fornitori, storico, tariffe, regole.',
    inputSchema: oggetto({ documento: { type: 'string', maxLength: 80, description: 'Il nome breve, preso dall’elenco di guarda_preventivi' }, perche }, ['documento', 'perche']),
  },
  {
    name: 'calcola_costo_vero',
    description: 'Fa calcolare al motore il costo vero dei preventivi caricati, con semaforo, consegna attesa, chi approva e differenze. '
      + 'Con «ipotesi» risponde a un «e se…» cambiando solo le voci indicate. Le schede a schermo si aggiornano da sole.',
    inputSchema: oggetto({
      ipotesi: {
        type: 'array',
        maxItems: 10,
        items: oggetto({
          fornitore: { type: 'string', description: 'Il nome breve, per esempio «Fornitore A»' },
          totale_euro: importo, trasporto_euro: importo, attrezzaggio_euro: importo, consegna_giorni: { type: 'integer', minimum: 0 },
        }, ['fornitore']),
      },
      perche,
    }, ['perche']),
  },
  {
    name: 'prepara_mail',
    description: 'Mette a schermo la bozza di una mail a un fornitore. Non la invia. «ordine» conferma l’acquisto e aspetta '
      + 'l’approvazione di una persona. «richiesta» è per tutto il resto, per esempio chiedere uno sconto.',
    inputSchema: oggetto({
      tipo: { type: 'string', enum: ['ordine', 'richiesta'] },
      fornitore: { type: 'string', description: 'Il nome breve, per esempio «Fornitore B»' },
      oggetto: { type: 'string', maxLength: 150 },
      testo: { type: 'string', maxLength: 3000, description: 'Il testo completo, con saluto e firma dell’ufficio acquisti' },
      perche,
    }, ['tipo', 'fornitore', 'oggetto', 'testo', 'perche']),
  },
];

const VOCI = { totale_euro: 'prezzo', trasporto_euro: 'trasporto', attrezzaggio_euro: 'attrezzaggio', consegna_giorni: 'consegna' };
const raccontaIpotesi = (lista) => lista.map((i) => `${i.fornitore}, ${Object.keys(VOCI).filter((v) => i[v] !== undefined)
  .map((v) => `${VOCI[v]} ${v === 'consegna_giorni' ? `${i[v]} giorni` : euro(Math.round(i[v] * 100))}`).join(' e ')}`).join('; ');

function racconta({ consigliato, fornitori }, titolo) {
  const da = (fonte) => (fonte ? `fonte: ${titolo(fonte.documento)}` : 'scritto a mano o ipotesi');
  const voce = (nome, cent, fonte) => `- ${nome}: ${euro(cent)} (${da(fonte)})`;
  const righe = fornitori.map((f) => [
    `${f.fornitore}: costo vero ${euro(f.costo_vero_cent)}, ${f.semaforo}${f.differenza_cent > 0 ? `, ${euro(f.differenza_cent)} in più del migliore` : ''}`,
    voce('prezzo', f.totale_cent, f.fonti.prezzo),
    voce('trasporto', f.trasporto_cent, f.fonti.trasporto),
    voce('attrezzaggio', f.attrezzaggio_cent, f.fonti.attrezzaggio),
    voce('urgenze medie per ordine', f.urgenze_cent, f.fonti.storico),
    f.ordini ? `- ordini in ritardo: ${f.in_ritardo} su ${f.ordini}` : '- nessuno storico: non è una garanzia che sia puntuale',
    `- consegna: promessa in ${f.consegna_promessa} giorni, attesa in ${f.consegna_attesa}`,
    `- approva: ${f.approva}`,
  ].join('\n'));
  return [consigliato ? `Consigliato: ${consigliato}.` : 'Nessun consigliato: sono tutti rossi.', ...righe].join('\n\n');
}

/** Il banco di lavoro di una chat: i preventivi caricati, i numeri visti finora e gli strumenti. */
export class Banco {
  #carte = { preventivi: [], manuali: [] };
  #regole = demo.regole;
  /** Le tabelle caricate dalla persona. Undefined con i dati di esempio. */
  #dati;
  /** L'app è partita da zero e la persona non ha ancora caricato l'Excel. */
  #senzaDati = false;
  #file = '';
  #documenti = documentiDemo;
  #impronta = '';
  #conto = null;
  #visti = new Set();
  #passi = 0;
  /** Riceve ogni passaggio, da mostrare nella pagina. */
  emetti = () => {};

  /** Prende i preventivi e le regole che la persona ha in pagina. Lancia un Error se i dati non tornano. */
  aggiorna({ preventivi = [], manuali = [], regole = demo.regole, dati, file_dati: file = '', senza_dati: senzaDati = false }, messaggio) {
    motore({ op: 'regole', regole });
    const documentoRegole = demo.documenti.find((d) => d.nome === 'regole-acquisti');
    const diEsempio = senzaDati ? [documentoRegole] : documentiDemo;
    const documenti = dati ? [...motore({ op: 'dati', dati }), documentoRegole] : diEsempio;
    if (preventivi.length || manuali.length) motore({ op: 'confronta', preventivi: preventivi.map((p) => p.preventivo), manuali, regole, dati });
    const impronta = JSON.stringify([preventivi, manuali, regole, dati, senzaDati]);
    if (impronta !== this.#impronta) this.#conto = null;
    this.#impronta = impronta;
    this.#carte = { preventivi, manuali };
    this.#regole = regole;
    this.#dati = dati;
    this.#senzaDati = !dati && senzaDati;
    this.#file = String(file).slice(0, 120);
    this.#documenti = documenti;
    this.#passi = 0;
    this.#ricorda(messaggio);
  }

  /** Gli importi di un testo che non arrivano da nessun documento, conto o messaggio. */
  sconosciuti(testo) {
    return [...new Set(importi(testo))].filter((c) => !this.#visti.has(c)).map(euro);
  }

  #ricorda(testo) {
    for (const c of importi(testo)) this.#visti.add(c);
    return testo;
  }

  #calcola(ipotesi = []) {
    const { preventivi, manuali } = this.#carte;
    if (this.#senzaDati && !manuali.length) throw new Error('Mancano i dati dell’azienda, quindi nessun preventivo si può ancora confrontare. Chiedi alla persona di premere «Carica i tuoi dati» e scegliere il suo Excel.');
    if (!preventivi.length && !manuali.length) throw new Error('Non c’è nessun preventivo caricato. Chiedi alla persona di trascinare i PDF nella pagina.');
    return motore({ op: 'confronta', preventivi: preventivi.map((p) => p.preventivo), manuali, ipotesi, regole: this.#regole, dati: this.#dati });
  }

  #provenienza() {
    if (this.#dati) return `dati della persona, dal file ${this.#file}`;
    return this.#senzaDati ? 'solo le regole: la persona non ha ancora caricato i suoi dati' : `esempio, ${demo.azienda}`;
  }

  #titolo = (nome) => this.#documenti.find((d) => d.nome === nome)?.titolo ?? nome;

  /** Il testo di una tabella. Se è lunga, prima le righe dei fornitori nel confronto. */
  #testoDi({ titolo, colonne, righe }) {
    let scelte = righe;
    let nota = [];
    if (righe.length > MASSIMO_RIGHE) {
      const nomi = new Set(this.#calcola().fornitori.map((f) => f.fornitore));
      scelte = righe.filter((r) => nomi.has(r[0])).slice(0, MASSIMO_RIGHE);
      if (!scelte.length) scelte = righe.slice(0, MASSIMO_RIGHE);
      nota = [`Vedi ${scelte.length} righe su ${righe.length}. I conti del motore usano tutte le righe.`];
    }
    return [titolo, ...[colonne, ...scelte].filter((r) => r.length).map((r) => r.join(' | ')), ...nota].join('\n');
  }

  /** Le regole in uso adesso, anche se la persona le ha cambiate a metà conversazione. */
  #documentoRegole = () => motore({ op: 'regole', regole: this.#regole });

  usa(nome, ingresso = {}) {
    const attrezzo = this.#attrezzi[nome];
    if (!attrezzo) throw new Error('Strumento sconosciuto.');
    this.#passi += 1;
    if (this.#passi > MASSIMO_PASSI) throw new Error('Troppi passaggi per una sola richiesta: fermati e spiega dove sei arrivato.');
    const testo = attrezzo(ingresso, (cosa, altro) => this.emetti({ tipo: 'passo', cosa, perche: String(ingresso.perche ?? ''), ...altro }));
    return this.#ricorda(testo);
  }

  #attrezzi = {
    guarda_preventivi: (_, passo) => {
      const { preventivi, manuali } = this.#carte;
      this.#calcola();
      const quanti = preventivi.length + manuali.length;
      passo(quanti === 1 ? 'Legge il preventivo caricato' : `Legge i ${quanti} preventivi caricati`);
      return [
        ...preventivi.map((p) => `PREVENTIVO ${p.preventivo.fornitore}, file ${p.preventivo.documento}\n${p.righe.map((r) => r.join(' | ')).join('\n')}`),
        ...manuali.map((m) => `SCRITTO A MANO ${m.fornitore}\n${JSON.stringify(m)}`),
        `DOCUMENTI DELL'AZIENDA (${this.#provenienza()})\n${this.#documenti.map((d) => `${d.nome}: ${d.titolo}`).join('\n')}`,
      ].join('\n\n');
    },

    apri_documento: ({ documento }, passo) => {
      const d = documento === 'regole-acquisti' ? this.#documentoRegole() : this.#documenti.find((x) => x.nome === documento);
      if (!d) throw new Error('Documento sconosciuto.');
      passo(`Apre «${d.titolo}»`, { documento: d.nome });
      return this.#testoDi(d);
    },

    calcola_costo_vero: ({ ipotesi = [] }, passo) => {
      const esito = this.#calcola(ipotesi);
      if (!ipotesi.length) this.#conto = esito;
      passo(ipotesi.length ? `Rifà i conti: ${raccontaIpotesi(ipotesi)}` : 'Calcola il costo vero');
      this.emetti({ tipo: 'schede', esito, ipotesi });
      return `${racconta(esito, this.#titolo)}\n\nRegole usate adesso: ${this.#documentoRegole().righe.map(([nome, valore]) => `${nome} ${valore}`).join('; ')}.`;
    },

    prepara_mail: ({ tipo, fornitore, oggetto: titoloMail, testo }, passo) => {
      if (!this.#conto) throw new Error('Prima calcola il costo vero dei preventivi caricati, senza ipotesi.');
      const f = this.#conto.fornitori.find((x) => x.fornitore === fornitore);
      if (!f) throw new Error(`Fornitore non trovato. Ci sono: ${this.#conto.fornitori.map((x) => x.fornitore).join(', ')}.`);
      if (tipo === 'ordine' && f.semaforo === 'rosso') throw new Error(`${fornitore} è rosso: le regole non permettono di preparargli un ordine.`);
      const tutto = `${titoloMail}\n${testo}`;
      const altri = this.#conto.fornitori.filter((x) => x !== f && tutto.includes(x.fornitore)).map((x) => x.fornitore);
      if (altri.length) throw new Error(`La mail nomina ${altri.join(' e ')}: a un fornitore non si raccontano gli altri preventivi.`);
      const strani = this.sconosciuti(tutto);
      if (strani.length) throw new Error(`Questi importi non arrivano dai conti o dai documenti: ${strani.join(', ')}. Correggi la mail.`);
      passo(tipo === 'ordine' ? `Prepara la mail d’ordine per ${fornitore}` : `Prepara una mail per ${fornitore}`);
      this.emetti({ tipo: 'bozza', ordine: tipo === 'ordine', fornitore, oggetto: titoloMail, testo, approva: f.approva });
      return tipo === 'ordine'
        ? `Bozza a schermo, non inviata. Aspetta l'approvazione: ${f.approva}.`
        : 'Bozza a schermo, non inviata.';
    },
  };
}

/** Risponde a un messaggio MCP. Restituisce null se non serve una risposta. */
export function rispondiMcp(banco, { id, method, params = {} }) {
  if (id === undefined) return null;
  const bene = (result) => ({ jsonrpc: '2.0', id, result });
  switch (method) {
    case 'initialize':
      return bene({ protocolVersion: params.protocolVersion ?? '2025-11-25', capabilities: { tools: {} }, serverInfo: { name: 'ufficio-acquisti', version: demo.versione } });
    case 'ping': return bene({});
    case 'tools/list': return bene({ tools: STRUMENTI });
    case 'tools/call':
      try {
        return bene({ content: [{ type: 'text', text: banco.usa(params.name, params.arguments) }] });
      } catch (e) {
        return bene({ content: [{ type: 'text', text: e.message }], isError: true });
      }
    default: return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Metodo non supportato.' } };
  }
}
