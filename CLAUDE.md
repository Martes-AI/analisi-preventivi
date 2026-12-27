# Analisi Preventivi

Mini app con due schede e un server MCP.
La prima scheda calcola il costo vero di un preventivo e mostra la fonte di ogni numero.
La seconda separa il lavoro dall'attesa in un processo.

## Regole che valgono sempre

- I numeri li calcola solo il codice in `crates/motore`. Nessun modello di AI calcola o stima un importo.
- `crates/motore` contiene solo conti: niente rete, niente file, niente MCP.
- I soldi sono interi in centesimi.
- Nessuna chiave o password nel repo e nell'app. Non ne serve nessuna.
- Nessun nome, prezzo o documento di un'azienda vera. Concessionario Aurelia e i tre fornitori sono inventati.
- I PDF trascinati nella pagina restano nel browser: nessuna richiesta deve portarli al server.
- Se un campo di un PDF non si legge con certezza, si apre il modulo da compilare a mano. Mai riempirlo a caso.
- Niente login Claude dentro l'app. Claude si collega da fuori, con il server MCP.

## Comandi

| Cosa | Comando |
|---|---|
| Avvio in locale | `node strumenti/server.mjs` |
| Test | `npm test` |
| Rifare il WebAssembly dopo una modifica a `crates/` o `dati/` | `bash strumenti/costruisci-wasm.sh` |
| Rifare il testo delle fonti dopo una modifica ai PDF | `bash strumenti/genera-testi.sh` |
| Rifare le immagini del README | `node strumenti/immagini-readme.mjs` |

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
