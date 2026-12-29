// Rifà le immagini del README usando l'app vera. Serve ffmpeg.
// node strumenti/immagini-readme.mjs         tutto tranne la chat
// node strumenti/immagini-readme.mjs chat    solo la chat, con il Claude di questo computer

import { execFileSync, spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const porta = Number(process.env.PORTA) || 8798;
const indirizzo = `http://localhost:${porta}`;
const uscita = 'immagini';
const soloChat = process.argv[2] === 'chat';
await mkdir(uscita, { recursive: true });
const server = spawn('node', ['strumenti/server.mjs'], { env: { ...process.env, PORT: String(porta), CHAT: soloChat ? 'si' : 'no', DA_ZERO: 'no' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok) => { server.stdout.once('data', ok); });
const browser = await chromium.launch();

const PDF = await Promise.all(['A', 'B', 'C'].map(async (l) => {
  const nome = `Preventivo_Fornitore_${l}.pdf`;
  return { nome, dati: (await readFile(`public/documenti/${nome}`)).toString('base64') };
}));

/** Una pagina con un puntatore disegnato, che si può fotografare un fotogramma alla volta. */
async function scena(scheda, altezza, larghezza = 1240) {
  const p = await browser.newPage({ viewport: { width: larghezza, height: altezza }, colorScheme: 'light' });
  await p.goto(`${indirizzo}/${scheda}`);
  await p.waitForSelector('body[data-pronta]');
  await p.evaluate(() => document.fonts.ready);
  await p.evaluate(() => {
    const crea = (nome, attributi) => {
      const n = document.createElementNS('http://www.w3.org/2000/svg', nome);
      for (const [k, v] of Object.entries(attributi)) n.setAttribute(k, v);
      return n;
    };
    const guscio = document.createElement('div');
    guscio.id = 'puntatore';
    guscio.popover = 'manual';
    Object.assign(guscio.style, { position: 'fixed', inset: 'auto', margin: '0', padding: '0', border: '0', background: 'none', overflow: 'visible', pointerEvents: 'none', left: '0', top: '0' });
    const svg = crea('svg', { width: 28, height: 28, viewBox: '0 0 28 28' });
    svg.append(crea('path', { d: 'M5 3v19l5-4.6 3.2 7.2 3.4-1.5-3.2-7.1H20z', fill: '#0e100f', stroke: '#fff', 'stroke-width': 1.6 }));
    guscio.append(svg);
    document.body.append(guscio);
    guscio.showPopover();
  });
  const cartella = await mkdtemp(join(tmpdir(), 'readme-'));
  const fotogrammi = [];
  let qui = [620, altezza - 40];

  const s = {
    p,
    async scatta(ms) {
      const file = join(cartella, `${String(fotogrammi.length).padStart(4, '0')}.png`);
      await p.screenshot({ path: file });
      fotogrammi.push([file, ms]);
    },
    /** In primo piano anche sopra le finestre aperte dopo di lui. */
    inCima: () => p.evaluate(() => { const g = document.querySelector('#puntatore'); g.hidePopover(); g.showPopover(); }),
    async vai([x, y], passi = 9) {
      const [da, db] = qui;
      for (let i = 1; i <= passi; i += 1) {
        const t = i / passi;
        const e = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
        qui = [da + (x - da) * e, db + (y - db) * e];
        await p.evaluate(([a, b]) => { document.querySelector('#puntatore').style.transform = `translate(${a - 5}px, ${b - 3}px)`; }, qui);
        await s.scatta(40);
      }
    },
    async centro(selettore, numero = 0) {
      const r = await p.locator(selettore).nth(numero).boundingBox();
      return [r.x + r.width / 2, r.y + r.height / 2];
    },
    async clicca(selettore, numero = 0) {
      await s.vai(await s.centro(selettore, numero));
      await s.scatta(160);
      await p.locator(selettore).nth(numero).click();
      await s.inCima();
    },
    /** Fotografa le transizioni in corso a tempi fissi, così il risultato è sempre uguale. */
    async transizione(durata, passo = 50) {
      for (let t = passo; t < durata; t += passo) {
        await p.evaluate((ora) => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = ora; } }, t);
        await s.scatta(passo);
      }
      await p.evaluate(() => { for (const a of document.getAnimations()) a.finish(); });
    },
    /** Una lettera alla volta, come chi scrive. */
    async scrivi(selettore, testo) {
      await s.clicca(selettore);
      for (let i = 2; i < testo.length + 2; i += 2) {
        await p.fill(selettore, testo.slice(0, i));
        await s.scatta(70);
      }
    },
    /** Manda la domanda e riprende la risposta con i suoi tempi veri. */
    async chiedi(testo) {
      await s.scrivi('#chat textarea', testo);
      await s.scatta(400);
      await p.keyboard.press('Enter');
      await p.waitForSelector('#chat.occupata');
      const scadenza = Date.now() + 120_000;
      while (await p.locator('#chat.occupata').count()) {
        if (Date.now() > scadenza) throw new Error('L’agente non ha finito in due minuti');
        const inizio = Date.now();
        await p.waitForTimeout(250);
        await s.scatta(0);
        fotogrammi.at(-1)[1] = Date.now() - inizio;
      }
      // Il campo torna attivo a fine risposta: senza il bordo la chat si legge meglio.
      await p.evaluate(() => document.activeElement.blur());
    },
    async carica() {
      await p.setInputFiles('#file', PDF.map((f) => `public/documenti/${f.nome}`));
      await p.waitForFunction(() => document.querySelectorAll('.scheda').length === 3);
    },
    async salva(nome) {
      const elenco = fotogrammi.map(([f, ms]) => `file '${f}'\nduration ${ms / 1000}`).join('\n');
      const lista = join(cartella, 'lista.txt');
      await writeFile(lista, `${elenco}\nfile '${fotogrammi.at(-1)[0]}'\n`);
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lista, '-filter_complex',
        '[0:v]split[a][b];[a]palettegen=max_colors=96:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
        '-fps_mode', 'vfr', '-loop', '0', join(uscita, nome)]);
      await rm(cartella, { recursive: true });
      await p.close();
    },
  };
  return s;
}

