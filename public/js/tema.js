// Tema chiaro o scuro, scelto con le due icone in testata. Senza scelta segue il sistema.
// Non è un modulo e sta in testa, prima del CSS: così la pagina non lampeggia con il tema sbagliato.
(() => {
  const CHIAVE = 'tema';
  const TEMI = ['chiaro', 'scuro'];
  const radice = document.documentElement;
  // Anche la sezione giusta si decide qui: aprendo /calcolatore non si vede prima l'altra.
  if (/^\/calcolatore\/?$/.test(location.pathname)) radice.dataset.pagina = 'calcolatore';
  const sistema = matchMedia('(prefers-color-scheme: dark)');
  try {
    const salvato = localStorage.getItem(CHIAVE);
    if (TEMI.includes(salvato)) radice.dataset.tema = salvato;
  } catch { /* archivio bloccato: si segue il sistema */ }

  addEventListener('DOMContentLoaded', () => {
    const bottoni = document.querySelectorAll('[data-scegli-tema]');
    const segna = () => {
      const attivo = radice.dataset.tema ?? TEMI[Number(sistema.matches)];
      for (const b of bottoni) b.setAttribute('aria-pressed', String(b.dataset.scegliTema === attivo));
    };
    for (const b of bottoni) {
      b.addEventListener('click', () => {
        radice.dataset.tema = b.dataset.scegliTema;
        try { localStorage.setItem(CHIAVE, b.dataset.scegliTema); } catch { /* vale finché la pagina resta aperta */ }
        segna();
      });
    }
    sistema.addEventListener('change', segna);
    segna();
  });
})();
