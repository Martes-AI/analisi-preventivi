// Scheda 1: i preventivi trascinati nella pagina e il loro costo vero.

import { caricaDati, datiUsati, eTabella, fileDati, preparaDati, senzaDati } from './dati.js';
import { $, el, euro, leggiNumero } from './dom.js';
import { aggiungiDocumento, apriFonte, titoloDi, togliDocumento } from './fonti.js';
import { vai } from './pagine.js';
import { preparaRegole, regoleUsate } from './regole.js';

let chiedi;
/**
 * Ogni voce ha `preventivo` con le sue `righe` (letti da un PDF) oppure `manuale` (scritto nel modulo),
 * e `nome`: quello del fornitore nelle schede. Un `manuale` con `quantita` prende il resto dai dati dell'azienda.
 */
let offerte = [];
/** I PDF arrivati prima dei dati dell'azienda: si leggono appena c'è l'Excel. */
let inAttesa = [];

const COLORI = { rosso: 'Rosso', giallo: 'Giallo', verde: 'Verde' };
const plurale = (n, uno, tanti) => `${n} ${n === 1 ? uno : tanti}`;

function avvisa(testi) {
  const lista = [testi].flat().filter(Boolean);
  $('#avvisi').replaceChildren(...lista.map((t) => el('p', {}, t)));
}

function confronta(voci, { regole = regoleUsate(), dati = datiUsati() } = {}) {
  return chiedi({
    op: 'confronta',
    preventivi: voci.filter((o) => o.preventivo).map((o) => o.preventivo),
    manuali: voci.filter((o) => o.manuale).map((o) => o.manuale),
    regole,
    dati,
  });
}

/** Rifà il conto con altre regole e restituisce come mostrarlo. */
function conRegole(regole) {
  const esito = offerte.length ? confronta(offerte, { regole }) : null;
  return (prima, salvate) => {
    mostra(esito);
    // Gli ordini in ritardo scritti a mano sono già contati: con un'altra tolleranza vanno ricontati da chi li sa.
    const daRivedere = prima.giorni_tolleranza === regole.giorni_tolleranza ? [] : offerte.filter((o) => o.manuale?.storico).map((o) => o.nome);
    avvisa([
      daRivedere.length && `Hai cambiato la tolleranza: ricontrolla gli ordini in ritardo di ${daRivedere.join(', ')}, scritti a mano.`,
      !salvate && 'Il browser non salva le regole: valgono finché tieni aperta la pagina.',
    ]);
  };
}

/** Rifà il conto con altri dati. I preventivi di fornitori che non ci sono escono dal confronto. */
function conDati(dati = null) {
  const restano = [];
  const fuori = [];
  for (const o of offerte) {
    try {
      restano.push({ ...o, nome: confronta([o], { dati }).fornitori[0].fornitore });
    } catch (e) {
      fuori.push({ ...o, motivo: e.message });
    }
  }
  const esito = restano.length ? confronta(restano, { dati }) : null;
  return () => {
    for (const o of fuori) if (o.preventivo) togliDocumento(o.preventivo.documento);
    offerte = restano;
    mostra(esito);
    return fuori.map((o) => `Ho tolto ${o.nome} dal confronto. ${o.motivo}`);
  };
}

/** Aggiunge un'offerta, oppure sostituisce quella dello stesso fornitore. Se il conto non si può fare, non cambia niente. */
function aggiungi(offerta) {
  const nome = confronta([offerta]).fornitori[0].fornitore;
  const nuove = [...offerte.filter((o) => o.nome !== nome), { ...offerta, nome }];
  const esito = confronta(nuove);
  offerte = nuove;
  mostra(esito);
}

function togli(fornitore) {
  const via = offerte.find((o) => o.nome === fornitore);
  if (via?.preventivo) togliDocumento(via.preventivo.documento);
  offerte = offerte.filter((o) => o !== via);
  mostra(offerte.length ? confronta(offerte) : null);
}

function voce(etichetta, cent, fonte, seZero, supposta, tipo = 'li') {
  const valore = cent === 0 && seZero ? seZero : euro(cent);
  return el(tipo, tipo === 'li' ? {} : { class: 'prezzo' }, el('span', {}, etichetta), fonte
    ? el('button', { class: 'fonte', type: 'button', title: titoloDi(fonte.documento),
        'aria-label': `${etichetta}, ${valore}. Apri la fonte: ${titoloDi(fonte.documento)}`,
        onclick: () => apriFonte(fonte) }, el('span', {}, valore), freccia())
    : el('span', { class: supposta ? 'senza-fonte supposta' : 'senza-fonte', title: supposta ? 'Ipotesi' : 'Scritto a mano' }, valore));
}

