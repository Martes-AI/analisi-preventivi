// Usa l'app in un browser vero, come chi guarda il video: trascina i PDF, apre le fonti, accende gli interruttori.
// node prove/pagina.mjs [cartella dove salvare le immagini]

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const immagini = process.argv[2];
if (immagini) await mkdir(immagini, { recursive: true });
const porta = Number(process.env.PORTA) || 8799;
const indirizzo = `http://localhost:${porta}`;
/** L'app che si apre vuota a ogni caricamento. */
const vuota = `http://localhost:${porta + 1}`;
const server = [[porta, 'no'], [porta + 1, 'si']].map(([p, daZero]) => spawn('node', ['strumenti/server.mjs'], {
  // Una chiave finta nell'ambiente: l'agente non deve passarla a Claude, o si pagherebbe a consumo.
  env: { ...process.env, PORT: String(p), DA_ZERO: daZero, CLAUDE_COMANDO: resolve('prove/claude-finto.mjs'), ANTHROPIC_API_KEY: 'finta' },
  stdio: ['ignore', 'pipe', 'inherit'],
}));
await Promise.all(server.map((s) => new Promise((ok) => { s.stdout.once('data', ok); })));
const browser = await chromium.launch();

const PDF = await Promise.all(['A', 'B', 'C'].map(async (l) => {
  const nome = `Preventivo_Fornitore_${l}.pdf`;
  return { nome, dati: (await readFile(`public/documenti/${nome}`)).toString('base64') };
}));

const EXCEL = 'public/documenti/Dati_Concessionario_Aurelia.xlsx';
const ALTRA = 'prove/excel/altra-azienda.xlsx';
const daTrascinare = async (percorso, nome = percorso.split('/').pop()) => ({ nome, dati: (await readFile(percorso)).toString('base64') });

