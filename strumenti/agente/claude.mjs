// Avvia Claude Code, quello ufficiale installato sul computer, con il login di chi lo usa.
// L'app non vede e non salva credenziali. Claude parte senza i suoi strumenti: ha solo quelli di attrezzi.mjs.

import { execFile, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const COMANDO = process.env.CLAUDE_COMANDO || 'claude';
const MODELLO = process.env.MODELLO || 'sonnet';
const MASSIMO_ATTESA = 180_000;
const istruzioni = readFileSync(new URL('istruzioni.md', import.meta.url), 'utf8');

/** L'ambiente per Claude, senza chiavi API: così si usa sempre il login e non si paga a consumo per sbaglio. */
function ambiente(altro = {}) {
  const tenute = new Set(['CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CONFIG_DIR']);
  const pulito = Object.entries(process.env).filter(([k]) => tenute.has(k) || !/^(ANTHROPIC|CLAUDE)/.test(k));
  return { ...Object.fromEntries(pulito), ...altro };
}

/** Dice se Claude Code c'è ed è collegato a un account. */
export const stato = () => new Promise((ok) => {
  execFile(COMANDO, ['auth', 'status'], { env: ambiente(), timeout: 15_000 }, (errore, uscita) => {
    if (errore?.code === 'ENOENT') return ok({ pronto: false, manca: 'claude' });
    try {
      const { loggedIn, subscriptionType } = JSON.parse(uscita);
      return ok(loggedIn ? { pronto: true, piano: subscriptionType ?? null } : { pronto: false, manca: 'login' });
    } catch {
      return ok({ pronto: false, manca: 'login' });
    }
  });
});

/** Una conversazione: un processo che resta acceso e si ricorda i messaggi precedenti. Non lascia niente su disco. */
export class Claude {
  #processo;
  #cartella = mkdtempSync(join(tmpdir(), 'analisi-preventivi-'));
  #turno = null;
  #errori = '';

  constructor({ indirizzoMcp, segreto }) {
    const mcp = { mcpServers: { acquisti: { type: 'http', url: indirizzoMcp, headers: { Authorization: 'Bearer ${SEGRETO_AGENTE}' } } } };
    this.#processo = spawn(COMANDO, [
      '-p', '--model', MODELLO, '--effort', 'low',
      '--input-format', 'stream-json', '--output-format', 'stream-json', '--include-partial-messages', '--verbose',
      '--system-prompt', istruzioni,
      '--tools', '', '--strict-mcp-config', '--mcp-config', JSON.stringify(mcp),
      '--allowedTools', 'mcp__acquisti', '--permission-mode', 'dontAsk',
      '--setting-sources', '', '--no-session-persistence',
    ], { cwd: this.#cartella, env: ambiente({ SEGRETO_AGENTE: segreto }), stdio: ['pipe', 'pipe', 'pipe'] });
    this.#processo.stderr.on('data', (d) => { this.#errori = (this.#errori + d).slice(-2000); });
    this.#processo.stdin.on('error', () => {});
    this.#processo.on('error', (e) => this.#finito(e));
    this.#processo.on('exit', () => this.#finito(new Error('Claude si è fermato.')));
    createInterface({ input: this.#processo.stdout }).on('line', (riga) => this.#ascolta(riga));
  }

  acceso = true;

  /** Manda un messaggio. `scrive` riceve il testo un pezzo alla volta; alla fine restituisce tutto il testo. */
  chiedi(testo, scrive) {
    return new Promise((ok, no) => {
      const scade = setTimeout(() => { this.chiudi(); no(new Error('Claude non ha risposto in tempo.')); }, MASSIMO_ATTESA);
      const chiudi = (fine) => (valore) => { clearTimeout(scade); this.#turno = null; fine(valore); };
      this.#turno = { ok: chiudi(ok), no: chiudi(no), scrive, testo: '' };
      this.#processo.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: testo }] } })}\n`);
    });
  }

  #ascolta(riga) {
    let m;
    try { m = JSON.parse(riga); } catch { return; }
    const turno = this.#turno;
    if (!turno) return;
    if (m.type === 'stream_event') {
      const { type, content_block: blocco, delta } = m.event;
      if (type === 'content_block_start' && blocco.type === 'text') turno.scrive({ tipo: 'paragrafo' });
      if (type === 'content_block_delta' && delta.type === 'text_delta') {
        turno.testo += delta.text;
        turno.scrive({ tipo: 'testo', parte: delta.text });
      }
      if (type === 'content_block_stop') turno.testo += '\n';
    } else if (m.type === 'result') {
      if (m.is_error) turno.no(new Error(m.result || 'Claude ha dato un errore.'));
      else turno.ok(turno.testo);
    }
  }

  #finito(errore) {
    if (!this.acceso) return;
    this.acceso = false;
    rmSync(this.#cartella, { recursive: true, force: true });
    if (this.#errori) console.error(this.#errori.trim());
    this.#turno?.no(errore);
  }

  chiudi() {
    this.#processo.kill();
    this.#finito(new Error('Fermato.'));
  }
}
