import { preparaAnalisi } from './analisi.js';
import { preparaCalcolatore } from './calcolatore.js';
import { preparaChat } from './chat.js';
import { $, DA_ZERO, IN_CASA } from './dom.js';
import { creaMotore } from './motore.js';
import { preparaPagine } from './pagine.js';

for (const dialogo of document.querySelectorAll('dialog')) {
  dialogo.addEventListener('click', (e) => {
    if (e.target === dialogo || e.target.closest('[data-chiudi]')) dialogo.close();
  });
}

if (DA_ZERO) {
  for (const n of document.querySelectorAll('[data-salvataggio]')) n.textContent = 'Valgono finché tieni aperta la pagina.';
}

// Claude si collega da internet: localhost non lo raggiunge, quindi anche in locale si dà l'indirizzo online.
const indirizzo = `${IN_CASA ? 'https://analisi-preventivi.netlify.app' : location.origin}/mcp`;
$('#modo-qui').textContent = IN_CASA
  ? 'È il modo che stai usando adesso.'
  : 'I passaggi sono nel riquadro «Collega il tuo Claude» di questa pagina.';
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

preparaPagine();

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
