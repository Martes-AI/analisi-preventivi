//! I dati di esempio di Concessionario Aurelia, un'azienda inventata.
//!
//! I file in `dati/` finiscono dentro il programma in compilazione: non c'è un database da gestire.

use motore::archivio::{Archivio, Condizioni, Consegna, Corriere, Preventivo};
use motore::collo_di_bottiglia::{Passaggio, Tipo};
use motore::preventivi::{Fonte, Regole};
use motore::{formatta_euro, giorni};
use serde::Serialize;

pub const AZIENDA: &str = "Concessionario Aurelia";
const CONSEGNE: &str = "storico-consegne";
const CORRIERI: &str = "tabella-corrieri";

/// Un documento che si può aprire per controllare un numero.
#[derive(Debug, Clone, Serialize)]
pub struct Documento {
    pub nome: String,
    pub titolo: String,
    /// L'originale da scaricare, se è un PDF.
    pub file: Option<String>,
    /// I nomi delle colonne, se è una tabella.
    pub colonne: Vec<String>,
    pub righe: Vec<Vec<String>>,
}

macro_rules! dati {
    ($file:literal) => {
        include_str!(concat!("../../../dati/", $file))
    };
}

const PREVENTIVI: [(&str, &str, &str); 3] = [
    ("Fornitore A", "Preventivo_Fornitore_A.pdf", dati!("documenti/preventivo-fornitore-a.tsv")),
    ("Fornitore B", "Preventivo_Fornitore_B.pdf", dati!("documenti/preventivo-fornitore-b.tsv")),
    ("Fornitore C", "Preventivo_Fornitore_C.pdf", dati!("documenti/preventivo-fornitore-c.tsv")),
];
const CONDIZIONI: [(&str, &str, &str); 3] = [
    ("Fornitore A", "Condizioni_generali_Fornitore_A.pdf", dati!("documenti/condizioni-fornitore-a.tsv")),
    ("Fornitore B", "Condizioni_generali_Fornitore_B.pdf", dati!("documenti/condizioni-fornitore-b.tsv")),
    ("Fornitore C", "Condizioni_generali_Fornitore_C.pdf", dati!("documenti/condizioni-fornitore-c.tsv")),
];

/// Le righe di un CSV con il punto e virgola, senza l'intestazione.
fn righe_csv(csv: &'static str) -> impl Iterator<Item = Vec<&'static str>> {
    csv.lines().skip(1).filter(|r| !r.is_empty()).map(|r| r.split(';').collect())
}

/// I file in `dati/` li controllano i test: un numero sbagliato qui è un errore di chi li ha scritti.
fn intero<T: std::str::FromStr>(campo: &str) -> T {
    campo.parse().unwrap_or_else(|_| panic!("dati/: «{campo}» non è un numero"))
}

fn cent(campo: &str) -> i64 {
    intero::<i64>(campo) * 100
}

fn righe_tsv(tsv: &str) -> Vec<Vec<String>> {
    tsv.lines().map(|r| r.split('\t').map(str::to_string).collect()).collect()
}

fn slug(prefisso: &str, fornitore: &str) -> String {
    format!("{prefisso}-{}", fornitore.to_lowercase().replace(' ', "-"))
}

fn stringhe(v: &[&str]) -> Vec<String> {
    v.iter().map(|s| (*s).to_string()).collect()
}

/// `2026-02-10` diventa `10/02/2026`.
fn data_italiana(iso: &str) -> String {
    iso.rsplit('-').collect::<Vec<_>>().join("/")
}

/// Le righe dell'articolo `n` delle condizioni generali: il titolo e il testo che segue.
fn articolo(righe: &[Vec<String>], n: &str) -> Vec<usize> {
    let titolo = |r: &Vec<String>| {
        r[0].split_once(". ").is_some_and(|(p, _)| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()))
    };
    let Some(inizio) = righe.iter().position(|r| r[0].starts_with(&format!("{n}. "))) else {
        return Vec::new();
    };
    let fine = righe[inizio + 1..].iter().position(titolo).map_or(righe.len(), |i| inizio + 1 + i);
    (inizio..fine).collect()
}

pub fn documenti() -> Vec<Documento> {
    let pdf = |prefisso: &str, nome: &str, (fornitore, file, testo): &(&str, &str, &str)| Documento {
        nome: slug(prefisso, fornitore),
        titolo: format!("{nome} {fornitore}"),
        file: Some((*file).to_string()),
        colonne: Vec::new(),
        righe: righe_tsv(testo),
    };
    let tabella = |nome: &str, titolo: &str, colonne: &[&str], righe| Documento {
        nome: nome.to_string(),
        titolo: titolo.to_string(),
        file: None,
        colonne: stringhe(colonne),
        righe,
    };
    let mut tutti: Vec<Documento> = PREVENTIVI.iter().map(|p| pdf("preventivo", "Preventivo", p)).collect();
    tutti.extend(CONDIZIONI.iter().map(|c| pdf("condizioni", "Condizioni generali", c)));
    tutti.push(tabella(
        CONSEGNE,
        "Storico delle consegne 2026",
        &["Fornitore", "Ordine", "Articolo", "Prevista", "Arrivata", "Ritardo", "Urgenze"],
        righe_csv(dati!("consegne.csv"))
            .map(|r| {
                let ritardo = giorni::ritardo(r[3], r[4]).expect("dati/consegne.csv: data non valida");
                let ritardo = if ritardo == 1 { "1 giorno".into() } else { format!("{ritardo} giorni") };
                let (prevista, arrivata) = (data_italiana(r[3]), data_italiana(r[4]));
                stringhe(&[r[0], r[1], r[2], &prevista, &arrivata, &ritardo, &formatta_euro(cent(r[6]))])
            })
            .collect(),
    ));
    tutti.push(tabella(
        CORRIERI,
        "Tabella corrieri",
        &["Partenza", "Arrivo", "Oltre kg", "Fino a kg", "Prezzo"],
        righe_csv(dati!("corrieri.csv"))
            .map(|r| stringhe(&[r[0], r[1], r[2], r[3], &formatta_euro(cent(r[4]))]))
            .collect(),
    ));
    tutti.push(documento_regole(&regole()));
    tutti
}