async function apri(scheda = '', opzioni = {}, casa = indirizzo) {
  const contesto = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', ...opzioni });
  const p = await contesto.newPage();
  p.errori = [];
  p.richieste = [];
  p.on('pageerror', (e) => p.errori.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') p.errori.push(m.text()); });
  p.on('request', (r) => p.richieste.push(r));
  await p.goto(`${casa}/${scheda}`);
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

/** Scrive all'agente e aspetta che abbia finito. */
async function chiedi(p, testo) {
  await p.fill('#chat textarea', testo);
  const domande = await p.locator('.persona').count();
  await p.keyboard.press('Enter');
  // Il Claude finto può finire prima del primo controllo: si aspetta la domanda, non lo stato «occupata».
  await p.waitForFunction((n) => document.querySelectorAll('.persona').length > n && !document.querySelector('#chat.occupata'), domande);
}

const foto = (p, nome, altro = {}) => immagini && p.screenshot({ path: `${immagini}/${nome}.png`, ...altro });

const schede = (p) => p.$$eval('.scheda', (s) => s.map((x) => ['h3', '.costo', '.semaforo']
  .map((c) => x.querySelector(c).textContent).join(' | ')));

async function senzaScorrimento(p, dove) {
  const sta = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  assert.ok(sta, `${dove}: la pagina scorre di lato`);
}

/** Nessun campo o menu dei passaggi con il testo tagliato. */
async function nienteTagliato(p, dove) {
  const tagliati = await p.$$eval('#passaggi input, #passaggi select, .scelta-interruttore', (l) => l
    .filter((x) => !x.matches('.scelta-interruttore select') && (x.scrollWidth > x.clientWidth + 1 || x.scrollHeight > x.clientHeight + 1))
    .map((x) => x.value ?? x.textContent));
  assert.deepEqual(tagliati, [], `${dove}: testo tagliato`);
}

const valoriRegole = (p) => p.$$eval('#regole-voci input', (l) => l.map((x) => x.value));

/** Sceglie un Excel dal pannello, come farebbe una persona. */
async function caricaExcel(p, file) {
  await p.click('#dati');
  await p.setInputFiles('#file-dati', file);
}

/** Apre le regole, cambia quelle indicate e salva. */
async function cambiaRegole(p, valori) {
  await p.click('#regole');
  for (const [nome, valore] of Object.entries(valori)) await p.fill(`#regole-voci [name=${nome}]`, valore);
  await p.click('#regole-pannello button[type=submit]');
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
    assert.deepEqual(await p.$$eval('.prezzo .fonte span', (l) => l.map((x) => x.textContent)), ['38.000 €', '41.200 €', '42.500 €']);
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
    assert.deepEqual(await valoriRegole(p), ['20', '5', '50.000', '2.400']);
    await foto(p, 'regole');
    assert.ok(p.richieste.every((r) => r.method() === 'GET'), 'senza usare la chat, la pagina ha mandato qualcosa al server');
    return p;
  },

  async 'accendo gli interruttori uno alla volta'() {
    const p = await apri('calcolatore');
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
    const p = await apri('calcolatore');
    const minuti = '#passaggi tbody tr:last-child td:nth-child(3) input';
    await p.click('#aggiungi');
    assert.equal(await p.textContent('#totale'), '27 h');
    await p.fill(minuti, 'tanto');
    assert.match(await p.textContent('#tempi-errore'), /Scrivi il tempo in ore/);
    assert.equal(await p.getAttribute(minuti, 'aria-invalid'), 'true');
    assert.equal(await p.textContent('#totale'), '27 h', 'un tempo scritto male ha cambiato il totale');
    await p.fill(minuti, '1,5');
    assert.equal(await p.textContent('#totale'), '28 h');
    await p.reload();
    await p.waitForSelector('body[data-pronta]');
    assert.equal(await p.textContent('#totale'), '28 h', 'le modifiche non sono rimaste');
    await p.click('#azzera');
    assert.equal(await p.textContent('#totale'), '26 h 30');
    return p;
  },

  async 'i tempi si scrivono in ore, con i minuti accanto'() {
    const p = await apri('calcolatore');
    const campi = (colonna) => p.$$eval(`#passaggi tbody td:nth-child(${colonna}) input`, (l) => l.map((x) => x.value));
    assert.deepEqual(await campi(3), ['0,5', '0,75', '0,5', '0,75', '8', '16']);
    assert.deepEqual(await campi(4), ['5 min', '5 min', '5 min', '0,25', '3', '0']);
    const riga = '#passaggi tbody tr:first-child';
    const oggi = `${riga} td:nth-child(3)`;
    assert.equal(await p.textContent(`${oggi} small`), '(30 min)');
    assert.equal(await p.textContent(`${riga} td:nth-child(4) small`), '', 'i minuti sono scritti due volte');

    // Ogni forma diventa minuti interi; uscendo dal campo si riscrive nel modo più chiaro.
    for (const [scritto, equivalente, riscritto, totale] of [
      ['2,5', '(150 min)', '2,5', '28 h 30'], ['1.5', '(90 min)', '1,5', '27 h 30'], ['1 h 40', '(100 min)', '1 h 40', '27 h 40'],
      ['90 min', '', '1,5', '27 h 30'], ['10 min', '', '10 min', '26 h 10'], ['0,08', '(5 min)', '5 min', '26 h 05'],
    ]) {
      await p.locator(`${oggi} input`).press('ControlOrMeta+a');
      await p.locator(`${oggi} input`).pressSequentially(scritto);
      assert.equal(await p.textContent(`${oggi} small`), equivalente, scritto);
      assert.equal(await p.textContent('#totale'), totale, scritto);
      await p.locator(`${oggi} input`).press('Tab');
      assert.equal(await p.inputValue(`${oggi} input`), riscritto, scritto);
    }
    for (const male of ['', '1.000', '-1', '1 h 75', '9999']) {
      await p.fill(`${oggi} input`, male);
      assert.equal(await p.getAttribute(`${oggi} input`, 'aria-invalid'), 'true', male);
      assert.match(await p.textContent('#tempi-errore'), /ore/, male);
    }
    await p.fill(`${oggi} input`, '0,5');

    // Il nome dell’interruttore si legge in tabella e segue chi lo rinomina.
    const nome = `${riga} .scelta-interruttore > span`;
    assert.equal(await p.textContent(nome), 'Collega regole e storico');
    await p.selectOption(`${riga} td:nth-child(5) select`, '3');
    assert.equal(await p.textContent(nome), 'Togli la firma sotto i 50.000 euro');
    await p.click('text=Rinomina gli interruttori');
    await p.fill('#nomi-interruttori label:nth-child(3) input', 'Firma digitale');
    assert.equal(await p.textContent(nome), 'Firma digitale');
    await p.selectOption(`${riga} td:nth-child(2) select`, 'attesa');
    assert.equal(await p.getAttribute(`${riga} .scelta-tipo`, 'data-tipo'), 'attesa');
    await p.click('#azzera');
    await foto(p, 'calcolatore-tabella', { fullPage: true });
    await p.setViewportSize({ width: 1100, height: 800 });
    await senzaScorrimento(p, 'calcolatore a 1100');
    await nienteTagliato(p, 'calcolatore a 1100');
    await foto(p, 'calcolatore-1100', { fullPage: true });
    // La larghezza più stretta in cui resta una tabella.
    await p.setViewportSize({ width: 1081, height: 800 });
    await nienteTagliato(p, 'calcolatore a 1081');
    return p;
  },

  async 'un processo salvato in minuti si legge ancora'() {
    const p = await apri('calcolatore');
    await p.evaluate(() => localStorage.setItem('calcolatore-v1', JSON.stringify({
      passaggi: [{ nome: 'Il mio passaggio', tipo: 'attesa', minuti_prima: 100, minuti_dopo: 45, interruttore: 1 }],
      interruttori: ['Uno', 'Due', 'Tre'],
    })));
    await p.reload();
    await p.waitForSelector('body[data-pronta]');
    assert.equal(await p.textContent('#totale'), '1 h 40');
    assert.equal(await p.inputValue('#passaggi td:nth-child(3) input'), '1 h 40');
    assert.equal(await p.inputValue('#passaggi td:nth-child(4) input'), '0,75');
    assert.equal(await p.textContent('.scelta-interruttore > span'), 'Uno');
    return p;
  },

  async 'il tema si sceglie, resta e vince sul sistema'() {
    const p = await apri('calcolatore', { colorScheme: 'dark' });
    const fondo = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const premuto = () => p.$$eval('.tema button', (l) => l.map((b) => b.getAttribute('aria-pressed')));
    const [CHIARO, SCURO] = ['rgb(250, 250, 248)', 'rgb(21, 24, 22)'];
    assert.equal(await fondo(), SCURO, 'senza scelta segue il sistema');
    assert.deepEqual(await premuto(), ['false', 'true']);
    await p.emulateMedia({ colorScheme: 'light' });
    await p.waitForSelector('[data-scegli-tema=chiaro][aria-pressed=true]');
    assert.equal(await fondo(), CHIARO);
    await p.click('[aria-label="Tema scuro"]');
    for (const sistema of ['light', 'dark']) {
      await p.emulateMedia({ colorScheme: sistema });
      await p.reload();
      await p.waitForSelector('body[data-pronta]');
      assert.equal(await fondo(), SCURO, `scuro scelto, sistema ${sistema}`);
    }
    await p.click('[aria-label="Tema chiaro"]');
    await p.reload();
    await p.waitForSelector('body[data-pronta]');
    assert.equal(await fondo(), CHIARO, 'chiaro scelto con il sistema scuro');
    assert.deepEqual(await premuto(), ['true', 'false']);
    // Il tema è già giusto prima che il CSS e il resto della pagina arrivino.
    await p.route('**/stile.css', async (r) => {
      assert.equal(await p.evaluate(() => document.documentElement.dataset.tema), 'chiaro');
      await r.continue();
    });
    await p.reload();
    await p.waitForSelector('body[data-pronta]');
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
    await p.click('nav a[href="/calcolatore"]');
    await senzaScorrimento(p, 'calcolatore');
    await p.reload();
    await p.waitForSelector('body[data-pronta]');
    assert.equal(await p.evaluate(() => scrollY), 0, 'aprendo il link diretto il menu resta nascosto');
    await nienteTagliato(p, 'calcolatore a 360');
    await foto(p, 'telefono-calcolatore', { fullPage: true });
    await p.click('[aria-label="Tema chiaro"]');
    await senzaScorrimento(p, 'calcolatore chiaro a 360');
    await foto(p, 'telefono-calcolatore-chiaro', { fullPage: true });
    return p;
  },

  async 'la chat: passaggi, ordine da approvare e un «e se…»'() {
    const p = await apri();
    assert.equal(await p.textContent('#chat-conto'), 'Claude, con il tuo piano Max');
    await foto(p, 'chat-vuota');
    await caricaTre(p);
    await p.click('#inviti button >> nth=0');
    await p.waitForSelector('.bozza');
    await p.waitForFunction(() => !document.querySelector('#chat.occupata'));
    assert.deepEqual(await p.$$eval('.passi li > :first-child', (l) => l.map((x) => x.textContent)), [
      'Legge i 3 preventivi caricati', 'Apre «Condizioni generali Fornitore A»', 'Calcola il costo vero', 'Prepara la mail d’ordine per Fornitore B',
    ]);
    assert.equal(await p.textContent('.agente'), 'Conviene Fornitore B: 41.200 €.');
    await foto(p, 'chat');
    // Con la chat accanto le schede sono strette: a nessuna larghezza le frecce devono uscire dal margine.
    for (const width of [1081, 1100, 1280, 1440]) {
      await p.setViewportSize({ width, height: 900 });
      const fuori = await p.$$eval('.voci li, .scheda .prezzo', (l) => Math.max(...l.map((li) => li.lastElementChild.getBoundingClientRect().right - li.getBoundingClientRect().right)));
      assert.ok(fuori <= 8.5, `a ${width} px una freccia esce di ${fuori} px`);
    }
    await p.click('.passi button');
    assert.match(await p.textContent('#fonte'), /1\.600 € per ogni codice/);
    await p.keyboard.press('Escape');

    assert.equal(await p.textContent('.bozza .stato'), 'In attesa: responsabile acquisti');
    assert.equal(await p.locator('.bozza >> text=Copia la mail').count(), 0, 'la mail si copia prima di approvare');
    await p.click('.bozza >> text=Approva');
    assert.match(await p.textContent('.bozza .stato'), /^Approvata alle \d\d:\d\d$/);
    assert.equal(await p.locator('.bozza >> text=Copia la mail').count(), 1);

    await chiedi(p, 'E se A ci toglie l’attrezzaggio?');
    assert.equal((await schede(p))[0], 'Fornitore A | 44.400 € | Rosso');
    assert.equal(await p.textContent('.supposta'), 'compreso');
    assert.match(await p.textContent('#dialogo .avviso'), /777 €/, 'un importo inventato va segnalato');
    await foto(p, 'chat-ipotesi');
    await p.click('#dati-veri');
    assert.equal((await schede(p))[0], 'Fornitore A | 46.000 € | Rosso');
    assert.ok(await p.locator('#ipotesi').isHidden());
    return p;
  },

  async 'la chat: i divieti li mette il codice, non il modello'() {
    const p = await apri();
    await caricaTre(p);
    await chiedi(p, 'Occupatene tu');
    await chiedi(p, 'divieti');
    const risposte = (await p.locator('.agente').last().textContent()).split('\n');
    for (const [i, atteso] of [/è rosso/, /12\.345 €/, /nomina Fornitore C/, /Fornitore Z/, /Documento sconosciuto/, /Strumento sconosciuto/, /Chiavi: nessuna/].entries()) {
      assert.match(risposte[i], atteso);
    }
    assert.equal(await p.locator('.bozza').count(), 1);
    return p;
  },

  async 'la chat si ferma e riparte'() {
    const p = await apri('', { viewport: { width: 360, height: 740 } });
    await senzaScorrimento(p, 'chat vuota');
    await caricaTre(p);
    await p.fill('#chat textarea', 'resta appeso');
    await p.keyboard.press('Enter');
    await p.click('#chat .ferma');
    await p.waitForFunction(() => document.querySelector('#dialogo .avviso')?.textContent.startsWith('Fermato'));
    await chiedi(p, 'Occupatene tu');
    assert.equal(await p.locator('.bozza').count(), 1);
    await senzaScorrimento(p, 'chat');
    await foto(p, 'telefono-chat', { fullPage: true });
    return p;
  },

  async 'un altro sito non può usare il mio Claude, e online non c’è'() {
    const manda = (intestazioni, dove = '') => new Promise((ok, no) => {
      const r = request({ port: porta, path: `/api/agente${dove}`, method: 'POST', headers: { 'content-type': 'application/json', ...intestazioni } },
        (x) => { x.resume(); ok(x.statusCode); });
      r.on('error', no);
      r.end('{"testo":"Occupatene tu"}');
    });
    assert.equal(await manda({ origin: 'https://esempio.it' }), 403);
    assert.equal(await manda({}), 403);
    assert.equal(await manda({ host: 'esempio.it', origin: 'http://esempio.it' }), 403);
    assert.equal(await manda({ authorization: 'Bearer a-caso' }, '/mcp'), 401);
    const { default: funzione } = await import('../netlify/functions/server.mjs');
    for (const method of ['GET', 'POST']) {
      const r = await funzione(new Request('https://online.it/api/agente', { method }));
      assert.ok([404, 405].includes(r.status), `online /api/agente risponde ${r.status}`);
    }
  },

  async 'cambio le regole, le salvo e le ritrovo'() {
    const p = await apri();
    await caricaTre(p);
    const semafori = async () => (await schede(p)).map((s) => s.split(' | ')[2]);
    await cambiaRegole(p, { quota_ritardi_percento: '80', soglia_firma_euro: '40.000' });
    assert.ok(await p.locator('#regole-pannello').isHidden());
    assert.deepEqual(await semafori(), ['Giallo', 'Verde', 'Giallo']);
    assert.equal(await p.textContent('#approva'), 'Approva: direzione');
    assert.match(await p.textContent('.nota'), /più del 80% degli ordini in ritardo di oltre 5 giorni\./);
    assert.equal(await p.textContent('#regole'), 'Regole modificate');

    await p.reload();
    await p.waitForSelector('body[data-pronta]');
    await caricaTre(p);
    assert.deepEqual(await semafori(), ['Giallo', 'Verde', 'Giallo'], 'dopo aver ricaricato le regole sono tornate quelle di prima');
    await p.click('#regole');
    assert.deepEqual(await valoriRegole(p), ['80', '5', '40.000', '2.400']);
    await foto(p, 'regole-modificate');

    // Un valore sbagliato, o che non permette il conto, non si salva.
    for (const [nome, valore, atteso] of [
      ['giorni_tolleranza', 'tanti', /Giorni di tolleranza: scrivi un numero intero/], ['giorni_tolleranza', '', /numero intero/],
      ['giorni_tolleranza', '2,5', /numero intero/], ['quota_ritardi_percento', '120', /da 0 a 100/], ['peso_pezzo_grammi', '9.000', /tabella corrieri/],
    ]) {
      const prima = await p.inputValue(`#regole-voci [name=${nome}]`);
      await p.fill(`#regole-voci [name=${nome}]`, valore);
      await p.click('#regole-pannello button[type=submit]');
      assert.match(await p.textContent('#regole-errore'), atteso);
      await p.fill(`#regole-voci [name=${nome}]`, prima);
    }
    await foto(p, 'regole-errore');
    await p.keyboard.press('Escape');
    assert.deepEqual(await semafori(), ['Giallo', 'Verde', 'Giallo']);

    await p.click('#regole');
    await p.click('#regole-partenza');
    assert.deepEqual(await semafori(), ['Rosso', 'Verde', 'Giallo']);
    assert.equal(await p.textContent('#regole'), 'Regole usate');
    assert.equal(await p.evaluate(() => localStorage.getItem('regole-v1')), null);

    // Un peso fuori tabella salvato prima dei preventivi: si apre il modulo e si dice perché.
    await p.reload();
    await p.waitForSelector('body[data-pronta]');
    await cambiaRegole(p, { peso_pezzo_grammi: '9.000' });
    await trascina(p, [PDF[0]]);
    await p.waitForSelector('#modulo[open]');
    assert.match(await p.textContent('#modulo-spiega'), /tabella corrieri non ha un prezzo/);
    assert.equal(await p.inputValue('#modulo [name=totale_euro]'), '38.000');
    return p;
  },

  async 'regole salvate male non bloccano la pagina'() {
    const p = await apri();
    for (const rotte of ['{', '{"quota_ritardi_percento":900}', '[]', '7']) {
      await p.evaluate((r) => localStorage.setItem('regole-v1', r), rotte);
      await p.reload();
      await p.waitForSelector('body[data-pronta]');
      assert.equal(await p.textContent('#regole'), 'Regole usate', rotte);
    }
    return p;
  },

  async 'la chat usa le regole cambiate e supera le bozze vecchie'() {
    const p = await apri();
    await caricaTre(p);
    await chiedi(p, 'Occupatene tu');
    await cambiaRegole(p, { quota_ritardi_percento: '80', soglia_firma_euro: '40.000' });
    assert.match(await p.textContent('.bozza .stato'), /regole sono cambiate/);
    assert.equal(await p.locator('.bozza >> text=Approva').count(), 0, 'si approva ancora un ordine nato con le regole vecchie');
    await foto(p, 'chat-regole');
    await chiedi(p, 'Quali regole usi?');
    const risposta = await p.locator('.agente').last().textContent();
    assert.match(risposta, /80%/);
    assert.match(risposta, /Regole usate adesso: .*80%.*40\.000 €/);
    assert.doesNotMatch(risposta, /Fornitore A è rosso/, 'con le regole nuove A non è più rosso');
    assert.match(await p.locator('.bozza .stato').last().textContent(), /In attesa: direzione/);

    await p.fill('#chat textarea', 'resta appeso');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#chat.occupata');
    await cambiaRegole(p, { giorni_tolleranza: '1' });
    assert.match(await p.textContent('#regole-errore'), /sta lavorando/);
    return p;
  },

  async 'carico il mio Excel, lo ritrovo e torno all’esempio'() {
    const p = await apri();
    await p.click('#dati');
    assert.match(await p.textContent('#dati-adesso'), /dati di esempio di Concessionario Aurelia/);
    assert.ok(await p.locator('#dati-esempio').isHidden());
    await foto(p, 'dati');
    const scarica = p.waitForEvent('download');
    await p.click('text=Scarica l’Excel di esempio');
    assert.equal((await scarica).suggestedFilename(), 'Dati_Concessionario_Aurelia.xlsx');
    await p.setInputFiles('#file-dati', await (await scarica).path().then(async (f) => ({ name: 'Dati_Concessionario_Aurelia.xlsx', mimeType: '', buffer: await readFile(f) })));
    await p.waitForSelector('#dati-in-uso:visible');
    assert.equal(await p.textContent('#dati-in-uso'), 'Dati da Dati_Concessionario_Aurelia.xlsx: 3 fornitori, 9 consegne, 9 tariffe');
    assert.equal(await p.textContent('#avvisi'), '');
    await caricaTre(p);
    const attese = ['Fornitore A | 46.000 € | Rosso', 'Fornitore B | 41.200 € | Verde', 'Fornitore C | 42.500 € | Giallo'];
    assert.deepEqual(await schede(p), attese);
    await foto(p, 'dati-caricati');
    // La fonte dell'attrezzaggio adesso è la riga dell'Excel.
    await p.locator('.scheda.rosso .voci .fonte').nth(1).click();
    assert.equal(await p.textContent('#fonte-titolo'), 'Fornitori');
    assert.match(await p.textContent('#fonte .evidenziata'), /Fornitore A.*Franco fabbrica.*1\.600 €/);
    await p.keyboard.press('Escape');

    await caricaExcel(p, ALTRA);
    await p.waitForFunction(() => document.querySelectorAll('.scheda').length === 1);
    assert.deepEqual(await schede(p), ['Fornitore A | 42.600 € | Rosso']);
    const avvisi = await p.textContent('#avvisi');
    for (const atteso of [/Officina Sud/, /non contati nello storico: 1/, /Ho tolto Fornitore B/, /Ho tolto Fornitore C/]) assert.match(avvisi, atteso);
    await foto(p, 'dati-altra-azienda');
    await p.reload();
    await p.waitForSelector('body[data-pronta]');
    assert.match(await p.textContent('#dati-in-uso'), /altra-azienda\.xlsx: 2 fornitori, 3 consegne, 1 tariffa/);

    await p.click('#dati');
    await p.click('#dati-esempio');
    assert.ok(await p.locator('#dati-in-uso').isHidden());
    assert.equal(await p.evaluate(() => localStorage.getItem('dati-v1')), null);
    await caricaTre(p);
    assert.deepEqual(await schede(p), attese);
    await p.locator('.scheda.rosso .voci .fonte').nth(1).click();
    assert.match(await p.textContent('#fonte-titolo'), /Condizioni generali Fornitore A/);
    assert.ok(p.richieste.every((r) => r.method() === 'GET'), 'caricando i dati la pagina ha mandato qualcosa al server');
    return p;
  },

  async 'trascino insieme Excel e preventivi'() {
    const p = await apri();
    await trascina(p, [...PDF, await daTrascinare(EXCEL)]);
    await p.waitForFunction(() => document.querySelectorAll('.scheda').length === 3);
    assert.match(await p.textContent('#dati-in-uso'), /3 fornitori/);
    // Di un fornitore che non è nell'Excel si apre il modulo.
    const altro = await apri();
    await trascina(altro, [PDF[1], await daTrascinare(ALTRA)]);
    await altro.waitForSelector('#modulo[open]');
    assert.match(await altro.textContent('#modulo-spiega'), /oppure carica i tuoi dati/);
    assert.deepEqual(altro.errori, []);
    return p;
  },

  async 'un Excel da correggere dice foglio e riga, e non cambia niente'() {
    const p = await apri();
    await caricaTre(p);
    const prima = await schede(p);
    await trascina(p, [await daTrascinare('prove/excel/da-correggere.xlsx')]);
    await p.waitForSelector('#dati-pannello[open]');
    assert.match(await p.textContent('#dati-errore'), /Consegne, riga 2, Consegna effettiva: scrivi una data/);
    await foto(p, 'dati-errore');
    for (const [nome, atteso] of [['dati.csv', /Excel \.xlsx/], ['rotto.xlsx', /Non riesco a leggere/]]) {
      await p.setInputFiles('#file-dati', { name: nome, mimeType: '', buffer: Buffer.from('ciao') });
      await p.waitForFunction((n) => document.querySelector('#dati-errore').textContent.startsWith(n), nome);
      assert.match(await p.textContent('#dati-errore'), atteso);
    }
    await p.keyboard.press('Escape');
    assert.deepEqual(await schede(p), prima);
    assert.ok(await p.locator('#dati-in-uso').isHidden());
    return p;
  },

  async 'a mano, di un fornitore conosciuto bastano prezzo, consegna e pezzi'() {
    const p = await apri();
    await p.click('#a-mano');
    assert.ok(await p.locator('#modulo [name=quantita]').isHidden());
    await p.fill('#modulo [name=fornitore]', 'fornitore a');
    assert.ok(await p.locator('#modulo [name=trasporto_euro]').isHidden());
    await p.fill('#modulo [name=totale_euro]', '38.000');
    await p.fill('#modulo [name=consegna_giorni]', '15');
    await p.click('#modulo button[type=submit]');
    assert.match(await p.textContent('#modulo-errore'), /Pezzi: scrivi un numero/);
    await p.fill('#modulo [name=quantita]', '1000');
    await foto(p, 'modulo-conosciuto');
    await p.click('#modulo button[type=submit]');
    assert.deepEqual(await schede(p), ['Fornitore A | 46.000 € | Rosso']);
    // Il PDF dello stesso fornitore prende il suo posto.
    await caricaTre(p);
    assert.equal(await p.locator('.scheda.rosso .fonte').count(), 4);
    // Chi vuole scrive tutto da sé.
    await p.click('#a-mano');
    await p.fill('#modulo [name=fornitore]', 'Fornitore A');
    await p.click('#scrivi-tutto');
    assert.ok(await p.locator('#modulo [name=quantita]').isHidden());
    await p.fill('#modulo [name=totale_euro]', '38.000');
    await p.fill('#modulo [name=consegna_giorni]', '15');
    await p.click('#modulo button[type=submit]');
    assert.equal((await schede(p))[0], 'Fornitore A | 38.000 € | Verde');
    return p;
  },

  async 'dati salvati male non bloccano la pagina'() {
    const p = await apri();
    for (const rotti of ['{', '7', '{"file":"x","tabelle":{}}', '{"file":"x","tabelle":{"fornitori":[],"consegne":[],"corrieri":[]}}']) {
      await p.evaluate((r) => localStorage.setItem('dati-v1', r), rotti);
      await p.reload();
      await p.waitForSelector('body[data-pronta]');
      assert.equal(await p.textContent('#dati'), 'Carica i tuoi dati', rotti);
    }
    return p;
  },

  async 'la chat usa i dati caricati'() {
    const p = await apri();
    await caricaTre(p);
    await chiedi(p, 'Occupatene tu');
    await caricaExcel(p, ALTRA);
    await p.waitForSelector('#dati-in-uso:visible');
    assert.match(await p.textContent('.bozza .stato'), /i dati sono cambiati/);
    await chiedi(p, 'Quali dati usi?');
    const risposta = await p.locator('.agente').last().textContent();
    assert.match(risposta, /dati della persona, dal file altra-azienda\.xlsx/);
    assert.match(risposta, /Fornitore A \| Torino \| Franco fabbrica \| 2\.000 €/);
    assert.match(risposta, /NO: Documento sconosciuto/, 'con i dati della persona si aprono ancora le condizioni di esempio');
    assert.match(risposta, /costo vero 42\.600 €/);
    assert.match(risposta, /attrezzaggio: 2\.000 € \(fonte: Fornitori\)/);
    await p.fill('#chat textarea', 'resta appeso');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#chat.occupata');
    await caricaExcel(p, EXCEL);
    await p.waitForFunction(() => document.querySelector('#dati-errore').textContent.includes('sta lavorando'));
    return p;
  },

  async 'i due modi per usarla con Claude'() {
    const p = await apri();
    await p.click('.claude summary');
    // In locale l'indirizzo per i connettori è quello online: Claude non raggiunge localhost.
    assert.equal(await p.textContent('#indirizzo'), 'https://analisi-preventivi.netlify.app/mcp');
    assert.match(await p.textContent('#modo-qui'), /stai usando adesso/);
    await foto(p, 'due-modi', { fullPage: true });
    await p.setViewportSize({ width: 360, height: 740 });
    await senzaScorrimento(p, 'due modi al telefono');
    await foto(p, 'telefono-due-modi', { fullPage: true });
    await p.click('#regole');
    await senzaScorrimento(p, 'regole al telefono');
    await foto(p, 'telefono-regole');
    await p.keyboard.press('Escape');
    await p.click('#dati');
    await senzaScorrimento(p, 'dati al telefono');
    await foto(p, 'telefono-dati');
    const o = await apri('', { colorScheme: 'dark' }, `http://online.localhost:${porta}`);
    await o.click('.claude summary');
    assert.match(await o.textContent('#modo-qui'), /Collega il tuo Claude/);
    await foto(o, 'due-modi-online', { fullPage: true });
    return o;
  },

  async 'il calcolatore ha il suo indirizzo e i preventivi restano'() {
    const p = await apri();
    await caricaTre(p);
    await p.click('nav a[href="/calcolatore"]');
    assert.equal(new URL(p.url()).pathname, '/calcolatore');
    assert.match(await p.title(), /Calcolatore/);
    assert.ok(await p.locator('#analisi').isHidden());
    await p.goBack();
    assert.equal(await p.locator('.scheda:visible').count(), 3, 'tornando indietro i preventivi sono spariti');
    await p.goto(`${indirizzo}/#calcolatore`);
    await p.reload();
    await p.waitForSelector('body[data-pronta]');
    assert.equal(new URL(p.url()).pathname, '/calcolatore', 'un vecchio link con # non funziona più');
    assert.equal(await p.textContent('#totale'), '26 h 30');
    return p;
  },

  async 'online si chiede di collegare il proprio Claude e non parte niente'() {
    // Un nome diverso da localhost: per la pagina è come essere online.
    const p = await apri('', {}, `http://online.localhost:${porta}`);
    await caricaTre(p);
    assert.ok(await p.locator('#collega').isVisible());
    assert.ok(await p.locator('#chat').isHidden());
    assert.ok(p.richieste.every((r) => !r.url().includes('/api/agente')));
    await foto(p, 'online');
    await p.setViewportSize({ width: 360, height: 740 });
    await senzaScorrimento(p, 'online al telefono');
    return p;
  },

  async 'da zero: si apre vuota, aspetta i dati e alla riapertura è di nuovo vuota'() {
    const p = await apri('', {}, vuota);
    const eVuota = async () => {
      assert.equal(await p.locator('.scheda').count(), 0);
      assert.equal(await p.textContent('#dati-in-uso'), 'Nessun dato dell’azienda caricato');
      assert.equal(await p.textContent('#dati-adesso'), 'Non c’è ancora nessun dato.');
      assert.equal(await p.textContent('#regole'), 'Regole usate');
      assert.equal(await p.textContent('#avvisi'), '');
    };
    // Quello che c'era già salvato nel browser non si usa e non si cancella.
    await p.evaluate(() => { localStorage.setItem('dati-v1', '7'); localStorage.setItem('regole-v1', '{"quota_ritardi_percento":60}'); });
    await p.reload();
    await p.waitForSelector('body[data-pronta]');
    await eVuota();
    await foto(p, 'da-zero');

    // Senza dati l'agente non trova quelli di esempio.
    await chiedi(p, 'Quali dati usi?');
    assert.match(await p.locator('.agente').last().textContent(), /Mancano i dati dell’azienda/);

    // Prima i preventivi: aspettano. Lo stesso file due volte conta una volta.
    await trascina(p, PDF);
    await p.waitForFunction(() => document.querySelector('#avvisi').textContent.startsWith('3 preventivi pronti'));
    await trascina(p, [PDF[0]]);
    await p.waitForFunction(() => document.querySelector('#avvisi').textContent.startsWith('3 preventivi pronti'));
    assert.equal(await p.locator('.scheda').count(), 0);
    await foto(p, 'da-zero-in-attesa');
    // Un Excel sbagliato non li fa perdere.
    await trascina(p, [await daTrascinare('prove/excel/da-correggere.xlsx')]);
    await p.waitForSelector('#dati-pannello[open]');
    await p.setInputFiles('#file-dati', EXCEL);
    await p.waitForFunction(() => document.querySelectorAll('.scheda').length === 3);
    assert.deepEqual(await schede(p), ['Fornitore A | 46.000 € | Rosso', 'Fornitore B | 41.200 € | Verde', 'Fornitore C | 42.500 € | Giallo']);
    assert.match(await p.textContent('#dati-in-uso'), /^Dati da Dati_Concessionario_Aurelia\.xlsx/);
    assert.equal(await p.textContent('#avvisi'), '');
    await p.click('#dati');
    assert.ok(await p.locator('#dati-esempio').isHidden());
    assert.match(await p.textContent('#dati-pannello'), /Valgono finché tieni aperta la pagina/);
    await p.keyboard.press('Escape');
    await p.click('#regole');
    await p.fill('[name=quota_ritardi_percento]', '90');
    await p.click('#regole-pannello button[type=submit]');
    assert.equal(await p.textContent('#regole'), 'Regole modificate');

    await p.reload();
    await p.waitForSelector('body[data-pronta]');
    await eVuota();
    assert.equal(await p.evaluate(() => localStorage.getItem('dati-v1')), '7');
    // Prima l'Excel, poi i preventivi.
    await p.setInputFiles('#file-dati', EXCEL);
    await p.waitForFunction(() => document.querySelector('#dati-in-uso').textContent.startsWith('Dati da'));
    await caricaTre(p);
    // A mano, senza dati, si scrive tutto: i fornitori di esempio non sono conosciuti.
    await p.reload();
    await p.waitForSelector('body[data-pronta]');
    await p.click('#a-mano');
    await p.fill('#modulo [name=fornitore]', 'Fornitore A');
    assert.ok(await p.locator('#modulo [name=trasporto_euro]').isVisible());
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
    await p?.context().close(); // libera la chat rimasta aperta
    console.log('ok    ', nome);
  } catch (e) {
    falliti += 1;
    console.log('ERRORE', nome, '\n', e.message);
  }
}));
await browser.close();
for (const s of server) s.kill();
process.exit(falliti ? 1 : 0);
