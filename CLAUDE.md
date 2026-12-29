# Analisi Preventivi

Mini app con due pagine, un server MCP e una chat con un agente che gira solo in locale.

| Indirizzo | Cosa c'è |
|---|---|
| `/` | Il costo vero di ogni preventivo, con la fonte di ogni numero |
| `/calcolatore` | Il lavoro separato dall'attesa in un processo |
| `/mcp` | Il server MCP |
| `/api/agente` | La chat. Esiste solo nel server avviato in locale: online risponde 404 |

Le due pagine sono lo stesso `index.html`: `public/js/pagine.js` sceglie la sezione dall'indirizzo.

## Regole che valgono sempre

- I numeri li calcola solo il codice in `crates/motore`. Nessun modello di AI calcola o stima un importo.
- `crates/motore` contiene solo conti: niente rete, niente file, niente MCP.
- I soldi sono interi in centesimi.
- Nessuna chiave o password nel repo e nell'app. Non ne serve nessuna.
- La chat usa il Claude Code di chi avvia l'app sul suo computer. Non va mai pubblicata online e non si mette mai un token su Netlify: [le regole di Anthropic](https://code.claude.com/docs/en/legal-and-compliance) vietano di far passare altri utenti da un abbonamento.
- I limiti dell'agente (niente invii, niente ordini a un rosso, niente importi inventati) stanno nel codice di `strumenti/agente/attrezzi.mjs`. Le istruzioni in `istruzioni.md` da sole non bastano.
- Nessun nome, prezzo o documento di un'azienda vera. Concessionario Aurelia e i tre fornitori sono inventati.
- PDF ed Excel caricati nella pagina restano nel browser: nessuna richiesta deve portarli al server. Solo la chat, quando la si usa, manda al Claude dell'utente i dati letti.
- Se un campo di un PDF non si legge con certezza, si apre il modulo da compilare a mano. Mai riempirlo a caso.
- Niente pulsante «Accedi con Claude». Il login si fa con `claude auth login`, fuori dall'app. Online la pagina spiega solo come farlo.
- Il server locale ascolta solo su `127.0.0.1`. Non va mai aperto alla rete: chi lo raggiunge userebbe il Claude di chi l'ha avviato.
- Le regole cambiate nella pagina stanno solo nel browser (`regole-v1`) e passano dal controllo del motore. Le usano le schede e l'agente. Il server MCP usa sempre `dati/regole.csv`.
- I dati caricati con l'Excel stanno solo nel browser (`dati-v1`) e a ogni conto passano da `Tabelle::controlla`. Li usano le schede e l'agente. Il server MCP usa sempre i dati di esempio.
- Con `DA_ZERO` la pagina non legge e non scrive niente nel browser (tranne il tema) e senza Excel non usa i dati di esempio: né le schede né l'agente. I PDF arrivati prima aspettano. Prove e immagini del README fissano sempre `DA_ZERO`, così il file `.da-zero` non le cambia.
- Una cella dell'Excel che non si legge è un errore con foglio e riga. Mai trattarla come zero.
- `motore.wasm` non importa niente dal browser. Una libreria nuova che porta con sé `wasm-bindgen` va scartata: lo controlla una prova.
- Nei connettori di claude.ai si dà sempre l'indirizzo online: da lì `localhost` non si raggiunge.
- Se cambia una funzione o chi può usarla, nella stessa modifica si aggiornano `README.md`, `README.en.md` e la cartella `brain/`.

## Comandi

| Cosa | Comando |
|---|---|
| Avvio in locale | `node strumenti/server.mjs` |
| Avvio da vuota, per una dimostrazione | `DA_ZERO=si node strumenti/server.mjs`, oppure sempre con un file `.da-zero` nella cartella (ignorato da git) |
| Avvio senza la chat | `CHAT=no node strumenti/server.mjs` |
| Test | `npm test` (la chat usa un Claude finto: nessun account e nessun costo) |
| Rifare il WebAssembly dopo una modifica a `crates/` o `dati/` | `bash strumenti/costruisci-wasm.sh` |
| Rifare il testo delle fonti dopo una modifica ai PDF | `bash strumenti/genera-testi.sh` |
| Rifare l'Excel di esempio dopo una modifica a `dati/*.csv` | `python3 strumenti/genera_excel.py` |
| Rifare le immagini del README | `node strumenti/immagini-readme.mjs` |
| Rifare l'immagine della chat, con il tuo Claude vero | `node strumenti/immagini-readme.mjs chat` |

`public/motore.wasm` sta nel repo, così la pubblicazione non compila niente.
Va rifatto e salvato insieme alla modifica che lo cambia.

## Pubblicazione

L'app è su <https://analisi-preventivi.netlify.app>.
Si pubblica solo a prove passate, perché ogni pubblicazione consuma crediti del piano gratuito.

```bash
netlify deploy --prod --no-build --dir public --functions netlify/functions
```

Servono `NETLIFY_AUTH_TOKEN` e `NETLIFY_SITE_ID` nell'ambiente. Non si scrivono mai in un file del repo.

## Prima di ogni commit

1. `bash strumenti/costruisci-wasm.sh`
2. `npm test`, tutto verde.
3. Se è cambiato l'aspetto, guarda la pagina a 1440 e a 360 pixel, con tema chiaro e scuro.

I numeri attesi stanno in `crates/ponte/tests/spec.rs`.
Se un test fallisce si corregge il codice: i numeri attesi cambiano solo quando cambiano le regole.
