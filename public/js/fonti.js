// Il pannello che mostra da quale riga di quale documento arriva un numero.

import { $, el } from './dom.js';

const documenti = new Map();

/** `indirizzo` è il PDF da aprire, se c'è. */
export function aggiungiDocumento(documento, indirizzo) {
  documenti.set(documento.nome, { ...documento, indirizzo });
}

export function togliDocumento(nome) {
  const d = documenti.get(nome);
  if (d?.indirizzo?.startsWith('blob:')) URL.revokeObjectURL(d.indirizzo);
  documenti.delete(nome);
}

export const titoloDi = (nome) => documenti.get(nome)?.titolo ?? nome;

export function apriFonte({ documento, righe }) {
  const d = documenti.get(documento);
  if (!d) return;
  const evidenziate = new Set(righe);
  $('#fonte-titolo').textContent = d.titolo;

  const riga = (celle, i) => el('tr', evidenziate.has(i) ? { class: 'evidenziata' } : {}, celle.map((c, n) => {
    // Una riga con meno celle occupa anche le colonne che mancano.
    const manca = colonne - celle.length;
    return el('td', { class: c.length <= 12 ? 'corta' : '', ...(n === celle.length - 1 && manca ? { colspan: String(manca + 1) } : {}) }, c);
  }));
  const colonne = Math.max(...d.righe.map((r) => r.length));
  $('#fonte-corpo').replaceChildren(el('table', { class: d.colonne.length ? 'tabella' : 'foglio' },
    d.colonne.length ? el('thead', {}, el('tr', {}, d.colonne.map((c) => el('th', { scope: 'col' }, c)))) : null,
    el('tbody', {}, d.righe.map(riga))));

  const originale = $('#fonte-originale');
  originale.hidden = !d.indirizzo;
  if (d.indirizzo) originale.href = d.indirizzo;
  $('#fonte').showModal();
  $('#fonte .evidenziata')?.scrollIntoView({ block: 'center' });
}
