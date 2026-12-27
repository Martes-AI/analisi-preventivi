# L'app: dove si apre e chi può usarla

| Dove | Cosa c'è | Chi può usarlo | Usa l'AI? |
|---|---|---|---|
| <https://analisi-preventivi.netlify.app> | Le schede dei preventivi | Chiunque | No |
| <https://analisi-preventivi.netlify.app/calcolatore> | Il calcolatore | Chiunque | No |
| <https://analisi-preventivi.netlify.app/mcp> | Il collegamento per Claude e Codex | Chiunque, dal proprio assistente | Quella di chi si collega |
| `http://localhost:8787` | Schede, calcolatore e chat con l'agente | Solo chi ha avviato l'app sul suo computer | Il suo Claude |

## Perché nessuno può usare il Claude di un collega

1. Il login lo fa ogni persona con `claude auth login`. Resta sul suo computer, dentro Claude Code, e l'app non lo legge.
2. L'app avviata sul computer risponde solo a quel computer. Dagli altri, anche sulla stessa rete, non si apre.
3. La versione online non ha la chat e non ha credenziali. Al suo posto spiega come collegare il proprio Claude.

Per usare la chat, un collega scarica l'app, entra con il suo account Claude e la avvia sul suo computer.

## Se serve a tutto l'ufficio

Un abbonamento Claude è personale e non si condivide.
Servono un server dell'azienda, un accesso per ogni persona e una chiave API aziendale, che si paga a consumo.
