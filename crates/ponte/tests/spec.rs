//! I numeri promessi nel README, chiesti all'app come fanno browser e server.

use serde_json::{Value, json};

fn chiedi_con(richiesta: Value, allegato: &[u8]) -> Value {
    serde_json::from_str(&ponte::rispondi(richiesta.to_string().as_bytes(), allegato)).unwrap()
}

fn chiedi(richiesta: Value) -> Value {
    let r = chiedi_con(richiesta, &[]);
    assert!(r["errore"].is_null(), "{r}");
    r["ok"].clone()
}

fn pdf(nome: &str) -> Vec<u8> {
    std::fs::read(format!("{}/../../public/documenti/{nome}", env!("CARGO_MANIFEST_DIR"))).unwrap()
}

/// Legge i tre PDF veri e li confronta, come quando si trascinano nella pagina.
fn confronto_dai_pdf() -> Value {
    let letti: Vec<Value> = ["A", "B", "C"]
        .iter()
        .map(|l| {
            let nome = format!("Preventivo_Fornitore_{l}.pdf");
            let r = chiedi_con(json!({ "op": "leggi_pdf", "documento": nome }), &pdf(&nome))["ok"].clone();
            assert_eq!(r["conosciuto"], true);
            r["preventivo"].clone()
        })
        .collect();
    chiedi(json!({ "op": "confronta", "preventivi": letti }))
}

fn riga(f: &Value) -> (i64, i64, i64, i64, i64, String) {
    let n = |c: &str| f[c].as_i64().unwrap();
    (
        n("totale_cent"),
        n("trasporto_cent"),
        n("attrezzaggio_cent"),
        n("urgenze_cent"),
        n("costo_vero_cent"),
        f["semaforo"].as_str().unwrap().to_string(),
    )
}

#[test]
fn i_tre_pdf_danno_costo_vero_semaforo_e_consegna() {
    let c = confronto_dai_pdf();
    assert_eq!(c["consigliato"], "Fornitore B");
    let f = c["fornitori"].as_array().unwrap();
    assert_eq!(riga(&f[0]), (3_800_000, 190_000, 160_000, 450_000, 4_600_000, "rosso".into()));
    assert_eq!(riga(&f[1]), (4_120_000, 0, 0, 0, 4_120_000, "verde".into()));
    assert_eq!(riga(&f[2]), (4_250_000, 0, 0, 0, 4_250_000, "giallo".into()));
    let giorni: Vec<_> = f.iter().map(|f| (f["consegna_promessa"].clone(), f["consegna_attesa"].clone())).collect();
    assert_eq!(giorni, [(json!(15), json!(23)), (json!(30), json!(30)), (json!(25), json!(26))]);
    assert_eq!(f[0]["quota_ritardi_percento"], 75);
    assert_eq!((&f[2]["in_ritardo"], &f[2]["ordini"]), (&json!(0), &json!(2)));
    assert_eq!(f[0]["differenza_cent"], 480_000);
    assert!(f.iter().all(|f| f["approva"] == "responsabile acquisti"));
}

#[test]
fn ogni_fonte_porta_alla_riga_giusta() {
    let demo = chiedi(json!({ "op": "demo" }));
    let c = chiedi(json!({ "op": "confronta", "preventivi": demo["preventivi"] }));
    let testo = |fornitore: usize, voce: &str| {
        let fonte = &c["fornitori"][fornitore]["fonti"][voce];
        let d = demo["documenti"].as_array().unwrap().iter().find(|d| d["nome"] == fonte["documento"]).unwrap();
        let righe = fonte["righe"].as_array().unwrap();
        assert!(!righe.is_empty(), "{voce} senza righe");
        righe.iter().map(|i| d["righe"][i.as_u64().unwrap() as usize].to_string()).collect::<Vec<_>>().join(" ")
    };
    assert!(testo(0, "prezzo").contains("38.000,00 €"));
    assert!(testo(0, "consegna").contains("15 giorni"));
    assert!(testo(0, "trasporto").contains("Brescia") && testo(0, "trasporto").contains("1.900 €"));
    assert!(testo(0, "attrezzaggio").contains("1.600 € per ogni codice"));
    assert!(!testo(0, "attrezzaggio").contains("Termini di consegna"));
    let storico = testo(0, "storico");
    assert!(["A-101", "A-117", "A-133", "A-149"].iter().all(|o| storico.contains(o)));
    assert!(testo(1, "trasporto").contains("franco destino"));
    assert!(testo(2, "attrezzaggio").contains("compreso nel prezzo"));
}

