<picture>
  <source media="(prefers-color-scheme: dark)" srcset="immagini/copertina-scura.png">
  <img src="immagini/copertina-chiara.png" alt="Il preventivo da 38.000 € ne costa 46.000: 1.900 € di trasporto, 1.600 € di attrezzaggio e 4.500 € di urgenze per i ritardi">
</picture>

<p align="center">
  Trascini i preventivi e vedi quanto costano davvero, con la fonte di ogni numero.<br>
  Poi scopri dove si ferma il tempo in un processo. Gratis, codice aperto, nessuna chiave da configurare.
</p>

<p align="center">
  <a href="https://analisi-preventivi.netlify.app"><b>Prova l'app online</b></a> ·
  <a href="https://analisi-preventivi.netlify.app/calcolatore"><b>Calcolatore</b></a> ·
  <a href="#la-chat-con-lagente"><b>La chat</b></a> ·
  <a href="#collegala-a-claude-o-codex"><b>Collegala a Claude</b></a> ·
  <a href="#come-sono-fatti-i-conti"><b>I conti</b></a> ·
  <a href="#mettici-le-tue-regole"><b>Le tue regole</b></a> ·
  <a href="README.en.md"><b>English</b></a>
</p>

![Tre preventivi trascinati nella pagina: il costo vero di ognuno, il semaforo e la fonte che si apre con un clic](immagini/analisi.gif)

## Il preventivo più basso costa 4.800 € in più

Concessionario Aurelia compra 1.000 supporti per wallbox e riceve tre preventivi.
Il Fornitore A chiede 38.000 € e sembra il migliore.

| | Fornitore A | Fornitore B | Fornitore C |
|---|---:|---:|---:|
| **Prezzo nel preventivo** | **38.000 €** | 41.200 € | 42.500 € |
| Trasporto | 1.900 € | compreso | compreso |
| Attrezzaggio | 1.600 € | compreso | compreso |
| Urgenze medie per ordine | 4.500 € | 0 € | 0 € |
| **Costo vero** | 46.000 € | **41.200 €** | 42.500 € |
| Ordini in ritardo | 3 su 4 | 0 su 3 | 0 su 2 |
| | 🔴 Rosso | 🟢 Verde | 🟡 Giallo |

Nel PDF del Fornitore A quegli 8.000 € non compaiono da nessuna parte.
Il trasporto e l'attrezzaggio stanno nelle condizioni generali, le urgenze nello storico delle consegne.
Chi guarda solo i tre preventivi è portato a scegliere A, che sia una persona o un chatbot.

> L'azienda, i fornitori e gli importi sono inventati. I PDF di prova stanno in [`public/documenti`](public/documenti).

## Dove si ferma il tempo

![Il calcolatore: tre interruttori portano una pratica da 26 ore e 30 a 3 ore e 30](immagini/calcolatore.gif)

Il calcolatore ha una pagina sua: **<https://analisi-preventivi.netlify.app/calcolatore>**.
Prende un processo e divide il lavoro dall'attesa.
Nell'esempio una pratica dura 26 ore e 30, e per 24 ore nessuno ci sta lavorando.

| Cosa cambi | Durata |
|---|---:|
| Niente | 26 h 30 |
| ChatGPT legge i PDF e scrive la mail | 25 h 50 |
| Colleghi anche regole e storico | 19 h 30 |
| Togli anche la firma sotto i 50.000 € | **3 h 30** |

Puoi cambiare i passaggi con quelli di un tuo processo. I tempi si scrivono in ore d'ufficio, con i minuti accanto, e una giornata vale 8 ore.
Restano salvati nel tuo browser.

## Provala

| Online | Cosa trovi |
|---|---|
| <https://analisi-preventivi.netlify.app> | Le schede dei preventivi |
| <https://analisi-preventivi.netlify.app/calcolatore> | Il calcolatore |

Schede e calcolatore non usano l'AI: li può aprire chiunque, senza account.