/// Le regole come documento da leggere, con i valori che si stanno usando.
pub fn documento_regole(regole: &Regole) -> Documento {
    let giorni = regole.giorni_tolleranza;
    let valore = |chiave: &str| match chiave {
        "quota_ritardi_percento" => format!("{}%", regole.quota_ritardi_percento),
        "giorni_tolleranza" => format!("{giorni} {}", if giorni == 1 { "giorno" } else { "giorni" }),
        "soglia_firma_euro" => formatta_euro(regole.soglia_firma_cent),
        // Stesso modo di scrivere le migliaia degli euro: 2.400 g.
        "peso_pezzo_grammi" => formatta_euro(i64::from(regole.peso_pezzo_grammi) * 100).replace('€', "g"),
        altra => panic!("dati/regole.csv: «{altra}» non ha un valore"),
    };
    Documento {
        nome: "regole-acquisti".into(),
        titolo: "Regole dell'ufficio acquisti".into(),
        file: None,
        colonne: stringhe(&["Regola", "Valore", "Come si usa"]),
        righe: righe_csv(dati!("regole.csv")).map(|r| stringhe(&[r[1], &valore(r[0]), r[4]])).collect(),
    }
}

fn regola(chiave: &str) -> &'static str {
    righe_csv(dati!("regole.csv"))
        .find(|r| r[0] == chiave)
        .unwrap_or_else(|| panic!("dati/regole.csv: manca «{chiave}»"))[2]
}

/// Nome, unità e spiegazione di ogni regola, per il pannello che le modifica.
#[derive(Debug, Clone, Serialize)]
pub struct VoceRegola {
    pub chiave: &'static str,
    pub nome: &'static str,
    pub unita: &'static str,
    pub come_si_usa: &'static str,
}

pub fn voci_regole() -> Vec<VoceRegola> {
    righe_csv(dati!("regole.csv"))
        .map(|r| VoceRegola { chiave: r[0], nome: r[1], unita: r[3], come_si_usa: r[4] })
        .collect()
}

/// Le regole di partenza.
pub fn regole() -> Regole {
    Regole {
        quota_ritardi_percento: intero(regola("quota_ritardi_percento")),
        giorni_tolleranza: intero(regola("giorni_tolleranza")),
        soglia_firma_cent: cent(regola("soglia_firma_euro")),
        peso_pezzo_grammi: intero(regola("peso_pezzo_grammi")),
    }
}

pub fn archivio() -> Archivio {
    let documenti = documenti();
    let fonte = |nome: &str, n: &str| {
        let d = documenti.iter().find(|d| d.nome == nome).expect("dati/fornitori.csv: documento sconosciuto");
        Fonte { documento: nome.to_string(), righe: articolo(&d.righe, n) }
    };
    Archivio {
        condizioni: righe_csv(dati!("fornitori.csv"))
            .map(|r| Condizioni {
                fornitore: r[0].into(),
                sede: r[1].into(),
                resa: r[2].into(),
                attrezzaggio_cent: cent(r[3]),
                fonte_resa: fonte(r[4], r[5]),
                fonte_attrezzaggio: fonte(r[4], r[6]),
            })
            .collect(),
        consegne: righe_csv(dati!("consegne.csv"))
            .map(|r| Consegna {
                fornitore: r[0].into(),
                prevista: r[3].into(),
                effettiva: r[4].into(),
                urgenze_cent: cent(r[6]),
            })
            .collect(),
        corrieri: righe_csv(dati!("corrieri.csv"))
            .map(|r| Corriere {
                partenza: r[0].into(),
                oltre_kg: intero(r[2]),
                fino_a_kg: intero(r[3]),
                prezzo_cent: cent(r[4]),
            })
            .collect(),
        regole: regole(),
        documento_consegne: CONSEGNE.into(),
        documento_corrieri: CORRIERI.into(),
    }
}

/// I passaggi di esempio del Calcolatore.
pub fn passaggi() -> Vec<Passaggio> {
    righe_csv(dati!("passaggi.csv"))
        .map(|r| Passaggio {
            nome: r[0].into(),
            tipo: if r[1] == "attesa" { Tipo::Attesa } else { Tipo::Lavoro },
            minuti_prima: intero(r[2]),
            minuti_dopo: intero(r[3]),
            interruttore: Some(intero(r[4])),
        })
        .collect()
}

/// I tre preventivi di esempio, letti dal testo dei loro PDF con la funzione `leggi`.
///
/// La lettura arriva da fuori per non legare questi dati alla libreria dei PDF.
pub fn preventivi<E: std::fmt::Debug>(
    leggi: impl Fn(&str, &[Vec<String>]) -> Result<Preventivo, E>,
) -> Vec<Preventivo> {
    PREVENTIVI
        .iter()
        .map(|(fornitore, _, testo)| {
            leggi(&slug("preventivo", fornitore), &righe_tsv(testo)).expect("dati/documenti: preventivo illeggibile")
        })
        .collect()
}
