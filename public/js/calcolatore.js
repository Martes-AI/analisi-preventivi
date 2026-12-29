// Scheda 2: quanto di un processo è lavoro e quanto è attesa.

import { $, DA_ZERO, durata, el } from './dom.js';

const CHIAVE = 'calcolatore-v1';
const INTERRUTTORI = [
  'Metti ChatGPT a leggere i PDF e scrivere la mail',
  'Collega regole e storico',
  'Togli la firma sotto i 50.000 euro',
];
/** Lo stesso limite del motore: un valore più grande, una volta salvato, farebbe scartare tutto il processo. */
const MASSIMO_MINUTI = 200_000;
const COME_SI_SCRIVE = 'Scrivi il tempo in ore, per esempio 0,5 o 16. Vanno bene anche 5 min e 1 h 30.';

let chiedi;
let esempio;
let stato;

const daEsempio = () => ({ passaggi: structuredClone(esempio), interruttori: [...INTERRUTTORI] });

/** Le modifiche restano in questo browser. Gli interruttori ripartono sempre spenti. */
function ricorda() {
  if (DA_ZERO) return;
  try {
    localStorage.setItem(CHIAVE, JSON.stringify({ passaggi: stato.passaggi, interruttori: stato.interruttori }));
  } catch { /* navigazione privata: si continua senza salvare */ }
}

function ricarica() {
  if (DA_ZERO) return daEsempio();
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
    } }), el('span', { class: 'leva', 'aria-hidden': 'true' }), el('span', { class: 'nome' }, nomeInterruttore(i)))));
}

// Nei campi si scrivono ore, ma i valori restano minuti interi: quelli che il motore conta e il browser salva.

/** Ore con la virgola solo se sono quarti d’ora tondi, così 5 minuti non diventano «0,08». */
function scriviTempo(minuti) {
  if (minuti % 15) return durata(minuti);
  return (minuti / 60).toLocaleString('it-IT', { useGrouping: false });
}

/** Legge «1,5» (ore), «5 min», «1 h» o «1 h 30». Torna i minuti, oppure null se è scritto male. */
function leggiTempo(testo) {
  const t = testo.trim().toLowerCase();
  let trovato = /^(\d+(?:[.,]\d{0,2})?)(?:\s*(?:h|ora|ore))?$/.exec(t);
  if (trovato) return Math.round(Number(trovato[1].replace(',', '.')) * 60);
  trovato = /^(\d+)\s*(?:m|mi|min|minuto|minuti)$/.exec(t);
  if (trovato) return Number(trovato[1]);
  trovato = /^(\d+)\s*(?:h|ora|ore)(?:\s*e)?\s*([0-5]?\d)(?:\s*(?:m|mi|min|minuti))?$/.exec(t);
  return trovato ? Number(trovato[1]) * 60 + Number(trovato[2]) : null;
}

/** L’equivalente in minuti. Non serve se nel campo ci sono già scritti i minuti. */
const inMinuti = (testo, minuti) => (minuti === null || /m[a-z]*$/i.test(testo.trim()) ? '' : `(${minuti} min)`);

function campoTempo(p, i, campo, etichetta, quando) {
  const id = `minuti-${i}-${quando}`;
  const scritto = scriviTempo(p[campo]);
  const equivalente = el('small', { id }, inMinuti(scritto, p[campo]));
  return el('td', { 'data-nome': etichetta }, el('span', { class: 'campo-tempo' }, el('input', { type: 'text', value: scritto,
    autocomplete: 'off', 'aria-label': `${p.nome}, ore ${quando}`, 'aria-describedby': id,
    oninput: (e) => {
      const minuti = leggiTempo(e.target.value);
      const valido = minuti !== null && minuti <= MASSIMO_MINUTI;
      e.target.setAttribute('aria-invalid', String(!valido));
      equivalente.textContent = valido ? inMinuti(e.target.value, minuti) : '';
      if (!valido) {
        $('#tempi-errore').textContent = minuti === null ? COME_SI_SCRIVE : 'Un passaggio può durare al massimo 3.333 ore.';
        return;
      }
      p[campo] = minuti;
      ricorda();
      aggiorna();
    },
    // Uscendo dal campo il tempo si riscrive nella forma più chiara: «30 min» diventa «0,5».
    onchange: (e) => {
      if (e.target.getAttribute('aria-invalid') === 'true') return;
      e.target.value = scriviTempo(p[campo]);
      equivalente.textContent = inMinuti(e.target.value, p[campo]);
    } }), equivalente));
}

function scelta(etichetta, valori, attuale, cambia) {
  return el('select', { 'aria-label': etichetta, onchange: (e) => { cambia(e.target.value); ricorda(); aggiorna(); } },
    valori.map(([valore, testo]) => el('option', { value: valore, selected: valore === attuale }, testo)));
}

const nomeInterruttore = (i) => stato.interruttori[i].trim() || `Interruttore ${i + 1}`;

/** Il colore dice se è lavoro o attesa, come nella barra in alto. */
function sceltaTipo(p) {
  const riquadro = el('span', { class: 'scelta-tipo', 'data-tipo': p.tipo }, scelta(`${p.nome}, tipo`,
    [['lavoro', 'Lavoro'], ['attesa', 'Attesa']], p.tipo, (v) => { p.tipo = v; riquadro.dataset.tipo = v; }));
  return riquadro;
}

/** Il nome intero va a capo sotto gli occhi; il menu vero sta sopra, trasparente. */
function sceltaInterruttore(p) {
  const nome = el('span', { 'aria-hidden': 'true' }, nomeInterruttore(p.interruttore - 1));
  return el('span', { class: 'scelta-interruttore' }, nome, scelta(`${p.nome}, interruttore`,
    stato.interruttori.map((_, i) => [String(i + 1), nomeInterruttore(i)]), String(p.interruttore),
    (v) => { p.interruttore = Number(v); nome.textContent = nomeInterruttore(v - 1); }));
}

function mostraPassaggi() {
  $('#passaggi tbody').replaceChildren(...stato.passaggi.map((p, i) => el('tr', {},
    el('td', { 'data-nome': 'Passaggio' }, el('input', { type: 'text', value: p.nome, maxlength: '80', 'aria-label': 'Nome del passaggio',
      oninput: (e) => { p.nome = e.target.value; ricorda(); aggiorna(); } })),
    el('td', { 'data-nome': 'Tipo' }, sceltaTipo(p)),
    campoTempo(p, i, 'minuti_prima', 'Ore d’ufficio oggi', 'oggi'),
    campoTempo(p, i, 'minuti_dopo', 'Ore dopo l’interruttore', 'dopo'),
    el('td', { 'data-nome': 'Quale interruttore' }, sceltaInterruttore(p)),
    el('td', { class: 'azione' }, el('button', { type: 'button', class: 'togli', 'aria-label': `Togli ${p.nome}`, disabled: stato.passaggi.length === 1,
      onclick: () => { stato.passaggi.splice(i, 1); ricorda(); mostraPassaggi(); aggiorna(); } }, '×')))));
  $('#aggiungi').disabled = stato.passaggi.length >= 50;
}

function mostraNomi() {
  $('#nomi-interruttori').replaceChildren(...stato.interruttori.map((nome, i) => el('label', {}, `Interruttore ${i + 1}`,
    el('input', { type: 'text', value: nome, maxlength: '80',
      oninput: (e) => { stato.interruttori[i] = e.target.value; ricorda(); mostraInterruttori(); mostraPassaggi(); } }))));
}

function mostraTutto() {
  mostraInterruttori();
  mostraPassaggi();
  mostraNomi();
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
