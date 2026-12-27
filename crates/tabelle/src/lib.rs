//! Le tabelle dell'azienda: fornitori, consegne e corrieri.
//!
//! Arrivano dai dati di esempio oppure dal file Excel di chi usa l'app. In tutti e due i casi
//! passano da `controlla` prima di un conto e si possono aprire come documenti.

mod excel;
mod xlsx;

pub use excel::{Letto, leggi};

use motore::archivio::{Archivio, Condizioni, Consegna, Corriere, FRANCO_FABBRICA};
use motore::preventivi::{Fonte, Regole};
use motore::{Errore, Esito, MASSIMO_CENT, formatta_euro, giorni};
use serde::{Deserialize, Serialize};

pub const FRANCO_DESTINO: &str = "Franco destino";
pub const FORNITORI: &str = "fornitori";
pub const CONSEGNE: &str = "storico-consegne";
pub const CORRIERI: &str = "tabella-corrieri";

const MASSIMO_FORNITORI: usize = 500;
const MASSIMO_CONSEGNE: usize = 5_000;
const MASSIMO_CORRIERI: usize = 1_000;
const MASSIMO_TESTO: usize = 120;
/// Un ritardo più lungo è quasi sempre un anno scritto male.
const MASSIMO_RITARDO: u32 = 730;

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

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RigaFornitore {
    pub nome: String,
    pub sede: String,
    pub resa: String,
    pub attrezzaggio_cent: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RigaConsegna {
    pub fornitore: String,
    pub ordine: String,
    pub articolo: String,
    pub prevista: String,
    pub effettiva: String,
    pub urgenze_cent: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RigaCorriere {
    pub partenza: String,
    pub arrivo: String,
    pub oltre_kg: u32,
    pub fino_a_kg: u32,
    pub prezzo_cent: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Tabelle {
    pub fornitori: Vec<RigaFornitore>,
    pub consegne: Vec<RigaConsegna>,
    pub corrieri: Vec<RigaCorriere>,
}

fn no<T>(testo: impl Into<String>) -> Esito<T> {
    Err(Errore(testo.into()))
}

/// `2026-02-10` diventa `10/02/2026`.
fn data_italiana(iso: &str) -> String {
    iso.rsplit('-').collect::<Vec<_>>().join("/")
}

fn tabella(nome: &str, titolo: &str, colonne: &[&str], righe: Vec<Vec<String>>) -> Documento {
    Documento {
        nome: nome.into(),
        titolo: titolo.into(),
        file: None,
        colonne: colonne.iter().map(|c| (*c).to_string()).collect(),
        righe,
    }
}

impl Tabelle {
    /// I dati possono arrivare anche dal browser, dove chiunque li può cambiare: si ricontrolla tutto.
    pub fn controlla(&self) -> Esito<()> {
        for (foglio, righe, massimo) in [
            ("Fornitori", self.fornitori.len(), MASSIMO_FORNITORI),
            ("Consegne", self.consegne.len(), MASSIMO_CONSEGNE),
            ("Corrieri", self.corrieri.len(), MASSIMO_CORRIERI),
        ] {
            if righe > massimo {
                return no(format!("Il foglio {foglio} ha {righe} righe: al massimo {massimo}."));
            }
        }
        if self.fornitori.is_empty() {
            return no("Il foglio Fornitori è vuoto: serve almeno un fornitore.");
        }
        let importo = |cent: i64, cosa: &str| match cent {
            0..=MASSIMO_CENT => Ok(()),
            _ => no(format!("{cosa}: importo non valido.")),
        };
        let testi = self
            .fornitori
            .iter()
            .flat_map(|f| [&f.nome, &f.sede])
            .chain(self.consegne.iter().flat_map(|c| [&c.fornitore, &c.ordine, &c.articolo]))
            .chain(self.corrieri.iter().flat_map(|c| [&c.partenza, &c.arrivo]));
        if let Some(lungo) = testi.into_iter().find(|t| t.chars().count() > MASSIMO_TESTO) {
            let inizio: String = lungo.chars().take(40).collect();
            return no(format!("«{inizio}…» è troppo lungo: al massimo {MASSIMO_TESTO} caratteri."));
        }
        for (i, f) in self.fornitori.iter().enumerate() {
            if f.nome.trim().is_empty() {
                return no("Nel foglio Fornitori manca un nome.");
            }
            if self.fornitori[..i].iter().any(|p| p.nome.to_lowercase() == f.nome.to_lowercase()) {
                return no(format!("{} compare due volte nel foglio Fornitori.", f.nome));
            }
            if f.resa != FRANCO_FABBRICA && f.resa != FRANCO_DESTINO {
                return no(format!("{}: la resa può essere «{FRANCO_FABBRICA}» o «{FRANCO_DESTINO}».", f.nome));
            }
            importo(f.attrezzaggio_cent, &format!("{}, attrezzaggio", f.nome))?;
        }
        for c in &self.consegne {
            let quale = format!("Consegna {} di {}", c.ordine, c.fornitore);
            if giorni::ritardo(&c.prevista, &c.effettiva)? > MASSIMO_RITARDO {
                return no(format!("{quale}: più di due anni di ritardo, controlla le date."));
            }
            importo(c.urgenze_cent, &quale)?;
        }
        for (i, c) in self.corrieri.iter().enumerate() {
            if c.oltre_kg >= c.fino_a_kg {
                return no(format!("Corrieri da {}: «oltre kg» deve essere più basso di «fino a kg».", c.partenza));
            }
            importo(c.prezzo_cent, &format!("Corrieri da {}", c.partenza))?;
            let doppia = |p: &RigaCorriere| {
                p.partenza == c.partenza && p.oltre_kg < c.fino_a_kg && c.oltre_kg < p.fino_a_kg
            };
            if self.corrieri[..i].iter().any(doppia) {
                return no(format!(
                    "Corrieri da {}: ci sono due prezzi per lo stesso peso. Tieni una destinazione sola.",
                    c.partenza
                ));
            }
        }
        Ok(())
    }

    /// Tutto quello che serve ai conti. La fonte di resa e attrezzaggio è la riga del fornitore.
    pub fn archivio(&self, regole: Regole) -> Archivio {
        Archivio {
            condizioni: self
                .fornitori
                .iter()
                .enumerate()
                .map(|(i, f)| {
                    let riga = Fonte { documento: FORNITORI.into(), righe: vec![i] };
                    Condizioni {
                        fornitore: f.nome.clone(),
                        sede: f.sede.clone(),
                        resa: f.resa.clone(),
                        attrezzaggio_cent: f.attrezzaggio_cent,
                        fonte_resa: riga.clone(),
                        fonte_attrezzaggio: riga,
                    }
                })
                .collect(),
            consegne: self
                .consegne
                .iter()
                .map(|c| Consegna {
                    fornitore: c.fornitore.clone(),
                    prevista: c.prevista.clone(),
                    effettiva: c.effettiva.clone(),
                    urgenze_cent: c.urgenze_cent,
                })
                .collect(),
            corrieri: self
                .corrieri
                .iter()
                .map(|c| Corriere {
                    partenza: c.partenza.clone(),
                    oltre_kg: c.oltre_kg,
                    fino_a_kg: c.fino_a_kg,
                    prezzo_cent: c.prezzo_cent,
                })
                .collect(),
            regole,
            documento_consegne: CONSEGNE.into(),
            documento_corrieri: CORRIERI.into(),
        }
    }

    pub fn documento_fornitori(&self) -> Documento {
        let riga = |f: &RigaFornitore| {
            vec![f.nome.clone(), f.sede.clone(), f.resa.clone(), formatta_euro(f.attrezzaggio_cent)]
        };
        let colonne = ["Fornitore", "Sede", "Resa", "Attrezzaggio"];
        tabella(FORNITORI, "Fornitori", &colonne, self.fornitori.iter().map(riga).collect())
    }

    /// Le date devono essere già passate da `controlla`.
    pub fn documento_consegne(&self, titolo: &str) -> Documento {
        let riga = |c: &RigaConsegna| {
            let ritardo = match giorni::ritardo(&c.prevista, &c.effettiva) {
                Ok(1) => "1 giorno".to_string(),
                Ok(n) => format!("{n} giorni"),
                Err(_) => "data non valida".to_string(),
            };
            vec![
                c.fornitore.clone(),
                c.ordine.clone(),
                c.articolo.clone(),
                data_italiana(&c.prevista),
                data_italiana(&c.effettiva),
                ritardo,
                formatta_euro(c.urgenze_cent),
            ]
        };
        let colonne = ["Fornitore", "Ordine", "Articolo", "Prevista", "Arrivata", "Ritardo", "Urgenze"];
        tabella(CONSEGNE, titolo, &colonne, self.consegne.iter().map(riga).collect())
    }

    pub fn documento_corrieri(&self) -> Documento {
        let riga = |c: &RigaCorriere| {
            vec![
                c.partenza.clone(),
                c.arrivo.clone(),
                c.oltre_kg.to_string(),
                c.fino_a_kg.to_string(),
                formatta_euro(c.prezzo_cent),
            ]
        };
        let colonne = ["Partenza", "Arrivo", "Oltre kg", "Fino a kg", "Prezzo"];
        tabella(CORRIERI, "Tabella corrieri", &colonne, self.corrieri.iter().map(riga).collect())
    }

    pub fn documenti(&self) -> Vec<Documento> {
        vec![
            self.documento_fornitori(),
            self.documento_consegne("Storico delle consegne"),
            self.documento_corrieri(),
        ]
    }
}
