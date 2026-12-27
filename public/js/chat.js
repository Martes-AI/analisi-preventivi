// La chat con l'agente, accanto alle schede. C'è solo quando l'app gira sul proprio computer:
// parla con strumenti/agente/, che usa il Claude Code di chi l'ha avviata.

import { mostraIpotesi, preventiviInPagina } from './analisi.js';
import { $, IN_CASA, el } from './dom.js';
import { apriFonte } from './fonti.js';

const MANCA = {
  claude: 'Per la chat serve Claude Code su questo computer. Installalo, poi ricarica la pagina.',
  login: 'Claude Code non è collegato. Nel terminale scrivi «claude auth login», poi ricarica la pagina.',
};

let chat = null;
let ferma = null;

const pulito = (testo) => testo.replaceAll('**', '');
const inFondo = () => { const f = $('#dialogo'); f.scrollTop = f.scrollHeight; };

function aggiungi(nodo) {
  $('#dialogo').append(nodo);
  inFondo();
  return nodo;
}

function bozza({ ordine, fornitore, oggetto, testo, approva }) {
  const copia = el('button', { class: 'pulsante', type: 'button', onclick: async () => {
    try {
      await navigator.clipboard.writeText(`${oggetto}\n\n${testo}`);
      copia.textContent = 'Copiata';
    } catch {
      copia.textContent = 'Copiala a mano';
    }
    setTimeout(() => { copia.textContent = 'Copia la mail'; }, 1600);
  } }, 'Copia la mail');
  const stato = el('p', { class: 'stato', role: 'status' }, ordine ? `In attesa: ${approva}` : 'Bozza, da mandare tu');
  const azioni = el('div', { class: 'azioni' });
  const carta = el('article', { class: ordine ? 'bozza in-attesa' : 'bozza' },
    el('header', {}, el('h3', {}, ordine ? `Ordine a ${fornitore}` : `Mail a ${fornitore}`), stato),
    el('p', { class: 'oggetto' }, oggetto), el('p', { class: 'testo-mail' }, testo), azioni);
  azioni.append(ordine ? el('button', { class: 'pulsante', type: 'button', onclick: () => {
    const ora = new Date().toLocaleTimeString('it', { hour: '2-digit', minute: '2-digit' });
    stato.textContent = `Approvata alle ${ora}`;
    carta.classList.replace('in-attesa', 'approvata');
    azioni.replaceChildren(copia, el('span', { class: 'piccolo' }, 'Mandala tu: l’app non invia niente.'));
    copia.focus();
  } }, 'Approva') : copia);
  return carta;
}

/** Un ordine non ancora approvato è nato con le regole o i dati di prima: non si approva più. */
function superaBozze(perche) {
  for (const carta of document.querySelectorAll('.bozza.in-attesa')) {
    carta.classList.remove('in-attesa');
    $('.stato', carta).textContent = `Superata: ${perche}`;
    $('.azioni', carta).replaceChildren(el('span', { class: 'piccolo' }, 'Chiedi all’agente di rifarla.'));
  }
}

/** Trasforma gli eventi dell'agente in quello che si vede. */
function scrivano() {
  let paragrafo = null;
  let passi = null;
  const lavora = aggiungi(el('p', { class: 'lavora', role: 'status' }, 'Sto lavorando'));
  const metti = (nodo) => { lavora.before(nodo); inFondo(); return nodo; };
  return {
    chiudi: () => lavora.remove(),
    scrivi(e) {
      if (e.tipo === 'chat') chat = e.id;
      if (e.tipo === 'paragrafo') { paragrafo = null; passi = null; }
      if (e.tipo === 'testo') {
        paragrafo ??= metti(el('p', { class: 'agente' }));
        paragrafo.textContent = pulito(paragrafo.textContent + e.parte).trimStart();
        inFondo();
      }
      if (e.tipo === 'passo') {
        passi ??= metti(el('ol', { class: 'passi' }));
        const cosa = e.documento
          ? el('button', { class: 'testo', type: 'button', onclick: () => apriFonte({ documento: e.documento, righe: [] }) }, e.cosa)
          : el('span', {}, e.cosa);
        passi.append(el('li', {}, cosa, e.perche ? el('small', {}, e.perche) : null));
        inFondo();
      }
      if (e.tipo === 'schede') mostraIpotesi(e.esito, e.ipotesi);
      if (e.tipo === 'bozza') { metti(bozza(e)); passi = null; }
      if (e.tipo === 'fine' && e.sconosciuti.length) {
        metti(el('p', { class: 'avviso' }, `Da controllare: ${e.sconosciuti.join(', ')} non arriva dai conti dell’app.`));
      }
      if (e.tipo === 'errore') { metti(el('p', { class: 'avviso' }, e.testo)); chat = null; }
    },
  };
}

async function manda(testo) {
  const campo = $('#chat textarea');
  campo.value = '';
  $('#inviti').hidden = true;
  $('#benvenuto')?.remove();
  aggiungi(el('p', { class: 'persona' }, testo));
  const penna = scrivano();
  ferma = new AbortController();
  $('#chat').classList.add('occupata');
  try {
    const r = await fetch('/api/agente', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat, testo, ...preventiviInPagina() }),
      signal: ferma.signal,
    });
    if (!r.ok) throw new Error((await r.json()).errore);
    let resto = '';
    const lettore = r.body.pipeThrough(new TextDecoderStream()).getReader();
    for (let p = await lettore.read(); !p.done; p = await lettore.read()) {
      const righe = (resto + p.value).split('\n');
      resto = righe.pop();
      for (const riga of righe) penna.scrivi(JSON.parse(riga));
    }
  } catch (e) {
    const fermata = e.name === 'AbortError';
    penna.scrivi({ tipo: 'errore', testo: fermata ? 'Fermato. La prossima domanda apre una conversazione nuova.' : e.message });
  }
  penna.chiudi();
  ferma = null;
  $('#chat').classList.remove('occupata');
  campo.focus();
}

export async function preparaChat() {
  if (!IN_CASA) {
    // Online non c'è nessun Claude da usare: si spiega come collegare il proprio.
    $('#analisi').classList.add('con-chat');
    $('#collega').hidden = false;
    return;
  }
  const r = await fetch('/api/agente');
  if (!r.headers.get('content-type')?.includes('json')) return;
  const { pronto, piano, manca, spenta } = await r.json();
  if (spenta) return;

  $('#analisi').classList.add('con-chat');
  $('#chat').hidden = false;
  $('#chat-conto').textContent = pronto ? `Claude, con il tuo${piano ? ` piano ${piano[0].toUpperCase()}${piano.slice(1)}` : ' account'}` : 'Claude non è collegato';
  if (!pronto) {
    $('#benvenuto').remove();
    aggiungi(el('p', { class: 'avviso' }, MANCA[manca]));
    $('#inviti').hidden = true;
    for (const c of $('#chat form').elements) c.disabled = true;
    return;
  }
  document.addEventListener('regole-cambiate', () => superaBozze('le regole sono cambiate'));
  document.addEventListener('dati-cambiati', () => superaBozze('i dati sono cambiati'));
  const modulo = $('#chat form');
  modulo.addEventListener('submit', (e) => {
    e.preventDefault();
    if (ferma) { ferma.abort(); return; }
    const testo = modulo.messaggio.value.trim();
    if (testo) manda(testo);
  });
  modulo.messaggio.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    if (!ferma) modulo.requestSubmit();
  });
  for (const b of document.querySelectorAll('#inviti button')) b.addEventListener('click', () => manda(b.textContent));
}
