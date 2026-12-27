// Due indirizzi, un solo file: «/» è l'analisi, «/calcolatore» il calcolatore.
// Passando dall'uno all'altro la pagina non si ricarica, così i preventivi caricati restano.

import { $ } from './dom.js';

const PAGINE = {
  '/': { sezione: 'analisi', titolo: document.title },
  '/calcolatore': { sezione: 'calcolatore', titolo: 'Calcolatore del collo di bottiglia: dove sparisce il tempo' },
};

const qui = () => (location.pathname.replace(/\/+$/, '') === '/calcolatore' ? '/calcolatore' : '/');

function mostra() {
  const attiva = qui();
  for (const [indirizzo, { sezione, titolo }] of Object.entries(PAGINE)) {
    $(`#${sezione}`).hidden = indirizzo !== attiva;
    $(`nav a[href="${indirizzo}"]`).toggleAttribute('aria-current', indirizzo === attiva);
    if (indirizzo === attiva) document.title = titolo;
  }
  document.documentElement.dataset.pagina = PAGINE[attiva].sezione;
  scrollTo(0, 0);
}

export function vai(indirizzo) {
  if (qui() !== indirizzo) history.pushState(null, '', indirizzo);
  mostra();
}

export function preparaPagine() {
  // I vecchi link con # portano al posto giusto.
  if (location.hash === '#calcolatore') history.replaceState(null, '', '/calcolatore');
  if (location.hash === '#analisi') history.replaceState(null, '', '/');
  for (const a of document.querySelectorAll('a[href="/"], a[href="/calcolatore"]')) {
    a.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // in una scheda nuova si apre come sempre
      e.preventDefault();
      vai(a.getAttribute('href'));
    });
  }
  addEventListener('popstate', mostra);
  mostra();
}
