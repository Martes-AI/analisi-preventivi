// I dati dell'azienda: fornitori, consegne e corrieri da un file Excel, al posto di quelli di esempio.
// Il file lo legge il motore. Le tabelle restano salvate in questo browser.

import { $, DA_ZERO, el } from './dom.js';
import { aggiungiDocumento, togliDocumento } from './fonti.js';

const CHIAVE = 'dati-v1';

let chiedi;
let demo;
let prova;
/** `{ file, tabelle }`, oppure null con i dati di esempio. */
let attuali = null;

/** Le tabelle caricate. Con i dati di esempio non c'è niente da mandare: li ha già il motore. */
export const datiUsati = () => attuali?.tabelle;
export const fileDati = () => attuali?.file;
/** Si parte da zero e l'Excel non è ancora arrivato: il costo vero non si può calcolare. */
export const senzaDati = () => DA_ZERO && !attuali;

const quanti = (n, uno, tanti) => `${n.toLocaleString('it')} ${n === 1 ? uno : tanti}`;
const conta = ({ fornitori, consegne, corrieri }) => [quanti(fornitori.length, 'fornitore', 'fornitori'),
  quanti(consegne.length, 'consegna', 'consegne'), quanti(corrieri.length, 'tariffa', 'tariffe')].join(', ');

function ricarica() {
  if (DA_ZERO) return null;
  try {
    const salvati = JSON.parse(localStorage.getItem(CHIAVE));
    if (!salvati) return null;
    chiedi({ op: 'dati', dati: salvati.tabelle }); // lancia se i dati salvati non vanno bene
    return { file: String(salvati.file), tabelle: salvati.tabelle };
  } catch {
    return null; // dati vecchi o rovinati: si riparte da quelli di esempio
  }
}

function ricorda() {
  if (DA_ZERO) return true;
  try {
    if (attuali) localStorage.setItem(CHIAVE, JSON.stringify(attuali));
    else localStorage.removeItem(CHIAVE);
    return true;
  } catch {
    return false; // navigazione privata o spazio finito: valgono finché la pagina resta aperta
  }
}

function mostra() {
  for (const nome of ['fornitori', 'storico-consegne', 'tabella-corrieri']) togliDocumento(nome);
  const vuoto = senzaDati();
  const diEsempio = vuoto ? [] : demo.documenti.filter((d) => !d.file);
  const documenti = attuali ? chiedi({ op: 'dati', dati: attuali.tabelle }) : diEsempio;
  // Il documento delle regole lo tiene aggiornato regole.js.
  for (const d of documenti) if (d.nome !== 'regole-acquisti') aggiungiDocumento(d);
  const quali = () => [el('strong', {}, attuali.file), `: ${conta(attuali.tabelle)}`];
  $('#dati-adesso').replaceChildren(...(vuoto ? ['Non c’è ancora nessun dato'] : ['Adesso usi ', ...(attuali ? quali() : [`i dati di esempio di ${demo.azienda}`])]), '.');
  $('#dati-in-uso').replaceChildren(...(attuali ? ['Dati da ', ...quali()] : ['Nessun dato dell’azienda caricato']));
  $('#dati-in-uso').hidden = !attuali && !vuoto;
  $('#dati').textContent = attuali ? 'Cambia i tuoi dati' : 'Carica i tuoi dati';
  $('#dati-esempio').hidden = !attuali || DA_ZERO;
  $('#nomi-fornitori').replaceChildren(...(vuoto ? [] : (attuali?.tabelle ?? demo.tabelle).fornitori).map((f) => el('option', { value: f.nome })));
}

/** Prima il conto, poi il salvataggio. Restituisce gli avvisi da mostrare. */
function usa(nuovi) {
  if ($('#chat.occupata')) throw new Error('L’agente sta lavorando: aspetta che finisca, poi carica i dati.');
  const applica = prova(nuovi?.tabelle);
  attuali = nuovi;
  const salvati = ricorda();
  mostra();
  document.dispatchEvent(new Event('dati-cambiati'));
  return [...applica(), !salvati && 'Il browser non salva i dati: valgono finché tieni aperta la pagina.'].filter(Boolean);
}

export const eTabella = (file) => /\.(xlsx?|xlsm|csv|ods|numbers)$/i.test(file.name);

/** Legge il file e lo mette al posto dei dati in uso. Se non va bene, apre il pannello e dice cosa correggere. */
export async function caricaDati(file) {
  $('#dati-errore').textContent = '';
  try {
    if (!/\.xlsx$/i.test(file.name)) throw new Error('Serve un file Excel .xlsx. Se ne hai un altro, aprilo e salvalo come .xlsx.');
    if (file.size > 5_000_000) throw new Error('Il file è troppo grande: al massimo 5 MB.');
    const letto = chiedi({ op: 'leggi_excel' }, new Uint8Array(await file.arrayBuffer()));
    const avvisi = usa({ file: file.name, tabelle: letto.tabelle });
    $('#dati-pannello').close();
    return [...letto.avvisi, ...avvisi];
  } catch (e) {
    $('#dati-errore').textContent = `${file.name}\n${e.message}`;
    if (!$('#dati-pannello').open) $('#dati-pannello').showModal();
    return [];
  }
}

/**
 * `ricalcola(tabelle)` fa il conto e restituisce una funzione che lo mette a schermo e dice cosa è cambiato.
 * `prosegui(avvisi)` li mostra e legge i preventivi che aspettavano i dati.
 */
export function preparaDati(funzione, dati, ricalcola, prosegui) {
  chiedi = funzione;
  demo = dati;
  prova = ricalcola;
  attuali = ricarica();
  mostra();
  $('#dati').addEventListener('click', () => { $('#dati-errore').textContent = ''; $('#dati-pannello').showModal(); });
  $('#file-dati').addEventListener('change', async (e) => {
    const [file] = e.target.files;
    if (file) await prosegui(await caricaDati(file));
    e.target.value = '';
  });
  $('#dati-esempio').addEventListener('click', () => {
    try {
      prosegui(usa(null));
      $('#dati-pannello').close();
    } catch (e) {
      $('#dati-errore').textContent = e.message;
    }
  });
}