function freccia() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('aria-hidden', 'true');
  const tratto = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  tratto.setAttribute('d', 'M3 9 9 3M4.2 3H9v4.8');
  svg.append(tratto);
  return svg;
}

function scheda(f, massimo, ipotesi) {
  const supposta = (campo) => ipotesi.some((i) => i.fornitore === f.fornitore && i[campo] !== undefined);
  const extra = f.costo_vero_cent - f.totale_cent;
  const barra = el('div', { class: 'barra', 'aria-hidden': 'true' }, el('i', { class: 'carta' }), el('i', { class: 'extra' }));
  barra.children[0].style.width = `${(f.totale_cent / massimo) * 100}%`;
  barra.children[1].style.width = `${(extra / massimo) * 100}%`;

  const ritardi = f.ordini
    ? `${f.in_ritardo ? plurale(f.in_ritardo, 'ordine', 'ordini') : 'Nessun ordine'} in ritardo su ${f.ordini}`
    : 'Nessuno storico: non è una garanzia che sia puntuale';
  const consegna = f.consegna_attesa === f.consegna_promessa
    ? plurale(f.consegna_promessa, 'giorno', 'giorni')
    : `${f.consegna_promessa} → ${plurale(f.consegna_attesa, 'giorno', 'giorni')}`;

  return el('article', { class: `scheda ${f.semaforo}` },
    el('header', {}, el('h3', {}, f.fornitore),
      el('button', { class: 'togli', type: 'button', 'aria-label': `Togli ${f.fornitore}`, onclick: () => togli(f.fornitore) }, '×')),
    voce('Prezzo', f.totale_cent, f.fonti.prezzo, null, supposta('totale_euro'), 'p'),
    el('p', { class: 'etichetta' }, 'Costo vero'),
    el('p', { class: 'costo' }, euro(f.costo_vero_cent)),
    el('p', { class: 'semaforo' }, COLORI[f.semaforo]),
    barra,
    el('ul', { class: 'voci' },
      voce('Trasporto', f.trasporto_cent, f.fonti.trasporto, 'compreso', supposta('trasporto_euro')),
      voce('Attrezzaggio', f.attrezzaggio_cent, f.fonti.attrezzaggio, 'compreso', supposta('attrezzaggio_euro')),
      voce('Urgenze per ordine', f.urgenze_cent, f.fonti.storico, f.ordini ? 'nessuna' : 'non si sa')),
    el('p', { class: 'consegna' }, el('span', {}, 'Consegna'), el('strong', {}, consegna)),
    el('p', { class: 'ritardi' }, ritardi));
}

/** Una frase che dice cosa fare, senza parole di troppo. */
function sintesi({ consigliato, fornitori }) {
  if (!consigliato) return ['Sono tutti rossi: ', el('em', {}, 'troppi ritardi')];
  const scelto = fornitori.find((f) => f.fornitore === consigliato);
  const sullaCarta = fornitori.reduce((a, b) => (b.totale_cent < a.totale_cent ? b : a));
  if (sullaCarta === scelto || sullaCarta.differenza_cent <= 0) return [`Conviene ${consigliato}`];
  return [`Conviene ${consigliato}: `, el('em', {}, `${euro(sullaCarta.differenza_cent)} in meno`), ` di ${sullaCarta.fornitore}`];
}

function mostra(esito, ipotesi = []) {
  $('#analisi').classList.toggle('con-risultati', Boolean(esito));
  $('#risultati').hidden = !esito;
  if (!esito) return;
  const massimo = Math.max(...esito.fornitori.map((f) => f.costo_vero_cent));
  $('#sintesi').replaceChildren(...sintesi(esito));
  const inOrdine = [...esito.fornitori].sort((a, b) => a.fornitore.localeCompare(b.fornitore, 'it'));
  $('#schede').replaceChildren(...inOrdine.map((f) => scheda(f, massimo, ipotesi)));
  $('#ipotesi').hidden = !ipotesi.length;
  $('#ipotesi span').textContent = `Ipotesi su ${[...new Set(ipotesi.map((i) => i.fornitore))].join(' e ')}.`;
  const scelto = esito.fornitori.find((f) => f.fornitore === esito.consigliato);
  $('#approva').hidden = !scelto;
  if (scelto) $('#approva strong').textContent = scelto.approva;
}

