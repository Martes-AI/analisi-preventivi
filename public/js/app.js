import { preparaAnalisi } from './analisi.js';
import { preparaCalcolatore } from './calcolatore.js';
import { preparaChat } from './chat.js';
import { $ } from './dom.js';
import { creaMotore } from './motore.js';

const SCHEDE = ['analisi', 'calcolatore'];

function mostraScheda() {
  const attiva = SCHEDE.includes(location.hash.slice(1)) ? location.hash.slice(1) : SCHEDE[0];
  for (const nome of SCHEDE) {
    $(`#${nome}`).hidden = nome !== attiva;
    $(`nav a[href="#${nome}"]`).toggleAttribute('aria-current', nome === attiva);
  }
  scrollTo(0, 0);
}

for (const dialogo of document.querySelectorAll('dialog')) {
  dialogo.addEventListener('click', (e) => {
    if (e.target === dialogo || e.target.closest('[data-chiudi]')) dialogo.close();
  });
}

const indirizzo = `${location.origin}/mcp`;
for (const c of document.querySelectorAll('[data-comando]')) c.textContent = c.dataset.comando.replace('INDIRIZZO', indirizzo);
for (const b of document.querySelectorAll('[data-copia]')) {
  b.addEventListener('click', async () => {
    const prima = b.textContent;
    try {
      await navigator.clipboard.writeText($(b.dataset.copia).textContent);
      b.textContent = 'Copiato';
    } catch {
      b.textContent = 'Copialo a mano';
    }
    setTimeout(() => { b.textContent = prima; }, 1600);
  });
}

addEventListener('hashchange', mostraScheda);
mostraScheda();

try {
  const wasm = await fetch('/motore.wasm');
  if (!wasm.ok) throw new Error(`motore.wasm: ${wasm.status}`);
  const chiedi = creaMotore(await WebAssembly.compile(await wasm.arrayBuffer()));
  const demo = chiedi({ op: 'demo' });
  preparaAnalisi(chiedi, demo);
  preparaCalcolatore(chiedi, demo);
  await preparaChat().catch(console.error); // senza chat, il resto funziona lo stesso
  document.body.dataset.pronta = '';
} catch (errore) {
  console.error(errore);
  $('#guasto').hidden = false;
}