#[test]
fn il_testo_dei_documenti_e_quello_dei_pdf() {
    let demo = chiedi(json!({ "op": "demo" }));
    let con_pdf: Vec<_> = demo["documenti"].as_array().unwrap().iter().filter(|d| !d["file"].is_null()).collect();
    assert_eq!(con_pdf.len(), 6);
    for d in con_pdf {
        let r = chiedi_con(json!({ "op": "leggi_pdf", "documento": "x" }), &pdf(d["file"].as_str().unwrap()));
        assert_eq!(r["ok"]["righe"], d["righe"], "{}: lancia strumenti/genera-testi.sh", d["nome"]);
    }
}

#[test]
fn un_fornitore_scritto_a_mano() {
    let d = json!({ "fornitore": "Fornitore D", "totale_euro": 39_000, "consegna_giorni": 20, "storico":
        { "ordini": 10, "in_ritardo": 4, "giorni_medi_ritardo": 8, "urgenze_totali_euro": 24_000 } });
    let f = &chiedi(json!({ "op": "confronta", "manuali": [d] }))["fornitori"][0];
    assert_eq!(f["costo_vero_cent"], 4_140_000);
    assert_eq!(f["quota_ritardi_percento"], 40);
    assert_eq!(f["semaforo"], "rosso");
    assert_eq!(f["consegna_attesa"], 23);
}

#[test]
fn la_firma_della_direzione_parte_da_cinquantamila_euro() {
    let approva = |euro: f64| {
        let m = json!([{ "fornitore": "X", "totale_euro": euro, "consegna_giorni": 1 }]);
        chiedi(json!({ "op": "confronta", "manuali": m }))["fornitori"][0]["approva"].clone()
    };
    assert_eq!(approva(49_999.99), "responsabile acquisti");
    assert_eq!(approva(50_000.0), "direzione");
}

#[test]
fn il_venti_per_cento_esatto_non_e_rosso_e_senza_storico_si_dice() {
    let m = json!([
        { "fornitore": "Al limite", "totale_euro": 100, "consegna_giorni": 1, "storico": { "ordini": 5, "in_ritardo": 1 } },
        { "fornitore": "Nuovo", "totale_euro": 200, "consegna_giorni": 1 },
    ]);
    let f = chiedi(json!({ "op": "confronta", "manuali": m }))["fornitori"].clone();
    assert_eq!((&f[0]["semaforo"], &f[1]["semaforo"]), (&json!("verde"), &json!("giallo")));
    assert!(f[1]["quota_ritardi_percento"].is_null());
}

#[test]
fn il_calcolatore_con_ogni_interruttore() {
    let passaggi = chiedi(json!({ "op": "demo" }))["passaggi"].clone();
    let tempi = |accesi: &[u8]| chiedi(json!({ "op": "tempi", "passaggi": passaggi, "accesi": accesi }));
    for (accesi, minuti) in [
        (&[][..], 26 * 60 + 30),
        (&[1], 25 * 60 + 50),
        (&[2], 20 * 60 + 10),
        (&[3], 10 * 60 + 30),
        (&[1, 2], 19 * 60 + 30),
        (&[1, 2, 3], 3 * 60 + 30),
    ] {
        assert_eq!(tempi(accesi)["dopo"], minuti, "interruttori {accesi:?}");
    }
    let oggi = tempi(&[]);
    assert_eq!((&oggi["lavoro_prima"], &oggi["attesa_prima"]), (&json!(150), &json!(1440)));
    assert_eq!(oggi["piu_lungo"], "Firma del responsabile");
    assert_eq!(tempi(&[1])["riduzione_decimi"], 25);
    let tutti = tempi(&[1, 2, 3]);
    assert_eq!(tutti["riduzione_decimi"], 868);
    assert_eq!((&tutti["lavoro_tolto"], &tutti["attesa_tolta"]), (&json!(120), &json!(1260)));
}

