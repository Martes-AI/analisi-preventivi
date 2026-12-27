//! Il server MCP: Streamable HTTP senza sessioni, tre strumenti in sola lettura.
//!
//! Riceve il corpo di una POST e restituisce stato e corpo della risposta.
//! Non apre connessioni: a quello pensa chi la chiama (`netlify/functions/`).

use motore::archivio::Preventivo;
use motore::collo_di_bottiglia::{self, Passaggio, Tipo, formatta_minuti};
use motore::preventivi::{self, Confronto, Fonte, OffertaManuale, Semaforo};
use motore::{Errore, Esito, formatta_euro};
use serde::Deserialize;
use serde_json::{Value, json};

/// Le versioni del protocollo che questo server parla, dalla più recente.
const VERSIONI: [&str; 4] = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
pub const MASSIMO_BYTE: usize = 64 * 1024;

const ISTRUZIONI: &str = "Analisi Preventivi calcola il costo vero di un preventivo (prezzo, trasporto, \
attrezzaggio e urgenze medie per ritardi) e dove si perde tempo in un processo. I numeri li calcola questo \
server: riportali come sono, con la loro fonte, senza ricalcolarli o stimarne altri. I dati di Concessionario \
Aurelia sono inventati. Se chiedono una mail, scrivila tu per il fornitore consigliato.";

#[derive(Debug, Clone, PartialEq)]
pub struct Risposta {
    pub stato: u16,
    pub corpo: Option<Value>,
}

fn risposta(id: &Value, campo: &str, valore: Value) -> Risposta {
    Risposta { stato: 200, corpo: Some(json!({ "jsonrpc": "2.0", "id": id, campo: valore })) }
}

fn rifiuto(stato: u16, id: &Value, codice: i32, messaggio: &str) -> Risposta {
    Risposta { stato, ..risposta(id, "error", json!({ "code": codice, "message": messaggio })) }
}

/// Risponde a un messaggio JSON-RPC. `demo` sono i tre preventivi di esempio già letti.
pub fn gestisci(corpo: &str, demo: &[Preventivo]) -> Risposta {
    if corpo.len() > MASSIMO_BYTE {
        return rifiuto(413, &Value::Null, -32600, "Richiesta troppo grande.");
    }
    let Ok(messaggio) = serde_json::from_str::<Value>(corpo) else {
        return rifiuto(400, &Value::Null, -32700, "JSON non valido.");
    };
    let metodo = messaggio["method"].as_str();
    if messaggio["jsonrpc"] != "2.0" {
        return rifiuto(400, &Value::Null, -32600, "Serve un solo messaggio JSON-RPC 2.0.");
    }
    // Notifiche e risposte del client non hanno bisogno di una risposta.
    let (Some(metodo), Some(id)) = (metodo, messaggio.get("id")) else {
        return Risposta { stato: 202, corpo: None };
    };
    let parametri = &messaggio["params"];
    match metodo {
        "initialize" => {
            let chiesta = parametri["protocolVersion"].as_str().unwrap_or_default();
            let versione = VERSIONI.iter().find(|v| **v == chiesta).unwrap_or(&VERSIONI[0]);
            risposta(id, "result", json!({
                "protocolVersion": versione,
                "capabilities": { "tools": {} },
                "serverInfo": {
                    "name": "analisi-preventivi",
                    "title": "Analisi Preventivi",
                    "version": env!("CARGO_PKG_VERSION"),
                },
                "instructions": ISTRUZIONI,
            }))
        }
        "ping" => risposta(id, "result", json!({})),
        "tools/list" => risposta(id, "result", json!({ "tools": strumenti() })),
        "tools/call" => {
            let ingresso = match &parametri["arguments"] {
                Value::Null => json!({}),
                altro => altro.clone(),
            };
            let esito = match parametri["name"].as_str().unwrap_or_default() {
                "confronta_preventivi" => confronta(ingresso, demo),
                "leggi_fonte" => leggi_fonte(ingresso),
                "calcola_collo_di_bottiglia" => collo(ingresso),
                _ => return rifiuto(200, id, -32602, "Strumento sconosciuto."),
            };
            risposta(id, "result", match esito {
                Ok((testo, dati)) => json!({
                    "content": [{ "type": "text", "text": testo }],
                    "structuredContent": dati,
                }),
                Err(e) => json!({ "content": [{ "type": "text", "text": e.0 }], "isError": true }),
            })
        }
        _ => rifiuto(200, id, -32601, "Metodo non supportato."),
    }
}

