// Piccoli aiuti per costruire la pagina. Il testo passa sempre da textContent: niente HTML dai file caricati.

/** L'app gira sul computer di chi la usa, e non online. */
export const IN_CASA = ['localhost', '127.0.0.1'].includes(globalThis.location?.hostname);

/** L'app si apre vuota ogni volta: niente dati di esempio e niente salvato. Lo decide il server locale. */
export const DA_ZERO = globalThis.document?.body.dataset.daZero !== undefined;

export const $ = (selettore, dentro = document) => dentro.querySelector(selettore);

export function el(nome, attributi = {}, ...figli) {
  const nodo = document.createElement(nome);
  for (const [chiave, valore] of Object.entries(attributi)) {
    if (chiave.startsWith('on')) nodo.addEventListener(chiave.slice(2), valore);
    else if (chiave in nodo && typeof valore !== 'string') nodo[chiave] = valore;
    else nodo.setAttribute(chiave, valore);
  }
  nodo.append(...figli.flat().filter((f) => f !== null && f !== undefined));
  return nodo;
}

const conMigliaia = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '.');

export function euro(cent) {
  const assoluto = Math.abs(cent);
  const resto = assoluto % 100;
  const decimali = resto ? `,${String(resto).padStart(2, '0')}` : '';
  return `${cent < 0 ? '−' : ''}${conMigliaia(Math.floor(assoluto / 100))}${decimali} €`;
}

export function durata(minuti) {
  const ore = Math.floor(minuti / 60);
  const resto = minuti % 60;
  if (!ore) return `${resto} min`;
  return resto ? `${ore} h ${String(resto).padStart(2, '0')}` : `${ore} h`;
}

/** Legge un numero scritto all'italiana: 39000, 39.000 o 39.000,50. Null se è scritto male. */
export function leggiNumero(testo) {
  const t = testo.trim().replace(/\s*€$/, '');
  if (!/^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(t)) return null;
  return Number(t.replaceAll('.', '').replace(',', '.'));
}
