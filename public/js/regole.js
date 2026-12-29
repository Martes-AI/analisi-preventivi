// Le regole dell'ufficio acquisti: si cambiano nella pagina e restano salvate in questo browser.
// Le controlla il motore. Schede e agente usano sempre queste.

import { $, DA_ZERO, el, euro, leggiNumero } from './dom.js';
import { aggiungiDocumento } from './fonti.js';

const CHIAVE = 'regole-v1';

let chiedi;
let demo;
let prova;
let attuali;

export const regoleUsate = () => attuali;

const uguali = (a, b) => Object.keys(b).every((k) => a[k] === b[k]);

/** Nel file la soglia è in euro, nel motore è in centesimi. */
const inEuro = (voce) => voce.chiave === 'soglia_firma_euro';
const leggi = (voce, regole) => euro(inEuro(voce) ? regole.soglia_firma_cent : regole[voce.chiave] * 100).slice(0, -2);

function ricarica() {
  if (DA_ZERO) return demo.regole;
  try {
    const salvate = JSON.parse(localStorage.getItem(CHIAVE));
    if (salvate) {
      chiedi({ op: 'regole', regole: salvate }); // lancia se i dati salvati non vanno bene
      return salvate;
    }
  } catch { /* dati vecchi o rovinati: si riparte da quelle di partenza */ }
  return demo.regole;
}

function ricorda() {
  if (DA_ZERO) return true;
  try {
    if (uguali(attuali, demo.regole)) localStorage.removeItem(CHIAVE);
    else localStorage.setItem(CHIAVE, JSON.stringify(attuali));
    return true;
  } catch {
    return false; // navigazione privata: valgono finché la pagina resta aperta
  }
}

/** Scrive le regole in tutti i punti della pagina che le nominano. */
function mostra() {
  aggiungiDocumento(chiedi({ op: 'regole', regole: attuali }));
  const giorni = attuali.giorni_tolleranza;
  const testi = { ...attuali, giorni_tolleranza: `${giorni} ${giorni === 1 ? 'giorno' : 'giorni'}` };
  for (const n of document.querySelectorAll('[data-regola]')) n.textContent = testi[n.dataset.regola];
  const cambiate = !uguali(attuali, demo.regole);
  $('#regole').textContent = cambiate ? 'Regole modificate' : 'Regole usate';
  $('#regole-partenza').hidden = !cambiate;
}

/** Prima il conto, poi il salvataggio: se con queste regole il conto non si può fare, non cambia niente. */
function usa(nuove) {
  if ($('#chat.occupata')) throw new Error('L’agente sta lavorando: aspetta che finisca, poi salva.');
  chiedi({ op: 'regole', regole: nuove });
  const applica = prova(nuove);
  const cambia = !uguali(nuove, attuali);
  const prima = attuali;
  attuali = nuove;
  const salvate = ricorda();
  mostra();
  if (cambia) {
    applica(prima, salvate);
    document.dispatchEvent(new Event('regole-cambiate'));
  }
  $('#regole-pannello').close();
}

function apri() {
  $('#regole-voci').replaceChildren(...demo.voci_regole.map((v) => el('label', {},
    el('span', { class: 'cosa' }, el('strong', {}, v.nome), el('small', {}, v.come_si_usa)),
    el('span', { class: 'quanto' },
      el('input', { type: 'text', inputmode: inEuro(v) ? 'decimal' : 'numeric', name: v.chiave, value: leggi(v, attuali), 'aria-label': `${v.nome} (${v.unita})` }),
      el('span', { 'aria-hidden': 'true' }, v.unita)))));
  $('#regole-errore').textContent = '';
  $('#regole-pannello').showModal();
}

function daiCampi(modulo) {
  return Object.fromEntries(demo.voci_regole.map((v) => {
    const campo = modulo[v.chiave];
    const n = leggiNumero(campo.value);
    if (n === null || (!inEuro(v) && !Number.isInteger(n))) {
      campo.setAttribute('aria-invalid', 'true');
      campo.focus();
      throw new Error(`${v.nome}: scrivi un numero${inEuro(v) ? '' : ' intero'}, per esempio ${leggi(v, demo.regole)}.`);
    }
    return inEuro(v) ? ['soglia_firma_cent', Math.round(n * 100)] : [v.chiave, n];
  }));
}

/** `ricalcola(regole)` fa il conto e restituisce una funzione che lo mette a schermo. */
export function preparaRegole(funzione, dati, ricalcola) {
  chiedi = funzione;
  demo = dati;
  prova = ricalcola;
  attuali = ricarica();
  mostra();
  const modulo = $('#regole-pannello form');
  const tenta = (nuove) => {
    try {
      usa(nuove());
    } catch (e) {
      $('#regole-errore').textContent = e.message;
    }
  };
  $('#regole').addEventListener('click', apri);
  modulo.addEventListener('submit', (e) => { e.preventDefault(); tenta(() => daiCampi(modulo)); });
  modulo.addEventListener('input', (e) => { e.target.removeAttribute('aria-invalid'); $('#regole-errore').textContent = ''; });
  $('#regole-partenza').addEventListener('click', () => tenta(() => demo.regole));
}