fn strumenti() -> Value {
    let nomi: Vec<String> = demo::documenti().into_iter().map(|d| d.nome).collect();
    let importo = |cosa: &str| json!({ "type": "number", "minimum": 0, "description": cosa });
    let intero = |cosa: &str| json!({ "type": "integer", "minimum": 0, "description": cosa });
    let sola_lettura = |titolo: &str| {
        json!({ "title": titolo, "readOnlyHint": true, "destructiveHint": false,
                "idempotentHint": true, "openWorldHint": false })
    };
    json!([
        {
            "name": "confronta_preventivi",
            "title": "Confronta preventivi",
            "description": "Calcola il costo vero di ogni preventivo, con la fonte di ogni voce, il semaforo, \
                la consegna attesa e chi approva. Senza argomenti usa i tre preventivi di esempio di \
                Concessionario Aurelia. Con «preventivi» usa i dati passati.",
            "annotations": sola_lettura("Confronta preventivi"),
            "inputSchema": {
                "type": "object",
                "additionalProperties": false,
                "properties": { "preventivi": {
                    "type": "array", "minItems": 1, "maxItems": preventivi::MASSIMO_FORNITORI,
                    "items": {
                        "type": "object",
                        "additionalProperties": false,
                        "required": ["fornitore", "totale_euro", "consegna_giorni"],
                        "properties": {
                            "fornitore": { "type": "string" },
                            "totale_euro": importo("Totale del preventivo, IVA esclusa"),
                            "consegna_giorni": intero("Giorni di consegna promessi"),
                            "trasporto_euro": importo("Trasporto non compreso nel prezzo"),
                            "attrezzaggio_euro": importo("Attrezzaggio non compreso nel prezzo"),
                            "storico": {
                                "type": "object",
                                "additionalProperties": false,
                                "required": ["ordini", "in_ritardo"],
                                "properties": {
                                    "ordini": intero("Ordini passati in tutto"),
                                    "in_ritardo": intero(&format!("Quanti in ritardo di oltre {} giorni", demo::regole().giorni_tolleranza)),
                                    "giorni_medi_ritardo": intero("Ritardo medio dei soli ordini in ritardo"),
                                    "urgenze_totali_euro": importo("Urgenze pagate in tutto, non per ordine"),
                                },
                            },
                        },
                    },
                } },
            },
        },
        {
            "name": "leggi_fonte",
            "title": "Leggi una fonte",
            "description": "Il testo di un documento di esempio, per controllare da dove arriva un numero.",
            "annotations": sola_lettura("Leggi una fonte"),
            "inputSchema": {
                "type": "object",
                "additionalProperties": false,
                "required": ["documento"],
                "properties": { "documento": { "type": "string", "enum": nomi } },
            },
        },
        {
            "name": "calcola_collo_di_bottiglia",
            "title": "Calcola il collo di bottiglia",
            "description": "Quanto di un processo è lavoro e quanto è attesa, prima e dopo un cambiamento, e \
                qual è il passaggio più lungo. Senza argomenti usa il processo acquisti di esempio.",
            "annotations": sola_lettura("Calcola il collo di bottiglia"),
            "inputSchema": {
                "type": "object",
                "additionalProperties": false,
                "properties": { "passaggi": {
                    "type": "array", "minItems": 1, "maxItems": collo_di_bottiglia::MASSIMO_PASSAGGI,
                    "items": {
                        "type": "object",
                        "additionalProperties": false,
                        "required": ["nome", "tipo", "minuti_prima", "minuti_dopo"],
                        "properties": {
                            "nome": { "type": "string" },
                            "tipo": { "type": "string", "enum": ["lavoro", "attesa"] },
                            "minuti_prima": intero("Minuti d'ufficio oggi. Una giornata sono 480"),
                            "minuti_dopo": intero("Minuti d'ufficio dopo il cambiamento"),
                        },
                    },
                } },
            },
        },
    ])
}