async function gifAnalisi() {
  const s = await scena('', 830);
  // Il puntatore porta i tre file, come quando si trascinano dal desktop.
  await s.p.evaluate((nomi) => {
    const g = document.querySelector('#puntatore');
    const pila = document.createElement('div');
    pila.id = 'pila';
    Object.assign(pila.style, { position: 'absolute', left: '22px', top: '20px' });
    nomi.forEach((n, i) => {
      const f = document.createElement('div');
      f.textContent = n;
      Object.assign(f.style, { width: 'max-content', marginLeft: `${i * 10}px`, marginBottom: '6px', padding: '7px 14px', borderRadius: '4px', background: '#14532d', color: '#fff', font: '500 15px Inter' });
      pila.append(f);
    });
    g.append(pila);
  }, PDF.map((f) => f.nome));
  await s.vai([330, 780], 1);
  await s.scatta(900);
  const meta = await s.centro('#zona');
  await s.vai([meta[0] - 60, meta[1] + 60], 7);
  await s.p.evaluate(() => document.querySelector('#zona').classList.add('sopra'));
  await s.vai([meta[0] - 40, meta[1] + 20], 5);
  await s.scatta(350);
  await s.p.evaluate((lista) => {
    document.querySelector('#pila').remove();
    const dt = new DataTransfer();
    for (const f of lista) dt.items.add(new File([Uint8Array.from(atob(f.dati), (c) => c.charCodeAt(0))], f.nome, { type: 'application/pdf' }));
    document.querySelector('#zona').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, PDF);
  await s.p.waitForFunction(() => document.querySelectorAll('.scheda').length === 3);
  await s.scatta(2600);
  await s.clicca('.fonte', 2);
  await s.scatta(2800);
  await s.clicca('#fonte .togli');
  await s.scatta(300);
  await s.clicca('.fonte', 3);
  await s.scatta(2800);
  await s.clicca('#fonte .togli');
  await s.scatta(2200);
  await s.salva('analisi.gif');
}

async function gifCalcolatore() {
  const s = await scena('calcolatore', 590);
  await s.vai([1000, 540], 1);
  await s.scatta(1800);
  for (const i of [0, 1, 2]) {
    await s.clicca('.interruttore', i);
    await s.transizione(700);
    await s.scatta(i === 2 ? 3200 : 1300);
  }
  await s.salva('calcolatore.gif');
}

async function gifRegole() {
  const s = await scena('', 830);
  await s.carica();
  await s.vai([900, 700], 1);
  await s.scatta(1400);
  await s.clicca('#regole');
  await s.scatta(1800);
  await s.scrivi('#regole-voci [name=soglia_firma_euro]', '40.000');
  await s.scatta(900);
  await s.clicca('#regole-pannello button[type=submit]');
  await s.p.waitForSelector('#regole-pannello', { state: 'hidden' });
  await s.vai(await s.centro('#approva'));
  await s.scatta(2800);
  await s.salva('regole.gif');
}

async function gifDati() {
  const s = await scena('', 830);
  await s.carica();
  await s.vai([900, 700], 1);
  await s.scatta(1600);
  await s.clicca('#dati');
  await s.scatta(2600);
  await s.vai(await s.centro('label[for=file-dati]'));
  await s.scatta(300);
  await s.p.setInputFiles('#file-dati', 'strumenti/riprese/I_miei_dati.xlsx');
  await s.p.waitForSelector('#dati-pannello', { state: 'hidden' });
  await s.p.waitForFunction(() => document.querySelector('#dati-in-uso').textContent.includes('I_miei_dati'));
  await s.inCima();
  await s.vai(await s.centro('.scheda'));
  await s.scatta(3200);
  await s.salva('dati.gif');
}

async function gifChat() {
  const s = await scena('', 900, 1440);
  await s.p.waitForSelector('#chat:visible');
  await s.carica();
  await s.vai([1200, 500], 1);
  await s.scatta(1000);
  await s.chiedi('Occupatene tu');
  await s.scatta(2600);
  await s.p.locator('.bozza >> text=Approva').scrollIntoViewIfNeeded();
  await s.clicca('.bozza >> text=Approva');
  await s.p.evaluate(() => { const d = document.querySelector('#dialogo'); d.scrollTop = d.scrollHeight; });
  await s.scatta(1800);
  await s.chiedi('E se A ci toglie l’attrezzaggio?');
  await s.vai(await s.centro('.scheda'));
  await s.scatta(3500);
  await s.salva('chat.gif');
}

const COPERTINA = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/fonts/fonts.css"><link rel="stylesheet" href="/stile.css">
<style>
  body { display: grid; align-content: center; min-height: 0; height: 640px; padding: 0 88px; }
  .chi { margin-bottom: 26px; color: var(--text-2); font-size: 25px; }
  h1 { font-size: 92px; line-height: 1.04; text-wrap: wrap; }
  .barra-larga { display: flex; gap: 4px; height: 34px; margin: 58px 0 24px; }
  .barra-larga i { background: var(--rosso); }
  .barra-larga i:first-child { background: var(--attesa); border-radius: 4px 0 0 4px; }
  .barra-larga i:last-child { border-radius: 0 4px 4px 0; }
  .voce { display: flex; justify-content: space-between; color: var(--text-2); font-size: 21px; }
  .voce b { display: block; color: var(--rosso); font-size: 27px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .voce div:first-child b { color: var(--ink); }
</style>
<p class="chi">Analisi Preventivi</p>
<h1>Il preventivo da 38.000 €<br>ne costa <em>46.000</em></h1>
<div class="barra-larga"><i style="flex:38000"></i><i style="flex:1900"></i><i style="flex:1600"></i><i style="flex:4500"></i></div>
<div class="voce">
  <div><b>38.000 €</b>scritti nel preventivo</div>
  <div><b>+ 1.900 €</b>trasporto</div>
  <div><b>+ 1.600 €</b>attrezzaggio</div>
  <div><b>+ 4.500 €</b>urgenze per i ritardi</div>
</div>`;

async function copertina(tema, nome) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 640 }, colorScheme: tema });
  await p.route('**/copertina', (r) => r.fulfill({ contentType: 'text/html', body: COPERTINA }));
  await p.goto(`${indirizzo}/copertina`);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: join(uscita, nome) });
  await p.close();
}

await Promise.all(soloChat ? [gifChat()] : [
  gifAnalisi(),
  gifCalcolatore(),
  gifRegole(),
  gifDati(),
  copertina('light', 'copertina-chiara.png'),
  copertina('dark', 'copertina-scura.png'),
]);
await browser.close();
server.kill();