/** Le schede di un «e se…» chiesto in chat. I preventivi caricati restano quelli. */
export const mostraIpotesi = mostra;

/** Quello che serve all'agente: i dati e il testo dei preventivi, non i file, e le regole e le tabelle in uso. */
export const preventiviInPagina = () => ({
  preventivi: offerte.filter((o) => o.preventivo),
  manuali: offerte.filter((o) => o.manuale).map((o) => o.manuale),
  regole: regoleUsate(),
  dati: datiUsati(),
  file_dati: fileDati(),
  senza_dati: senzaDati(),
});

async function leggiFile(file) {
  if (file.size > 5_000_000) throw new Error(`${file.name}: al massimo 5 MB.`);
  const byte = new Uint8Array(await file.arrayBuffer());
  const letto = chiedi({ op: 'leggi_pdf', documento: file.name, dati: datiUsati() }, byte);
  if (!letto.preventivo) {
    return { file, manca: `Non ho trovato con certezza: ${letto.mancano.join(', ')}. Scrivili tu.` };
  }
  if (!letto.conosciuto) {
    return { file, preventivo: letto.preventivo,
      manca: 'Il preventivo si legge, ma di questo fornitore non ho condizioni né storico. Aggiungili tu, oppure carica i tuoi dati.' };
  }
  aggiungiDocumento({ nome: file.name, titolo: file.name, colonne: [], righe: letto.righe }, URL.createObjectURL(file));
  try {
    aggiungi({ preventivo: letto.preventivo, righe: letto.righe });
  } catch (e) {
    togliDocumento(file.name);
    return { file, preventivo: letto.preventivo, tutto: true, manca: `${e.message} Scrivi tu trasporto e storico, oppure correggi le regole.` };
  }
  return null;
}

async function carica(tutti) {
  avvisa([]);
  // Prima i dati, poi i preventivi: così si possono trascinare insieme.
  const tabelle = tutti.filter(eTabella);
  const file = tutti.filter((f) => !eTabella(f));
  const problemi = tabelle.length ? await caricaDati(tabelle[0]) : [];
  if (tabelle.length > 1) problemi.push(`Uso un file di dati alla volta: ${tabelle[0].name}.`);
  if ($('#dati-pannello').open) {
    if (senzaDati()) metteInAttesa(file);
    return;
  }
  await leggiTutti(file, problemi);
}

function metteInAttesa(file) {
  inAttesa = [...inAttesa.filter((a) => !file.some((f) => f.name === a.name)), ...file];
  return inAttesa.length && `${plurale(inAttesa.length, 'preventivo pronto', 'preventivi pronti')}. Per il costo vero mancano i dati dell’azienda: premi «Carica i tuoi dati».`;
}

/** Legge i preventivi, compresi quelli che aspettavano i dati. */
async function leggiTutti(nuovi, problemi) {
  if (senzaDati()) {
    avvisa([...problemi, metteInAttesa(nuovi)]);
    return;
  }
  const file = [...inAttesa, ...nuovi];
  inAttesa = [];
  const daScrivere = [];
  for (const f of file) {
    try {
      const resto = await leggiFile(f);
      if (resto) daScrivere.push(resto);
    } catch (e) {
      problemi.push(`${f.name}: ${e.message}`);
      daScrivere.push({ file: f, manca: 'Non riesco a leggere questo file. Scrivi tu i dati.' });
    }
  }
  if (daScrivere.length > 1) problemi.push(`Da scrivere a mano: ${daScrivere.map((d) => d.file.name).join(', ')}.`);
  avvisa(problemi);
  if (daScrivere.length) apriModulo(daScrivere[0]);
}

/** Il fornitore del modulo, se i dati dell'azienda bastano per trasporto, attrezzaggio e storico. */
let inArchivio = null;
let scriveTutto = false;

function adattaModulo() {
  const modulo = $('#modulo form');
  inArchivio = scriveTutto || senzaDati() ? null : chiedi({ op: 'riconosci', nome: modulo.fornitore.value, dati: datiUsati() });
  for (const n of modulo.querySelectorAll('.senza-archivio')) n.hidden = Boolean(inArchivio);
  for (const n of modulo.querySelectorAll('.con-archivio')) n.hidden = !inArchivio;
  modulo.quantita.required = Boolean(inArchivio);
}

