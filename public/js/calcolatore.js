// Scheda 2: quanto di un processo è lavoro e quanto è attesa.

import { $, durata, el } from './dom.js';

const CHIAVE = 'calcolatore-v1';
const INTERRUTTORI = [
  'Metti ChatGPT a leggere i PDF e scrivere la mail',
  'Collega regole e storico',
  'Togli la firma sotto i 50.000 euro',
];

let chiedi;
let esempio;
let stato;

const daEsempio = () => ({ passaggi: structuredClone(esempio), interruttori: [...INTERRUTTORI] });

/** Le modifiche restano in questo browser. Gli interruttori ripartono sempre spenti. */
function ricorda() {
  try {
    localStorage.setItem(CHIAVE, JSON.stringify({ passaggi: stato.passaggi, interruttori: stato.interruttori }));
  } catch { /* navigazione privata: si continua senza salvare */ }
}

function ricarica() {
  try {
    const salvato = JSON.parse(localStorage.getItem(CHIAVE));
    if (salvato.interruttori.length === 3) {
      chiedi({ op: 'tempi', passaggi: salvato.passaggi, accesi: [] }); // lancia se i dati salvati non vanno bene
      return salvato;
    }
  } catch { /* niente di salvato, oppure dati vecchi */ }
  return daEsempio();
}

const percento = (decimi) => `${decimi > 0 ? '−' : decimi < 0 ? '+' : ''}${(Math.abs(decimi) / 10).toLocaleString('it-IT', { minimumFractionDigits: decimi % 10 ? 1 : 0 })}%`;

function aggiorna() {
  let t;
  try {
    t = chiedi({ op: 'tempi', passaggi: stato.passaggi, accesi: [...stato.accesi] });
  } catch (e) {
    $('#tempi-errore').textContent = e.message;
    return;
  }
  $('#tempi-errore').textContent = '';
  $('#totale').textContent = durata(t.dopo);
  const cambiato = t.dopo !== t.prima;
  $('#riduzione').textContent = cambiato ? percento(t.riduzione_decimi) : '';
  $('#prima').textContent = cambiato ? `Prima erano ${durata(t.prima)}` : 'Oggi, in ore d’ufficio';

  const scala = Math.max(t.prima, t.dopo, 1);
  for (const [nome, minuti] of [['lavoro', t.lavoro_dopo], ['attesa', t.attesa_dopo]]) {
    $(`#barra-${nome}`).style.width = `${(minuti / scala) * 100}%`;
    $(`#ore-${nome}`).textContent = durata(minuti);
  }
  const tolto = (minuti, cosa) => (minuti > 0 ? `${durata(minuti)} di ${cosa}` : null);
  const tolte = [tolto(t.lavoro_tolto, 'lavoro'), tolto(t.attesa_tolta, 'attesa')].filter(Boolean);
  $('#tolte').replaceChildren(...(tolte.length
    ? ['Tolte ', el('strong', {}, tolte.join(' e '))]
    : ['Il passaggio più lungo: ', el('strong', {}, `${t.piu_lungo}, ${durata(Math.max(...stato.passaggi.map((p) => p.minuti_prima)))}`)]));
}

function mostraInterruttori() {
  $('#interruttori').replaceChildren(...stato.interruttori.map((nome, i) => el('label', { class: 'interruttore' },
    el('input', { type: 'checkbox', role: 'switch', checked: stato.accesi.has(i + 1), onchange: (e) => {
      stato.accesi[e.target.checked ? 'add' : 'delete'](i + 1);
      aggiorna();
    } }), el('span', { class: 'leva', 'aria-hidden': 'true' }), el('span', { class: 'nome' }, nome))));
}

function campoMinuti(p, campo, etichetta) {
  return el('td', { 'data-nome': etichetta }, el('input', { type: 'text', inputmode: 'numeric', value: String(p[campo]),
    'aria-label': `${p.nome}, minuti ${etichetta.toLowerCase()}`, oninput: (e) => {
      const testo = e.target.value.trim();
      const valido = /^\d{1,6}$/.test(testo);
      e.target.setAttribute('aria-invalid', String(!valido));
      if (!valido) { $('#tempi-errore').textContent = 'I minuti sono un numero intero, da zero in su.'; return; }
      p[campo] = Number(testo);
      ricorda();
      aggiorna();
    } }));
}

function scelta(etichetta, valori, attuale, cambia) {
  return el('select', { 'aria-label': etichetta, onchange: (e) => { cambia(e.target.value); ricorda(); aggiorna(); } },
    valori.map(([valore, testo]) => el('option', { value: valore, selected: valore === attuale }, testo)));
}

function mostraPassaggi() {
  $('#passaggi tbody').replaceChildren(...stato.passaggi.map((p, i) => el('tr', {},
    el('td', { 'data-nome': 'Passaggio' }, el('input', { type: 'text', value: p.nome, maxlength: '80', 'aria-label': 'Nome del passaggio',
      oninput: (e) => { p.nome = e.target.value; ricorda(); aggiorna(); } })),
    el('td', { 'data-nome': 'Tipo' }, scelta(`${p.nome}, tipo`, [['lavoro', 'Lavoro'], ['attesa', 'Attesa']], p.tipo, (v) => { p.tipo = v; })),
    campoMinuti(p, 'minuti_prima', 'Oggi'),
    campoMinuti(p, 'minuti_dopo', 'Dopo'),
    el('td', { 'data-nome': 'Interruttore' }, scelta(`${p.nome}, interruttore`, [['1', '1'], ['2', '2'], ['3', '3']], String(p.interruttore), (v) => { p.interruttore = Number(v); })),
    el('td', { class: 'azione' }, el('button', { type: 'button', class: 'togli', 'aria-label': `Togli ${p.nome}`, disabled: stato.passaggi.length === 1,
      onclick: () => { stato.passaggi.splice(i, 1); ricorda(); mostraPassaggi(); aggiorna(); } }, '×')))));
  $('#aggiungi').disabled = stato.passaggi.length >= 50;
  $('#nomi-interruttori').replaceChildren(...stato.interruttori.map((nome, i) => el('label', {}, `Interruttore ${i + 1}`,
    el('input', { type: 'text', value: nome, maxlength: '80', oninput: (e) => { stato.interruttori[i] = e.target.value; ricorda(); mostraInterruttori(); } }))));
}

function mostraTutto() {
  mostraInterruttori();
  mostraPassaggi();
  aggiorna();
}

export function preparaCalcolatore(funzione, dati) {
  chiedi = funzione;
  esempio = dati.passaggi;
  stato = { ...ricarica(), accesi: new Set() };
  $('#aggiungi').addEventListener('click', () => {
    stato.passaggi.push({ nome: 'Nuovo passaggio', tipo: 'lavoro', minuti_prima: 30, minuti_dopo: 30, interruttore: 2 });
    ricorda();
    mostraPassaggi();
    aggiorna();
    const campo = $('#passaggi tbody tr:last-child input');
    campo.focus();
    campo.select();
  });
  $('#azzera').addEventListener('click', () => { stato = { ...daEsempio(), accesi: new Set() }; ricorda(); mostraTutto(); });
  mostraTutto();
}
