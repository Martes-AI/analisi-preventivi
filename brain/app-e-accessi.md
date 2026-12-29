# L'app: dove si apre e chi può usarla

| Dove | Cosa c'è | Chi può usarlo | Usa l'AI? |
|---|---|---|---|
| <https://analisi-preventivi.netlify.app> | Le schede dei preventivi | Chiunque | No |
| <https://analisi-preventivi.netlify.app/calcolatore> | Il calcolatore | Chiunque | No |
| <https://analisi-preventivi.netlify.app/mcp> | Il collegamento per Claude e Codex | Chiunque, dal proprio assistente | Quella di chi si collega |
| `http://localhost:8787` | Schede, calcolatore e chat con l'agente | Solo chi ha avviato l'app sul suo computer | Il suo Claude |

## I due modi per usarla con Claude

| | Da Claude, con MCP | Dall'app, in localhost |
|---|---|---|
| Dove si scrive | Nella chat di Claude | Nella chat accanto alle schede |
| Cosa succede | Claude chiede i conti all'app e risponde | L'app passa la domanda al Claude Code del computer |
| Regole | Quelle di partenza | Quelle salvate nella pagina |
| Dati dell'azienda | Quelli di esempio, o i numeri scritti in chat | Quelli di esempio, o l'Excel caricato nella pagina |
| Dove passano i dati del conto | Dal server dell'app, che non li salva | Dal computer a Claude |

Nei connettori di claude.ai va messo l'indirizzo online: `localhost` da lì non si raggiunge.

## Aprirla vuota, per una dimostrazione

Chi avvia l'app sul suo computer può farla partire da zero con `DA_ZERO=si node strumenti/server.mjs`.
Ogni volta che si apre non ci sono dati dell'azienda, preventivi o regole modificate, e non resta salvato niente.
I preventivi caricati prima dell'Excel aspettano: il conto parte quando arrivano i dati.
L'app online funziona sempre con i dati di esempio.

## Perché nessuno può usare il Claude di un collega

1. Il login lo fa ogni persona con `claude auth login`. Resta sul suo computer, dentro Claude Code, e l'app non lo legge.
2. L'app avviata sul computer risponde solo a quel computer. Dagli altri, anche sulla stessa rete, non si apre.
3. La versione online non ha la chat e non ha credenziali. Al suo posto spiega come collegare il proprio Claude.
4. Anthropic [vieta](https://code.claude.com/docs/en/legal-and-compliance) di far passare altre persone dal proprio abbonamento. Per questo la chat non va mai messa online.

Per usare la chat, un collega scarica l'app, entra con il suo account Claude e la avvia sul suo computer.

## Se serve a tutto l'ufficio

La chat usa solo il login di Claude Code e ignora una chiave API già presente sul computer: così nessuno paga a consumo senza accorgersene.
Un abbonamento Claude è personale e non si condivide.
Servono un server dell'azienda, un accesso per ogni persona e una chiave API aziendale, che si paga a consumo.