#[test]
fn gli_ingressi_sbagliati_danno_un_messaggio() {
    let uno = |m: Value| json!({ "op": "confronta", "manuali": m });
    let x = |campo: &str, v: Value| {
        let mut o = json!({ "fornitore": "X", "totale_euro": 1, "consegna_giorni": 1 });
        o[campo] = v;
        uno(json!([o]))
    };
    let p = |prima: i64| json!([{ "nome": "P", "tipo": "lavoro", "minuti_prima": prima, "minuti_dopo": 0 }]);
    for sbagliata in [
        uno(json!([])),
        x("totale_euro", json!(0)),
        x("totale_euro", json!(-5)),
        x("totale_euro", json!(1e300)),
        x("trasporto_euro", json!(-1)),
        x("fornitore", json!("  ")),
        x("consegna_giorni", json!(4_000_000_000_u32)),
        x("storico", json!({ "ordini": 2, "in_ritardo": 3 })),
        x("storico", json!({ "ordini": 4_000_000_000_u32, "in_ritardo": 4_000_000_000_u32, "giorni_medi_ritardo": 9 })),
        uno(json!([{ "fornitore": "X", "totale_euro": 1, "consegna_giorni": 1 }, { "fornitore": "X", "totale_euro": 2, "consegna_giorni": 1 }])),
        json!({ "op": "tempi", "passaggi": [], "accesi": [] }),
        json!({ "op": "tempi", "passaggi": p(-1), "accesi": [] }),
        json!({ "op": "tempi", "passaggi": p(i64::MAX), "accesi": [] }),
        json!({ "op": "boh" }),
    ] {
        let r = chiedi_con(sbagliata.clone(), &[]);
        assert!(r["errore"].as_str().is_some_and(|e| !e.is_empty()), "{sbagliata} -> {r}");
    }
}

fn mcp(corpo: Value) -> Value {
    chiedi(json!({ "op": "mcp", "corpo": corpo.to_string() }))
}

fn strumento(nome: &str, argomenti: Value) -> Value {
    let r = mcp(json!({ "jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": { "name": nome, "arguments": argomenti } }));
    assert_eq!((&r["stato"], &r["corpo"]["id"]), (&json!(200), &json!(7)));
    r["corpo"]["result"].clone()
}

#[test]
fn mcp_si_presenta_ed_elenca_tre_strumenti() {
    let r = mcp(json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": { "protocolVersion": "2025-06-18" } }));
    assert_eq!(r["corpo"]["result"]["protocolVersion"], "2025-06-18");
    let r = mcp(json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": { "protocolVersion": "1999-01-01" } }));
    assert_eq!(r["corpo"]["result"]["protocolVersion"], "2025-11-25");
    let r = mcp(json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }));
    assert_eq!((&r["stato"], &r["corpo"]), (&json!(202), &Value::Null));
    let r = mcp(json!({ "jsonrpc": "2.0", "id": "a", "method": "tools/list" }));
    let nomi: Vec<_> = r["corpo"]["result"]["tools"].as_array().unwrap().iter().map(|t| t["name"].clone()).collect();
    assert_eq!(nomi, ["confronta_preventivi", "leggi_fonte", "calcola_collo_di_bottiglia"]);
}