function apriModulo({ file, preventivo, manca, tutto = false } = {}) {
  const modulo = $('#modulo form');
  modulo.reset();
  scriveTutto = tutto;
  $('#modulo-spiega').textContent = manca ? `${file.name}. ${manca}` : 'Scrivi quello che c’è nel preventivo e quello che sai del fornitore.';
  if (preventivo) {
    modulo.fornitore.value = preventivo.fornitore;
    modulo.totale_euro.value = euro(preventivo.totale_cent).replace(' €', '');
    modulo.consegna_giorni.value = preventivo.consegna_giorni;
    modulo.quantita.value = preventivo.quantita;
  }
  adattaModulo();
  $('#modulo-errore').textContent = '';
  $('#modulo').showModal();
}

const INTERI = new Set(['consegna_giorni', 'quantita', 'ordini', 'in_ritardo', 'giorni_medi_ritardo']);

/** Il valore di un campo. Vuoto vale zero solo se il campo non è obbligatorio. */
function valore(modulo, nome) {
  const campo = modulo[nome];
  const n = campo.value.trim() === '' && !campo.required ? 0 : leggiNumero(campo.value);
  if (n === null || (INTERI.has(nome) && !Number.isInteger(n))) {
    campo.focus();
    throw new Error(`${campo.labels[0].textContent.trim()}: scrivi un numero, per esempio ${INTERI.has(nome) ? '30' : '39.000'}.`);
  }
  return n;
}

function inviaModulo(evento) {
  evento.preventDefault();
  const m = evento.target;
  try {
    const n = (nome) => valore(m, nome);
    const base = { fornitore: m.fornitore.value.trim(), totale_euro: n('totale_euro'), consegna_giorni: n('consegna_giorni') };
    if (inArchivio) {
      aggiungi({ manuale: { ...base, fornitore: inArchivio, quantita: n('quantita') } });
      $('#modulo').close();
      return;
    }
    const manuale = { ...base, trasporto_euro: n('trasporto_euro'), attrezzaggio_euro: n('attrezzaggio_euro') };
    const storico = { ordini: n('ordini'), in_ritardo: n('in_ritardo'), giorni_medi_ritardo: n('giorni_medi_ritardo'),
      urgenze_totali_euro: n('urgenze_totali_euro') };
    if (Object.values(storico).some(Boolean)) {
      if (!storico.ordini) throw new Error('Per usare lo storico serve il numero di ordini passati.');
      manuale.storico = storico;
    }
    aggiungi({ manuale });
    $('#modulo').close();
  } catch (e) {
    $('#modulo-errore').textContent = e.message;
  }
}

function preparaTrascinamento() {
  const zona = $('#zona');
  let dentro = 0;
  const conFile = (e) => e.dataTransfer?.types.includes('Files');
  addEventListener('dragenter', (e) => { if (conFile(e)) { dentro += 1; zona.classList.add('sopra'); } });
  addEventListener('dragleave', (e) => { if (conFile(e) && (dentro -= 1) <= 0) { dentro = 0; zona.classList.remove('sopra'); } });
  addEventListener('dragover', (e) => { if (conFile(e)) e.preventDefault(); });
  addEventListener('drop', (e) => {
    if (!conFile(e)) return;
    e.preventDefault();
    dentro = 0;
    zona.classList.remove('sopra');
    vai('/');
    carica([...e.dataTransfer.files]);
  });
}

export function preparaAnalisi(funzione, dati) {
  chiedi = funzione;
  for (const d of dati.documenti) if (d.file) aggiungiDocumento(d, `/documenti/${d.file}`);
  preparaDati(funzione, dati, conDati, (avvisi) => leggiTutti([], avvisi));
  preparaTrascinamento();
  $('#file').addEventListener('change', (e) => { carica([...e.target.files]); e.target.value = ''; });
  $('#dati-veri').addEventListener('click', () => mostra(confronta(offerte)));
  $('#a-mano').addEventListener('click', () => apriModulo());
  preparaRegole(funzione, dati, conRegole);
  $('#modulo form').addEventListener('submit', inviaModulo);
  $('#modulo form').addEventListener('input', (e) => {
    $('#modulo-errore').textContent = '';
    if (e.target.name === 'fornitore') adattaModulo();
  });
  $('#scrivi-tutto').addEventListener('click', () => { scriveTutto = true; adattaModulo(); $('#modulo [name=trasporto_euro]').focus(); });
}
