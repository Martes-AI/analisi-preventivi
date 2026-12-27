// Usa l'app in un browser vero, come chi guarda il video: trascina i PDF, apre le fonti, accende gli interruttori.
// node prove/pagina.mjs [cartella dove salvare le immagini]

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const immagini = process.argv[2];
if (immagini) await mkdir(immagini, { recursive: true });
const porta = 8799;
const indirizzo = `http://localhost:${porta}`;
const server = spawn('node', ['strumenti/server.mjs'], {
  env: { ...process.env, PORT: String(porta) },
  stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((ok) => { server.stdout.once('data', ok); });
const browser = await chromium.launch();

const PDF = await Promise.all(['A', 'B', 'C'].map(async (l) => {
  const nome = `Preventivo_Fornitore_${l}.pdf`;
  return { nome, dati: (await readFile(`public/documenti/${nome}`)).toString('base64') };
}));

async function apri(scheda = '', opzioni = {}) {
  const contesto = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', ...opzioni });
  const p = await contesto.newPage();
  p.errori = [];
  p.richieste = [];
  p.on('pageerror', (e) => p.errori.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') p.errori.push(m.text()); });
  p.on('request', (r) => p.richieste.push(r));
  await p.goto(`${indirizzo}/${scheda}`);
  await p.waitForSelector('body[data-pronta]');
  return p;
}

const trascina = (p, file) => p.evaluate((lista) => {
  const dt = new DataTransfer();
  for (const f of lista) {
    const byte = Uint8Array.from(atob(f.dati), (c) => c.charCodeAt(0));
    dt.items.add(new File([byte], f.nome, { type: 'application/pdf' }));
  }
  const evento = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true });
  document.querySelector('#zona').dispatchEvent(evento);
}, file);

/** I tre preventivi della puntata, trascinati nella pagina. */
async function caricaTre(p) {
  await trascina(p, PDF);
  await p.waitForFunction(() => document.querySelectorAll('.scheda').length === 3);
}

const foto = (p, nome, altro = {}) => immagini && p.screenshot({ path: `${immagini}/${nome}.png`, ...altro });

const schede = (p) => p.$$eval('.scheda', (s) => s.map((x) => ['h3', '.costo', '.semaforo']
  .map((c) => x.querySelector(c).textContent).join(' | ')));

async function senzaScorrimento(p, dove) {
  const sta = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  assert.ok(sta, `${dove}: la pagina scorre di lato`);
}

const prove = {
  async 'trascino i tre PDF: costo vero, semaforo e fonti'() {
    const p = await apri();
    await foto(p, 'analisi-vuota');
    await caricaTre(p);
    assert.deepEqual(await schede(p), [
      'Fornitore A | 46.000 € | Rosso',
      'Fornitore B | 41.200 € | Verde',
      'Fornitore C | 42.500 € | Giallo',
    ]);
    assert.equal(await p.textContent('#sintesi'), 'Conviene Fornitore B: 4.800 € in meno di Fornitore A');
    assert.match(await p.textContent('#approva'), /responsabile acquisti/);
    assert.match(await p.textContent('.scheda.rosso .consegna'), /15 → 23 giorni/);
    await foto(p, 'analisi');
    const fonti = await p.$$('.fonte');
    assert.equal(fonti.length, 12);
    for (const [i, f] of fonti.entries()) {
      await f.click();
      assert.ok(await p.locator('#fonte .evidenziata').count(), `fonte ${i}: nessuna riga evidenziata`);
      if (i === 0) assert.match(await p.textContent('#fonte .evidenziata'), /38\.000,00 €/);
      if (i === 2) {
        assert.match(await p.textContent('#fonte'), /1\.600 € per ogni codice/);
        await foto(p, 'fonte');
      }
      if (i === 3) {
        assert.equal(await p.locator('#fonte .evidenziata').count(), 4);
        await foto(p, 'storico');
      }
      await p.keyboard.press('Escape');
    }
    await p.click('#regole');
    assert.match(await p.textContent('#fonte'), /50\.000 €/);
    await foto(p, 'regole');
    assert.ok(p.richieste.every((r) => r.method() === 'GET'), 'la pagina ha mandato qualcosa al server');
    return p;
  },

  async 'accendo gli interruttori uno alla volta'() {
    const p = await apri('#calcolatore');
    const totale = () => p.textContent('#totale');
    assert.equal(await totale(), '26 h 30');
    await foto(p, 'calcolatore');
    for (const [i, atteso] of [[0, '25 h 50'], [1, '19 h 30'], [2, '3 h 30']]) {
      await p.locator('.interruttore').nth(i).click();
      assert.equal(await totale(), atteso);
      if (i === 0) assert.equal(await p.textContent('#riduzione'), '−2,5%');
    }
    assert.equal(await p.textContent('#riduzione'), '−86,8%');
    assert.equal(await p.textContent('#tolte'), 'Tolte 2 h di lavoro e 21 h di attesa');
    await foto(p, 'calcolatore-acceso', { fullPage: true });
    return p;
  },

  async 'uso il calcolatore con un processo mio'() {
    const p = await apri('#calcolatore');
    const minuti = '#passaggi tbody tr:last-child td:nth-child(3) input';
    await p.click('#aggiungi');
    assert.equal(await p.textContent('#totale'), '27 h');
    await p.fill(minuti, 'tanto');
    assert.match(await p.textContent('#tempi-errore'), /numero intero/);
    await p.fill(minuti, '90');
    assert.equal(await p.textContent('#totale'), '28 h');
    await p.reload();
    await p.waitForSelector('body[data-pronta]');
    assert.equal(await p.textContent('#totale'), '28 h', 'le modifiche non sono rimaste');
    await p.click('#azzera');
    assert.equal(await p.textContent('#totale'), '26 h 30');
    return p;
  },

  async 'scrivo a mano un fornitore nuovo'() {
    const p = await apri();
    await caricaTre(p);
    await p.click('#a-mano');
    await p.click('#modulo button[type=submit]');
    assert.match(await p.textContent('#modulo-errore'), /Fornitore|scrivi un numero/);
    const campi = {
      fornitore: 'Fornitore D', totale_euro: '39.000', consegna_giorni: '20', ordini: '10',
      in_ritardo: '4', giorni_medi_ritardo: '8', urgenze_totali_euro: '24.000',
    };
    for (const [nome, valore] of Object.entries(campi)) await p.fill(`#modulo [name=${nome}]`, valore);
    await foto(p, 'modulo');
    await p.click('#modulo button[type=submit]');
    assert.equal((await schede(p))[3], 'Fornitore D | 41.400 € | Rosso');
    await p.locator('.scheda').nth(1).locator('.togli').click();
    assert.equal(await p.textContent('.scheda.verde h3'), 'Fornitore C');
    return p;
  },

  async 'un file che non è un preventivo apre il modulo'() {
    const p = await apri();
    const condizioni = await readFile('public/documenti/Condizioni_generali_Fornitore_A.pdf');
    const file = [
      { nome: 'a-caso.pdf', dati: btoa('ciao') },
      { nome: 'condizioni.pdf', dati: condizioni.toString('base64') },
    ];
    for (const f of file) {
      await trascina(p, [f]);
      await p.waitForSelector('#modulo[open]');
      assert.match(await p.textContent('#modulo-spiega'), new RegExp(f.nome));
      assert.equal(await p.inputValue('#modulo [name=totale_euro]'), '');
      await p.keyboard.press('Escape');
    }
    assert.equal(await p.locator('.scheda').count(), 0);
    return p;
  },

  async 'telefono da 360 px e tema scuro'() {
    const p = await apri('', { viewport: { width: 360, height: 740 }, colorScheme: 'dark' });
    await senzaScorrimento(p, 'apertura');
    await caricaTre(p);
    await senzaScorrimento(p, 'schede');
    await foto(p, 'telefono-analisi', { fullPage: true });
    await p.click('nav a[href="#calcolatore"]');
    await senzaScorrimento(p, 'calcolatore');
    await p.reload();
    await p.waitForSelector('body[data-pronta]');
    assert.equal(await p.evaluate(() => scrollY), 0, 'aprendo il link diretto il menu resta nascosto');
    await foto(p, 'telefono-calcolatore', { fullPage: true });
    return p;
  },

  async 'il motore non può usare rete e file'() {
    const motore = await WebAssembly.compile(await readFile('public/motore.wasm'));
    assert.deepEqual(WebAssembly.Module.imports(motore), []);
  },

  async 'il server MCP risponde via HTTP'() {
    const manda = (corpo) => fetch(`${indirizzo}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
    });
    const chiamata = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'confronta_preventivi' } };
    const r = await (await manda(chiamata)).json();
    assert.equal(r.result.structuredContent.consigliato, 'Fornitore B');
    assert.equal((await manda({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
    assert.equal((await fetch(`${indirizzo}/mcp`)).status, 405);
    assert.equal((await manda('x'.repeat(70_000))).status, 413);
    assert.equal((await (await fetch(`${indirizzo}/api/salute`)).json()).stato, 'ok');
  },
};

let falliti = 0;
await Promise.all(Object.entries(prove).map(async ([nome, prova]) => {
  try {
    const p = await prova();
    assert.deepEqual(p?.errori ?? [], []);
    console.log('ok    ', nome);
  } catch (e) {
    falliti += 1;
    console.log('ERRORE', nome, '\n', e.message);
  }
}));
await browser.close();
server.kill();
process.exit(falliti ? 1 : 0);
