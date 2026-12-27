# Regole acquisti

1. **Si confronta il costo vero.** Al prezzo si sommano trasporto, attrezzaggio e urgenze medie per ordine.
2. **Le condizioni generali fanno parte del preventivo.** Se il preventivo le richiama, si aprono e si leggono resa e attrezzaggio.
3. **Franco fabbrica vuol dire che il trasporto lo paghiamo noi.** L'importo si prende dalla tabella dei corrieri, per partenza e peso.
4. **Un ritardo conta sopra i 5 giorni.** Fino a 5 giorni è tolleranza.
5. **Sopra il 20% di ordini in ritardo il fornitore è rosso.** Un fornitore rosso non si consiglia, anche se costa meno.
6. **Tra gli altri vince il costo vero più basso.** Quello è il verde.
7. **Sotto 50.000 € approva il responsabile acquisti.** Da 50.000 € in su serve la direzione. Conta il costo vero.
8. **Un fornitore senza storico si segnala.** Zero ritardi conosciuti non vuol dire che sia puntuale.

## Dove stanno i valori

I valori scritti qui sopra sono quelli di partenza e stanno in [`dati/regole.csv`](../dati/regole.csv).

Nell'app ogni persona può cambiarne quattro con il pulsante **Regole usate**: quota di ritardi, giorni di tolleranza, soglia di firma e peso di un pezzo.

- Le modifiche valgono solo nel browser di chi le salva. Un collega continua a vedere le sue.
- Le schede e l'agente della chat usano le regole salvate. Il collegamento MCP usa sempre quelle di partenza.
- Se cambiano le regole, un ordine preparato prima e non ancora approvato si rifà.
- Se i valori della pagina sono diversi da quelli di questo file, si dice alla persona quali si stanno usando.

## Da dove arrivano i dati

Resa, attrezzaggio, storico delle consegne e tariffe dei corrieri all'inizio sono quelli di esempio.
Con **Carica i tuoi dati** una persona li sostituisce con un file Excel: fogli Fornitori, Consegne e Corrieri.

- I dati caricati valgono solo nel browser di chi li carica. Il collegamento MCP usa sempre quelli di esempio.
- Con i dati caricati, la fonte di resa e attrezzaggio è la riga del foglio Fornitori e non l'articolo delle condizioni generali.
- Se cambiano i dati, un ordine preparato prima e non ancora approvato si rifà.
- Gli ordini senza data di arrivo non contano nello storico.

Per cambiare una regola a tutta l'azienda si modificano il file CSV e questa pagina, insieme.