fn ingresso<T: for<'de> Deserialize<'de>>(valore: Value) -> Esito<T> {
    serde_json::from_value(valore).map_err(|e| Errore(format!("Dati non validi: {e}")))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct IngressoConfronto {
    #[serde(default)]
    preventivi: Option<Vec<OffertaManuale>>,
}

fn confronta(valore: Value, demo: &[Preventivo]) -> Esito<(String, Value)> {
    let archivio = demo::archivio();
    let offerte: Vec<_> = match ingresso::<IngressoConfronto>(valore)?.preventivi {
        Some(scritti) => scritti.into_iter().map(OffertaManuale::in_offerta).collect::<Esito<_>>()?,
        None => demo.iter().map(|p| archivio.completa(p)).collect::<Esito<_>>()?,
    };
    let confronto = preventivi::confronta(&offerte, &archivio.regole)?;
    Ok((racconta(&confronto), dati_del_confronto(&confronto)))
}

/// Il titolo del documento e il testo delle righe da cui arriva un numero.
fn cita(fonte: &Option<Fonte>) -> Value {
    let Some(f) = fonte else {
        return json!({ "documento": null, "testo": "dato scritto a mano" });
    };
    let documenti = demo::documenti();
    let Some(d) = documenti.iter().find(|d| d.nome == f.documento) else {
        return json!({ "documento": f.documento, "testo": "" });
    };
    let testo: Vec<String> =
        f.righe.iter().filter_map(|&i| d.righe.get(i)).map(|r| r.join(", ")).collect();
    json!({ "documento": d.nome, "titolo": d.titolo, "testo": testo.join(" / ") })
}

fn voci(f: &preventivi::Risultato) -> [(&'static str, i64, &Option<Fonte>); 4] {
    [
        ("prezzo", f.totale_cent, &f.fonti.prezzo),
        ("trasporto", f.trasporto_cent, &f.fonti.trasporto),
        ("attrezzaggio", f.attrezzaggio_cent, &f.fonti.attrezzaggio),
        ("urgenze medie per ordine", f.urgenze_cent, &f.fonti.storico),
    ]
}

fn dati_del_confronto(c: &Confronto) -> Value {
    let euro = |cent: i64| cent as f64 / 100.0;
    let fornitori: Vec<Value> = c.fornitori.iter().map(|f| {
        let voci: Vec<Value> = voci(f)
            .into_iter()
            .map(|(voce, cent, fonte)| json!({ "voce": voce, "euro": euro(cent), "fonte": cita(fonte) }))
            .collect();
        json!({
            "fornitore": f.fornitore,
            "semaforo": f.semaforo,
            "costo_vero_euro": euro(f.costo_vero_cent),
            "voci": voci,
            "consegna_promessa_giorni": f.consegna_promessa,
            "consegna_attesa_giorni": f.consegna_attesa,
            "ordini_passati": f.ordini,
            "ordini_in_ritardo": f.in_ritardo,
            "approva": f.approva,
        })
    }).collect();
    json!({ "consigliato": c.consigliato, "fornitori": fornitori })
}

fn racconta(c: &Confronto) -> String {
    let mut t = match &c.consigliato {
        Some(nome) => format!("Consigliato: {nome}.\n"),
        None => "Nessun fornitore consigliato: sono tutti rossi per i ritardi.\n".to_string(),
    };
    for f in &c.fornitori {
        let colore = match f.semaforo {
            Semaforo::Rosso => "ROSSO",
            Semaforo::Giallo => "GIALLO",
            Semaforo::Verde => "VERDE",
        };
        t += &format!("\n{}: costo vero {}, {colore}\n", f.fornitore, formatta_euro(f.costo_vero_cent));
        for (voce, cent, fonte) in voci(f) {
            let citata = cita(fonte);
            let dove = match citata["titolo"].as_str() {
                Some(titolo) => format!("{titolo}: «{}»", citata["testo"].as_str().unwrap_or_default()),
                None => citata["testo"].as_str().unwrap_or_default().to_string(),
            };
            t += &format!("- {voce}: {} [{dove}]\n", formatta_euro(cent));
        }
        t += &match f.quota_ritardi_percento {
            Some(quota) => format!("- ordini in ritardo: {} su {} ({quota}%)\n", f.in_ritardo, f.ordini),
            None => "- nessuno storico: non è una garanzia che sia puntuale\n".to_string(),
        };
        t += &format!(
            "- consegna: promessa in {} giorni, attesa in {}\n- approva: {}\n",
            f.consegna_promessa,
            f.consegna_attesa,
            f.approva.testo()
        );
    }
    t
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct IngressoFonte {
    documento: String,
}

fn leggi_fonte(valore: Value) -> Esito<(String, Value)> {
    let chiesto = ingresso::<IngressoFonte>(valore)?.documento;
    let documenti = demo::documenti();
    let Some(d) = documenti.iter().find(|d| d.nome == chiesto) else {
        let nomi: Vec<_> = documenti.iter().map(|d| d.nome.as_str()).collect();
        return Err(Errore(format!("Documento sconosciuto. Ci sono: {}.", nomi.join(", "))));
    };
    let righe: Vec<String> =
        std::iter::once(&d.colonne).filter(|c| !c.is_empty()).chain(&d.righe).map(|r| r.join(" | ")).collect();
    let testo = righe.join("\n");
    Ok((format!("{}\n\n{testo}", d.titolo), json!({ "documento": d.nome, "titolo": d.titolo, "testo": testo })))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct IngressoCollo {
    #[serde(default)]
    passaggi: Option<Vec<PassaggioScritto>>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PassaggioScritto {
    nome: String,
    tipo: Tipo,
    minuti_prima: i64,
    minuti_dopo: i64,
}

fn collo(valore: Value) -> Esito<(String, Value)> {
    let passaggi: Vec<Passaggio> = match ingresso::<IngressoCollo>(valore)?.passaggi {
        Some(scritti) => scritti
            .into_iter()
            .map(|p| Passaggio {
                nome: p.nome,
                tipo: p.tipo,
                minuti_prima: p.minuti_prima,
                minuti_dopo: p.minuti_dopo,
                interruttore: None,
            })
            .collect(),
        None => demo::passaggi().into_iter().map(|p| Passaggio { interruttore: None, ..p }).collect(),
    };
    let t = collo_di_bottiglia::calcola(&passaggi, &[])?;
    let testo = format!(
        "Prima: {} ({} di lavoro, {} di attesa).\nDopo: {} ({} di lavoro, {} di attesa).\n\
         Riduzione: {},{}%. Tolti {} di lavoro e {} di attesa.\nPassaggio più lungo dopo il cambiamento: {}.",
        formatta_minuti(t.prima), formatta_minuti(t.lavoro_prima), formatta_minuti(t.attesa_prima),
        formatta_minuti(t.dopo), formatta_minuti(t.lavoro_dopo), formatta_minuti(t.attesa_dopo),
        t.riduzione_decimi / 10, (t.riduzione_decimi % 10).abs(),
        formatta_minuti(t.lavoro_tolto), formatta_minuti(t.attesa_tolta), t.piu_lungo,
    );
    let dati = serde_json::to_value(&t).map_err(|e| Errore(e.to_string()))?;
    Ok((testo, dati))
}