#[test]
fn mcp_e_browser_danno_gli_stessi_numeri() {
    let r = strumento("confronta_preventivi", json!({}));
    let dati = &r["structuredContent"];
    assert_eq!(dati["consigliato"], "Fornitore B");
    let browser = confronto_dai_pdf();
    for (m, b) in dati["fornitori"].as_array().unwrap().iter().zip(browser["fornitori"].as_array().unwrap()) {
        assert_eq!(m["costo_vero_euro"].as_f64().unwrap() * 100.0, b["costo_vero_cent"].as_f64().unwrap());
        assert_eq!(m["semaforo"], b["semaforo"]);
        assert!(m["voci"].as_array().unwrap().iter().all(|v| !v["fonte"]["testo"].as_str().unwrap().is_empty()));
    }
    let testo = r["content"][0]["text"].as_str().unwrap();
    for atteso in ["46.000 €, ROSSO", "41.200 €, VERDE", "42.500 €, GIALLO", "3 su 4 (75%)"] {
        assert!(testo.contains(atteso), "manca {atteso} in:\n{testo}");
    }
    let testo = strumento("calcola_collo_di_bottiglia", json!({}))["content"][0]["text"].to_string();
    assert!(testo.contains("26 h 30") && testo.contains("3 h 30") && testo.contains("86,8%"), "{testo}");
    let testo = strumento("leggi_fonte", json!({ "documento": "condizioni-fornitore-a" }))["content"][0]["text"].to_string();
    assert!(testo.contains("franco fabbrica"));
}