Sul tuo computer serve solo [Node.js](https://nodejs.org) 20 o più recente. Non c'è niente da installare.

```bash
git clone https://github.com/Martes-AI/analisi-preventivi.git
cd analisi-preventivi
node strumenti/server.mjs
```

Apri <http://localhost:8787> e trascina i tre preventivi che trovi in `public/documenti`.

**Devi mostrarla a qualcuno?** Avviala con `DA_ZERO=si node strumenti/server.mjs`: si apre vuota ogni volta, senza dati di esempio e senza niente di salvato.
Carichi tu l'Excel e i preventivi, nell'ordine che vuoi, e il conto parte quando ci sono tutti e due.
Per averla sempre così crea un file vuoto con `touch .da-zero` nella cartella dell'app.

## La chat con l'agente

Accanto alle schede c'è un agente. Gli scrivi «Occupatene tu» e lui:

1. legge i preventivi che hai caricato;
2. va a prendere quello che manca: condizioni generali, storico delle consegne, tariffe dei corrieri, regole;
3. fa calcolare il costo vero al motore;
4. prepara la mail d'ordine e aspetta che una persona la approvi.

Poi puoi chiedergli «E se A ci toglie l'attrezzaggio?»: rifà i conti e le schede cambiano.

![Con «Occupatene tu» l'agente apre i documenti, fa i conti e prepara l'ordine per il Fornitore B. Una persona approva, poi una domanda sull'attrezzaggio aggiorna le schede](immagini/chat.gif)

Le risposte sono vere e durano quanto si vede qui. Le parole cambiano un po' ogni volta, i numeri no.

**La chat gira solo sul tuo computer, con il tuo Claude.** Serve [Claude Code](https://code.claude.com/docs/en/setup) con un piano a pagamento:

```bash
claude auth login            # si apre il browser: il login lo fai con Claude, non con questa app
node strumenti/server.mjs    # poi apri http://localhost:8787
```

Online, al posto della chat, la pagina mostra «Collega il tuo Claude» con questi stessi passaggi.

### Nessuno può usare il Claude di un altro

```mermaid
flowchart LR
    tu["Tu, sul tuo computer"] --> app["L'app avviata da te<br/>localhost:8787"] --> cc["Claude Code<br/>con il tuo login"] --> piano["Il tuo piano Claude"]
    altri["Chi apre il sito online"] --> sito["Schede e calcolatore"]
```

- **Il login non passa dall'app.** Lo tiene Claude Code sul tuo computer. L'app avvia Claude Code e legge le risposte.
- **Il sito online non ha un Claude da usare.** Il codice della chat non viene pubblicato e su Netlify non c'è nessuna credenziale.
- **La tua copia risponde solo al tuo computer.** Un collega sulla stessa rete Wi-Fi non riesce ad aprirla, e un altro sito aperto nel tuo browser viene rifiutato.
- **Chi scarica l'app parte da zero.** Trova il codice, senza il tuo login, e deve entrare con il suo account.

Chi si siede al tuo computer sbloccato può invece usarla, come ogni altro programma già aperto.

| Cosa può fare | Cosa non può fare |
|---|---|
| Leggere i preventivi caricati e i documenti dell'app | Vedere altri file del computer o andare in rete |
| Far rifare i conti al motore | Calcolare da solo: un importo che non arriva dai conti viene segnalato |
| Mettere a schermo una bozza di mail | Inviarla, o preparare un ordine a un fornitore rosso |

I divieti stanno nel [codice degli strumenti](strumenti/agente/attrezzi.mjs), non solo nelle [istruzioni all'agente](strumenti/agente/istruzioni.md).
Quando usi la chat, i dati letti da preventivi ed Excel vanno a Claude con il tuo account. I file restano nel browser.

<details>
<summary><b>Posso usare una chiave API al posto dell'abbonamento?</b></summary>
<br>

In questa versione no. L'app usa il login di Claude Code e ignora `ANTHROPIC_API_KEY`, anche se ce l'hai già sul computer: così non paghi a consumo senza accorgertene.

Il codice è aperto e puoi cambiarlo nella tua copia. Il punto è la funzione `ambiente` in [`strumenti/agente/claude.mjs`](strumenti/agente/claude.mjs): aggiungi `ANTHROPIC_API_KEY` all'elenco `tenute`. È una strada che non abbiamo provato.
La chiave va tenuta in una variabile d'ambiente, mai scritta nel codice o nella pagina.

</details>

<details>
<summary><b>E per usarla in un ufficio?</b></summary>
<br>

Un abbonamento Claude è personale: ogni collega avvia l'app sul suo computer con il proprio account.
Per un'app condivisa servono un server vostro, accessi per persona e una chiave API aziendale di [Claude Console](https://platform.claude.com), che si paga a consumo.

</details>

## Collegala a Claude o Codex

Ci sono due modi per usare l'app con Claude.

| | Da Claude, con MCP | Dall'app, in localhost |
|---|---|---|
| **Dove scrivi** | Nella chat di Claude o di Codex | Nella [chat accanto alle schede](#la-chat-con-lagente) |
| **Cosa succede** | Claude manda i dati del conto all'app, riceve i numeri con le fonti e ti risponde | L'app passa la domanda al Claude Code del tuo computer e mostra i suoi passaggi |
| **Con quale account** | Il tuo | Il tuo |
| **Cosa installi** | Niente, incolli un indirizzo | L'app e Claude Code |
| **Regole e dati usati** | Regole di partenza e dati di esempio, oppure i numeri che gli passi | Le regole che salvi e l'Excel che carichi nella pagina |

La chat non è sul sito online perché chi apre il link userebbe l'abbonamento di chi l'ha pubblicata. [Anthropic lo vieta](https://code.claude.com/docs/en/legal-and-compliance).

Per il primo modo l'app è un server MCP, cioè uno strumento che un assistente AI può usare da solo.
Bastano un comando o un indirizzo:

```bash
# Claude Code
claude mcp add --transport http analisi-preventivi https://analisi-preventivi.netlify.app/mcp

# Codex
codex mcp add analisi_preventivi --url https://analisi-preventivi.netlify.app/mcp
```

Poi chiedi:

> Usa il server MCP Analisi Preventivi. Confronta i tre preventivi di Concessionario Aurelia, dimmi il costo vero di ognuno con la fonte di ogni numero e scrivimi la mail di conferma per il fornitore giusto.

L'assistente scrive la mail. I numeri glieli dà l'app, e con le regole di partenza sono gli stessi che vedi nella pagina.
I dati del conto passano dal server dell'app, che non li salva.

| Strumento | Cosa fa |
|---|---|
| `confronta_preventivi` | Costo vero, voci, fonti, semaforo, consegna attesa e chi approva. Usa l'esempio oppure i dati che gli passi |
| `leggi_fonte` | Il testo di un documento di esempio, per controllare un numero |
| `calcola_collo_di_bottiglia` | Lavoro, attesa e passaggio più lungo di un processo |

Sono tutti in sola lettura.

**Da claude.ai:** apri i [connettori](https://claude.ai/customize/connectors), aggiungine uno personalizzato e incolla `https://analisi-preventivi.netlify.app/mcp`. Non serve un login.

**Con la tua copia sul computer:** in Claude Code e Codex puoi usare `http://localhost:8787/mcp`. Nei connettori di claude.ai no: [si collegano da internet](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) e non raggiungono il tuo computer.

<details>
<summary><b>Serve un abbonamento a Claude?</b></summary>
<br>

Per la pagina no. Per il collegamento usi il tuo Claude, con il tuo piano.
L'app non chiede e non vede mai le tue credenziali.
Non troverai un pulsante «Accedi con Claude»: [le regole di Anthropic](https://code.claude.com/docs/en/legal-and-compliance) non permettono alle app di terzi di offrire quel login.

</details>

## Come funziona

```mermaid
flowchart LR
    pdf["I tuoi PDF<br/>e il tuo Excel"] --> pagina
    subgraph browser["Il tuo browser"]
        pagina["Pagina"] <--> m1["Motore dei conti<br/>Rust in WebAssembly"]
    end
    ai["Claude o Codex"] <-->|domanda e numeri| mcp
    subgraph server["Server"]
        mcp["/mcp"] <--> m2["Lo stesso motore"]
    end
    m1 -.-|stesso file| m2
```

- **PDF ed Excel non escono dal browser.** La pagina li legge sul tuo computer. Solo se usi la chat, i dati letti vanno al tuo Claude. Una prova automatica controlla che durante l'analisi non parta nessun invio.
- **Nessun numero viene da un modello di AI.** I conti li fa codice scritto e testato, con importi in centesimi interi.
- **Ogni voce ha la sua fonte.** Un clic apre il documento sulla riga giusta.
- **Un motore solo.** La pagina e il server usano lo stesso file `motore.wasm`, quindi danno gli stessi risultati.

## Perché Rust

I conti decidono a chi va un ordine da 40.000 €, quindi il linguaggio l'abbiamo scelto per gli errori che impedisce.

| Cosa ci serviva | Cosa fa Rust qui |
|---|---|
| Gli stessi numeri nella pagina e dentro Claude | Si compila in un solo file WebAssembly, `motore.wasm`, che gira nel browser e sul server. I conti si scrivono e si testano una volta |
| Preventivi al sicuro | Il motore non ha accesso a rete, file e orologio: riceve dei dati e restituisce un risultato. Una prova automatica lo controlla |
| Importi esatti | Gli importi sono centesimi interi (`i64`), senza gli arrotondamenti dei numeri con la virgola |
| Errori scoperti prima di andare online | Se aggiungi un colore al semaforo e dimentichi di gestirlo, il programma non si compila. Lo stesso vale per un dato che può mancare |
| Poco da scaricare | Conti, lettura di PDF ed Excel e server MCP stanno in circa 400 KB compressi |

**Perché non Python?** Nel browser avrebbe bisogno di un interprete da scaricare insieme alla pagina, oppure di una seconda versione dei conti da tenere allineata.

**Perché non solo JavaScript?** Girerebbe da tutte e due le parti, e infatti la pagina è in JavaScript. Per i conti volevamo i controlli del compilatore.

**È più veloce?** Su tre preventivi non te ne accorgi. Quando usi Claude, il tempo lo prende la risposta del modello.

Per cambiare le regole non devi conoscere Rust: stanno nei [file CSV](#mettici-le-tue-regole).

## Come sono fatti i conti

```
costo vero = prezzo + trasporto + attrezzaggio + urgenze medie per ordine
```

| Voce | Regola | Fornitore A |
|---|---|---|
| Trasporto | Se la resa è «franco fabbrica», tariffa del corriere per partenza e peso | Brescia–Modena, 2.400 kg: 1.900 € |
| Attrezzaggio | Quello scritto nelle condizioni generali o nel tuo Excel | 1.600 € per codice |
| Urgenze | Somma delle urgenze ÷ tutti gli ordini, anche quelli puntuali | (5.700 + 0 + 6.200 + 6.100) ÷ 4 = 4.500 € |
| Consegna attesa | Giorni promessi + ritardo medio | 15 + 8 = 23 giorni |

| Semaforo | Quando |
|---|---|
| 🔴 Rosso | Più del 20% degli ordini arriva con oltre 5 giorni di ritardo |
| 🟢 Verde | Il costo vero più basso tra i fornitori che non sono rossi |
| 🟡 Giallo | Tutti gli altri |

Sotto 50.000 € di costo vero approva il responsabile acquisti. Da 50.000 € in su serve la direzione.

## Carica i tuoi dati

Trasporto, attrezzaggio e ritardi arrivano dai dati dell'azienda. All'inizio sono quelli di esempio.
Per usare i tuoi premi **Carica i tuoi dati** e scegli un file Excel, oppure trascinalo nella pagina insieme ai preventivi.

![Si carica un Excel e le schede si aggiornano: senza ritardi il Fornitore A passa da 46.000 € a 41.500 € e da rosso a giallo](immagini/dati.gif)

In questo Excel di prova il Fornitore A consegna sempre in tempo: il suo costo vero scende da 46.000 € a 41.500 €, e conviene ancora B, per 300 €.

[Scarica l'Excel di esempio](public/documenti/Dati_Concessionario_Aurelia.xlsx) e cambia le righe. Ha tre fogli:

| Foglio | Colonne | A cosa serve |
|---|---|---|
| **Fornitori** | Fornitore, Sede, Resa, Attrezzaggio | Dice se il trasporto lo paghi tu («Franco fabbrica») o è compreso («Franco destino») |
| **Consegne** | Fornitore, Ordine, Articolo, Consegna prevista, Consegna effettiva, Urgenze | Dà i ritardi e il costo delle urgenze |
| **Corrieri** | Partenza, Arrivo, Oltre kg, Fino a kg, Prezzo | Dà il prezzo del trasporto, per partenza e peso |

- **Google Sheets va bene:** File, Scarica, Microsoft Excel (.xlsx).
- **I dati restano nel tuo browser.** Li ritrovi quando riapri la pagina, e un clic riporta a quelli di esempio.
- **Se una cella non si legge, l'app dice foglio, riga e colonna.** Una cella vuota non diventa zero: se il costo è zero, scrivi 0.
- **Le fonti cambiano con i dati.** Un clic su un numero apre la riga del tuo Excel.
- **Se scrivi un preventivo a mano,** per un fornitore del tuo Excel bastano prezzo, consegna e numero di pezzi.
- **Il peso di un pezzo è uno solo** e si cambia in **Regole usate**. Tieni una sola destinazione per ogni partenza.

## Mettici le tue regole

### Dalla pagina

Premi **Regole usate**, cambia i valori e salva. Le schede si aggiornano subito.

![La soglia di firma scende da 50.000 a 40.000 €: l'ordine da 41.200 € adesso lo approva la direzione](immagini/regole.gif)

| Regola | Di partenza |
|---|---:|
| Quota massima di ordini in ritardo | 20% |
| Giorni di tolleranza | 5 |
| Soglia di firma | 50.000 € |
| Peso di un pezzo | 2.400 g |

- Restano salvate nel tuo browser, e il pulsante diventa **Regole modificate** così non te ne dimentichi. Un clic riporta a quelle di partenza.
- Le usa anche l'agente. Un ordine preparato prima del cambio non si può più approvare: va rifatto.
- Se con un valore il conto non si può fare, l'app lo dice e non salva.

### Per tutti quelli che aprono la tua copia

Le regole di partenza e i dati di esempio sono file che si aprono con Excel, nella cartella [`dati`](dati):

| File | Cosa contiene |
|---|---|
| `regole.csv` | Quota di ritardi, giorni di tolleranza, soglia di firma, peso di un pezzo |
| `fornitori.csv` | Sede, resa e attrezzaggio |
| `consegne.csv` | Storico degli ordini, con ritardi e urgenze |
| `corrieri.csv` | Tariffe per tratta e peso |
| `passaggi.csv` | Il processo di esempio del calcolatore |

Dopo una modifica rifai l'Excel di esempio con `python3 strumenti/genera_excel.py`, poi il motore. Serve [Rust](https://rustup.rs):

```bash
rustup target add wasm32-unknown-unknown
bash strumenti/costruisci-wasm.sh
```

La cartella [`brain`](brain) contiene le stesse regole scritte in italiano, per una persona nuova o per un assistente AI.
È un buon punto di partenza per scrivere quelle della tua azienda.

> Se metti dati veri, tieni la tua copia privata: chi apre la pagina o il server MCP li può leggere.

### Cosa non fa

- Legge da sola solo i preventivi nel formato dei tre di esempio. Con gli altri PDF apre un modulo da compilare, senza riempire i campi incerti.
- Non legge scansioni e foto. Per i dati dell'azienda legge solo file Excel `.xlsx`.
- Non manda mail e ordini.

## Metti online la tua copia

[![Pubblica su Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/Martes-AI/analisi-preventivi)

Funziona con il piano gratuito di Netlify. Non ci sono variabili da impostare e niente da compilare.
Sugli account nuovi il sito nasce privato: per farlo vedere agli altri premi **Make public** nella pagina del progetto.

## Per chi sviluppa

```bash
npm install                      # Playwright, solo per le prove
npx playwright install chromium
npm test                         # conti in Rust, poi la pagina in un browser vero
```

```
crates/motore         i conti, senza rete e senza file
crates/lettura-pdf    dal PDF ai campi del preventivo
crates/tabelle        dall'Excel a fornitori, consegne e corrieri
crates/demo           i dati di esempio, letti da dati/
crates/mcp            il server MCP
crates/ponte          l'unica porta tra Rust e JavaScript, con i test sui numeri attesi
netlify/functions     la funzione che risponde a /mcp
public                la pagina: HTML, CSS e JavaScript senza framework
brain                 le regole dell'ufficio acquisti e chi può usare che cosa, scritte in italiano
strumenti/agente      la chat: istruzioni, strumenti e collegamento a Claude Code, solo in locale
strumenti             avvio, compilazione, PDF ed Excel di prova, immagini di questo README
```

## Chi l'ha fatta

[Martes AI](https://www.martes-ai.com) lavora con le aziende italiane per portare l'AI dentro i processi.
Questa app nasce per una puntata del nostro canale YouTube su perché l'AI si usa tanto e nei conti si vede poco.

Hai trovato un errore o un'idea? [Apri una issue](https://github.com/Martes-AI/analisi-preventivi/issues).

Codice con licenza [MIT](LICENSE). I caratteri Inter e Newsreader hanno licenza [SIL Open Font](public/fonts).