#[test]
fn mcp_regge_le_richieste_sbagliate() {
    assert_eq!(strumento("leggi_fonte", json!({ "documento": "../.env" }))["isError"], true);
    assert_eq!(strumento("confronta_preventivi", json!({ "preventivi": [] }))["isError"], true);
    assert_eq!(strumento("confronta_preventivi", json!({ "sconto": 5 }))["isError"], true);
    let r = mcp(json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": "rm" } }));
    assert_eq!(r["corpo"]["error"]["code"], -32602);
    assert_eq!(mcp(json!({ "jsonrpc": "2.0", "id": 1, "method": "boh" }))["corpo"]["error"]["code"], -32601);
    assert_eq!(mcp(json!([]))["stato"], 400);
    let grezza = |c: String| chiedi(json!({ "op": "mcp", "corpo": c }));
    assert_eq!(grezza("{".into())["stato"], 400);
    assert_eq!(grezza("x".repeat(70_000))["stato"], 413);
}

#[test]
fn un_ipotesi_cambia_solo_la_voce_chiesta() {
    let demo = chiedi(json!({ "op": "demo" }));
    let con = |ipotesi: Value| {
        chiedi_con(json!({ "op": "confronta", "preventivi": demo["preventivi"], "ipotesi": ipotesi }), &[])
    };
    let c = con(json!([{ "fornitore": "Fornitore A", "attrezzaggio_euro": 0 }]))["ok"].clone();
    let a = &c["fornitori"][0];
    assert_eq!(riga(a), (3_800_000, 190_000, 0, 450_000, 4_440_000, "rosso".into()));
    assert!(a["fonti"]["attrezzaggio"].is_null() && !a["fonti"]["trasporto"].is_null());
    assert_eq!(c["consigliato"], "Fornitore B");
    let c = con(json!([{ "fornitore": "Fornitore C", "totale_euro": 41_000 }]))["ok"].clone();
    assert_eq!(c["consigliato"], "Fornitore C");
    assert!(con(json!([{ "fornitore": "Fornitore Z", "totale_euro": 1 }]))["errore"].as_str().unwrap().contains("Fornitore Z"));
    assert!(con(json!([{ "fornitore": "Fornitore A", "trasporto_euro": -5 }]))["errore"].is_string());
}

/// I tre preventivi con una regola cambiata.
fn con_regola(chiave: &str, valore: i64) -> Value {
    let demo = chiedi(json!({ "op": "demo" }));
    let mut regole = demo["regole"].clone();
    regole[chiave] = json!(valore);
    chiedi_con(json!({ "op": "confronta", "preventivi": demo["preventivi"], "regole": regole }), &[])
}

#[test]
fn le_regole_cambiate_cambiano_il_risultato() {
    let semafori = |r: &Value| {
        r["ok"]["fornitori"].as_array().unwrap().iter().map(|f| f["semaforo"].as_str().unwrap().to_string()).collect::<Vec<_>>()
    };
    // Con il 75% di ritardi ammessi A non è più rosso, ma costa ancora di più. «Più del» esclude il valore esatto.
    assert_eq!(semafori(&con_regola("quota_ritardi_percento", 75)), ["giallo", "verde", "giallo"]);
    assert_eq!(semafori(&con_regola("quota_ritardi_percento", 74)), ["rosso", "verde", "giallo"]);
    // Senza tolleranza anche il giorno di ritardo di C conta: 1 ordine su 2.
    assert_eq!(semafori(&con_regola("giorni_tolleranza", 0)), ["rosso", "verde", "rosso"]);
    let approva = |cent| con_regola("soglia_firma_cent", cent)["ok"]["fornitori"][1]["approva"].clone();
    assert_eq!((approva(4_120_000), approva(4_120_001)), (json!("direzione"), json!("responsabile acquisti")));
    // Un pezzo più leggero cambia fascia nella tabella dei corrieri.
    assert_ne!(con_regola("peso_pezzo_grammi", 1_500)["ok"]["fornitori"][0]["trasporto_cent"], 190_000);
}

#[test]
fn le_regole_sbagliate_si_rifiutano() {
    for (chiave, valore) in [
        ("quota_ritardi_percento", 101),
        ("giorni_tolleranza", 366),
        ("giorni_tolleranza", -1),
        ("soglia_firma_cent", -1),
        ("peso_pezzo_grammi", 0),
        ("inventata", 1),
    ] {
        assert!(con_regola(chiave, valore)["errore"].is_string(), "{chiave} = {valore}");
    }
}

#[test]
fn il_documento_delle_regole_mostra_i_valori_usati() {
    let demo = chiedi(json!({ "op": "demo" }));
    let mut regole = demo["regole"].clone();
    let partenza = chiedi(json!({ "op": "regole", "regole": regole }));
    assert!(demo["documenti"].as_array().unwrap().contains(&partenza));
    let valori = |d: &Value| d["righe"].as_array().unwrap().iter().map(|r| r[1].as_str().unwrap().to_string()).collect::<Vec<_>>();
    assert_eq!(valori(&partenza), ["20%", "5 giorni", "50.000 €", "2.400 g"]);
    regole["soglia_firma_cent"] = json!(4_000_000);
    regole["giorni_tolleranza"] = json!(1);
    assert_eq!(valori(&chiedi(json!({ "op": "regole", "regole": regole }))), ["20%", "1 giorno", "40.000 €", "2.400 g"]);
}

fn file(percorso: &str) -> Vec<u8> {
    std::fs::read(format!("{}/../../{percorso}", env!("CARGO_MANIFEST_DIR"))).unwrap()
}

fn excel(percorso: &str) -> Value {
    chiedi_con(json!({ "op": "leggi_excel" }), &file(percorso))
}

const ESEMPIO: &str = "public/documenti/Dati_Concessionario_Aurelia.xlsx";

#[test]
fn l_excel_di_esempio_ha_gli_stessi_dati_dell_app() {
    let letto = excel(ESEMPIO)["ok"].clone();
    assert_eq!(letto["avvisi"], json!([]));
    assert_eq!(letto["tabelle"], serde_json::to_value(demo::tabelle()).unwrap(), "lancia strumenti/genera_excel.py");
    let preventivi = chiedi(json!({ "op": "demo" }))["preventivi"].clone();
    let c = chiedi(json!({ "op": "confronta", "preventivi": preventivi, "dati": letto["tabelle"] }));
    let f = c["fornitori"].as_array().unwrap();
    assert_eq!(riga(&f[0]), (3_800_000, 190_000, 160_000, 450_000, 4_600_000, "rosso".into()));
    assert_eq!(c["consigliato"], "Fornitore B");
    // Le fonti portano alle righe delle tabelle caricate.
    let documenti = chiedi(json!({ "op": "dati", "dati": letto["tabelle"] }));
    for (voce, atteso) in [("trasporto", "1.900 €"), ("attrezzaggio", "1.600 €"), ("storico", "A-101")] {
        let fonte = &f[0]["fonti"][voce];
        let d = documenti.as_array().unwrap().iter().find(|d| d["nome"] == fonte["documento"]).unwrap();
        let prima = fonte["righe"][0].as_u64().unwrap() as usize;
        assert!(d["righe"][prima].to_string().contains(atteso), "{voce}: {}", d["righe"][prima]);
    }
}

#[test]
fn l_excel_di_un_altra_azienda() {
    let letto = excel("prove/excel/altra-azienda.xlsx")["ok"].clone();
    let avvisi = letto["avvisi"].to_string();
    assert!(avvisi.contains("Officina Sud") && avvisi.contains("non contati nello storico: 1"), "{avvisi}");
    let dati = &letto["tabelle"];
    assert_eq!(dati["consegne"].as_array().unwrap().len(), 3);
    let preventivi = chiedi(json!({ "op": "demo" }))["preventivi"].clone();
    let con = |p: Value, m: Value| chiedi_con(json!({ "op": "confronta", "preventivi": p, "manuali": m, "dati": dati }), &[]);
    let a = con(json!([preventivi[0]]), json!([]))["ok"]["fornitori"][0].clone();
    assert_eq!(riga(&a), (3_800_000, 210_000, 200_000, 50_000, 4_260_000, "rosso".into()));
    assert!(con(json!([preventivi[1]]), json!([]))["errore"].as_str().unwrap().contains("Fornitore B"));
    // Lo stesso preventivo scritto a mano: trasporto, attrezzaggio e storico li mette l'archivio.
    let a_mano = |quantita: u32| {
        json!([{ "fornitore": "fornitore a", "totale_euro": 38_000, "consegna_giorni": 15, "quantita": quantita }])
    };
    let m = con(json!([]), a_mano(1000))["ok"]["fornitori"][0].clone();
    assert_eq!((&m["fornitore"], riga(&m)), (&json!("Fornitore A"), riga(&a)));
    assert!(m["fonti"]["prezzo"].is_null() && !m["fonti"]["trasporto"].is_null());
    assert!(con(json!([]), a_mano(0))["errore"].is_string());
    assert!(con(json!([]), a_mano(5000))["errore"].as_str().unwrap().contains("tabella corrieri"));
    let nome = |n: &str| chiedi(json!({ "op": "riconosci", "nome": n, "dati": dati }));
    assert_eq!(nome("OFFICINA NORD S.r.l."), "Officina Nord");
    assert!(nome("Fornitore").is_null() && nome("Fornitore B").is_null());
}

#[test]
fn un_excel_sbagliato_dice_dove_correggere() {
    let errore = excel("prove/excel/da-correggere.xlsx")["errore"].as_str().unwrap().to_string();
    for atteso in [
        "Fornitori, riga 2, Resa: scrivi «Franco fabbrica»",
        "Fornitori, riga 3, Attrezzaggio: manca. Se è zero, scrivi 0.",
        "Consegne, riga 2, Consegna effettiva: scrivi una data",
        "Foglio «Corrieri»: manca la colonna Prezzo.",
    ] {
        assert!(errore.contains(atteso), "manca «{atteso}» in:\n{errore}");
    }
    let pdf = excel("public/documenti/Preventivo_Fornitore_A.pdf");
    assert!(pdf["errore"].as_str().unwrap().contains(".xlsx"), "{pdf}");
}

#[test]
fn i_dati_salvati_nel_browser_si_ricontrollano() {
    let buoni = serde_json::to_value(demo::tabelle()).unwrap();
    for (dove, valore) in [
        ("/fornitori", json!([])),
        ("/fornitori/0/nome", json!(" ")),
        ("/fornitori/0/nome", json!("fornitore b")),
        ("/fornitori/0/resa", json!("gratis")),
        ("/fornitori/0/attrezzaggio_cent", json!(-1)),
        ("/fornitori/0/sede", json!("x".repeat(500))),
        ("/consegne/0/effettiva", json!("ieri")),
        ("/consegne/0/effettiva", json!("2036-02-20")),
        ("/consegne/0/urgenze_cent", json!(i64::MAX)),
        ("/corrieri/0/fino_a_kg", json!(0)),
        ("/corrieri/0/fino_a_kg", json!(1500)),
    ] {
        let mut dati = buoni.clone();
        *dati.pointer_mut(dove).unwrap() = valore.clone();
        let r = chiedi_con(json!({ "op": "dati", "dati": dati }), &[]);
        assert!(r["errore"].is_string(), "{dove} = {valore}");
    }
    assert!(chiedi_con(json!({ "op": "dati", "dati": buoni }), &[])["errore"].is_null());
}
