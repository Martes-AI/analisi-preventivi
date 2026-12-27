//! Il costo vero di un preventivo e il semaforo.

use crate::{Esito, dividi_arrotondando, errore, euro_in_cent};
use serde::{Deserialize, Serialize};

pub const MASSIMO_FORNITORI: usize = 30;
const MASSIMO_GIORNI: u32 = 3_650;
const MASSIMO_ORDINI: u32 = 100_000;
const MASSIMA_SOGLIA_CENT: i64 = 100_000_000_000;

/// Da dove arriva un numero: il documento e le righe da evidenziare (contate da zero).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Fonte {
    pub documento: String,
    pub righe: Vec<usize>,
}

/// Le regole dell'ufficio acquisti. Chi usa l'app le può cambiare: prima di un conto passano da `controlla`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Regole {
    /// Sopra questa quota di ordini in ritardo il fornitore è rosso.
    pub quota_ritardi_percento: u32,
    /// Fino a qui un ritardo non conta.
    pub giorni_tolleranza: u32,
    /// Sotto questa cifra approva il responsabile acquisti.
    pub soglia_firma_cent: i64,
    /// Serve per trovare il prezzo nella tabella dei corrieri.
    pub peso_pezzo_grammi: u32,
}

impl Regole {
    pub fn controlla(&self) -> Esito<()> {
        if self.quota_ritardi_percento > 100 {
            return errore("La quota massima di ordini in ritardo va da 0 a 100.");
        }
        if self.giorni_tolleranza > 365 {
            return errore("I giorni di tolleranza vanno da 0 a 365.");
        }
        if !(0..=MASSIMA_SOGLIA_CENT).contains(&self.soglia_firma_cent) {
            return errore("La soglia di firma va da 0 a 1.000.000.000 €.");
        }
        if !(1..=1_000_000).contains(&self.peso_pezzo_grammi) {
            return errore("Il peso di un pezzo va da 1 a 1.000.000 di grammi.");
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Storico {
    pub ordini: u32,
    pub in_ritardo: u32,
    /// Somma dei giorni di ritardo di tutti gli ordini.
    pub giorni_ritardo: u32,
    /// Somma delle urgenze pagate su tutti gli ordini.
    pub urgenze_cent: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Fonti {
    pub prezzo: Option<Fonte>,
    pub consegna: Option<Fonte>,
    pub trasporto: Option<Fonte>,
    pub attrezzaggio: Option<Fonte>,
    pub storico: Option<Fonte>,
}

/// Un preventivo completo di tutto quello che serve al conto.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Offerta {
    pub fornitore: String,
    pub totale_cent: i64,
    pub consegna_giorni: u32,
    pub trasporto_cent: i64,
    pub attrezzaggio_cent: i64,
    pub storico: Option<Storico>,
    #[serde(default)]
    pub fonti: Fonti,
}

/// Lo stesso preventivo scritto a mano, in euro. È l'ingresso del modulo e degli strumenti MCP.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct OffertaManuale {
    pub fornitore: String,
    pub totale_euro: f64,
    pub consegna_giorni: u32,
    #[serde(default)]
    pub trasporto_euro: f64,
    #[serde(default)]
    pub attrezzaggio_euro: f64,
    #[serde(default)]
    pub storico: Option<StoricoManuale>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StoricoManuale {
    pub ordini: u32,
    pub in_ritardo: u32,
    /// Media dei giorni di ritardo, contando solo gli ordini in ritardo.
    #[serde(default)]
    pub giorni_medi_ritardo: u32,
    /// Urgenze pagate in tutto, non per ordine.
    #[serde(default)]
    pub urgenze_totali_euro: f64,
}

/// Una domanda «e se…»: cambia solo le voci indicate di un fornitore.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Ipotesi {
    pub fornitore: String,
    #[serde(default)]
    pub totale_euro: Option<f64>,
    #[serde(default)]
    pub trasporto_euro: Option<f64>,
    #[serde(default)]
    pub attrezzaggio_euro: Option<f64>,
    #[serde(default)]
    pub consegna_giorni: Option<u32>,
}

/// Applica un'ipotesi. Una voce cambiata perde la sua fonte: non sta scritta in nessun documento.
pub fn supponi(offerte: &mut [Offerta], ipotesi: &Ipotesi) -> Esito<()> {
    let chi = ipotesi.fornitore.trim();
    let Some(o) = offerte.iter_mut().find(|o| o.fornitore == chi) else {
        return errore(format!("«{chi}» non è tra i preventivi caricati."));
    };
    if let Some(euro) = ipotesi.totale_euro {
        o.totale_cent = euro_in_cent(euro, &format!("{chi}, totale"))?;
        o.fonti.prezzo = None;
    }
    if let Some(euro) = ipotesi.trasporto_euro {
        o.trasporto_cent = euro_in_cent(euro, &format!("{chi}, trasporto"))?;
        o.fonti.trasporto = None;
    }
    if let Some(euro) = ipotesi.attrezzaggio_euro {
        o.attrezzaggio_cent = euro_in_cent(euro, &format!("{chi}, attrezzaggio"))?;
        o.fonti.attrezzaggio = None;
    }
    if let Some(giorni) = ipotesi.consegna_giorni {
        o.consegna_giorni = giorni;
        o.fonti.consegna = None;
    }
    Ok(())
}

impl OffertaManuale {
    pub fn in_offerta(self) -> Esito<Offerta> {
        let chi = self.fornitore.trim().to_string();
        let storico = match self.storico {
            None => None,
            Some(s) if s.ordini == 0 => None,
            Some(s) => {
                if s.giorni_medi_ritardo > MASSIMO_GIORNI || s.in_ritardo > MASSIMO_ORDINI {
                    return errore(format!("{chi}: lo storico ha numeri troppo grandi."));
                }
                Some(Storico {
                    ordini: s.ordini,
                    in_ritardo: s.in_ritardo,
                    giorni_ritardo: s.in_ritardo * s.giorni_medi_ritardo,
                    urgenze_cent: euro_in_cent(s.urgenze_totali_euro, &format!("{chi}, urgenze"))?,
                })
            }
        };
        Ok(Offerta {
            totale_cent: euro_in_cent(self.totale_euro, &format!("{chi}, totale"))?,
            trasporto_cent: euro_in_cent(self.trasporto_euro, &format!("{chi}, trasporto"))?,
            attrezzaggio_cent: euro_in_cent(self.attrezzaggio_euro, &format!("{chi}, attrezzaggio"))?,
            consegna_giorni: self.consegna_giorni,
            fornitore: chi,
            storico,
            fonti: Fonti::default(),
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Semaforo {
    Rosso,
    Giallo,
    Verde,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum Approva {
    #[serde(rename = "responsabile acquisti")]
    ResponsabileAcquisti,
    #[serde(rename = "direzione")]
    Direzione,
}

impl Approva {
    pub fn testo(self) -> &'static str {
        match self {
            Self::ResponsabileAcquisti => "responsabile acquisti",
            Self::Direzione => "direzione",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Risultato {
    pub fornitore: String,
    pub semaforo: Semaforo,
    pub totale_cent: i64,
    pub trasporto_cent: i64,
    pub attrezzaggio_cent: i64,
    pub urgenze_cent: i64,
    pub costo_vero_cent: i64,
    /// Quanto costa in più del consigliato. Negativo se il più economico è rosso.
    pub differenza_cent: Option<i64>,
    pub consegna_promessa: u32,
    pub consegna_attesa: u32,
    pub ordini: u32,
    pub in_ritardo: u32,
    pub quota_ritardi_percento: Option<u32>,
    pub approva: Approva,
    pub fonti: Fonti,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Confronto {
    pub consigliato: Option<String>,
    pub fornitori: Vec<Risultato>,
}

fn controlla(o: &Offerta) -> Esito<()> {
    let chi = &o.fornitore;
    if chi.trim().is_empty() {
        return errore("Manca il nome di un fornitore.");
    }
    if o.totale_cent <= 0 {
        return errore(format!("{chi}: il totale del preventivo deve essere maggiore di zero."));
    }
    if o.trasporto_cent < 0 || o.attrezzaggio_cent < 0 {
        return errore(format!("{chi}: trasporto e attrezzaggio non possono essere negativi."));
    }
    if o.consegna_giorni > MASSIMO_GIORNI {
        return errore(format!("{chi}: i giorni di consegna sono troppi."));
    }
    if let Some(s) = &o.storico {
        if s.ordini == 0 || s.ordini > MASSIMO_ORDINI {
            return errore(format!("{chi}: il numero di ordini dello storico non è valido."));
        }
        if s.in_ritardo > s.ordini {
            return errore(format!("{chi}: gli ordini in ritardo sono più degli ordini."));
        }
        if s.urgenze_cent < 0 {
            return errore(format!("{chi}: le urgenze non possono essere negative."));
        }
    }
    Ok(())
}

/// Costo vero, consegna attesa e semaforo di ogni fornitore.
pub fn confronta(offerte: &[Offerta], regole: &Regole) -> Esito<Confronto> {
    if offerte.is_empty() {
        return errore("Serve almeno un preventivo.");
    }
    if offerte.len() > MASSIMO_FORNITORI {
        return errore(format!("Al massimo {MASSIMO_FORNITORI} preventivi per volta."));
    }
    for (i, o) in offerte.iter().enumerate() {
        controlla(o)?;
        if offerte[..i].iter().any(|p| p.fornitore == o.fornitore) {
            return errore(format!("{} compare due volte.", o.fornitore));
        }
    }

    let mut fornitori: Vec<Risultato> = offerte
        .iter()
        .map(|o| {
            let s = o.storico.clone().unwrap_or_default();
            let ordini = i64::from(s.ordini);
            let media = |somma: i64| if ordini == 0 { 0 } else { dividi_arrotondando(somma, ordini) };
            let urgenze_cent = media(s.urgenze_cent);
            let costo_vero_cent = o.totale_cent + o.trasporto_cent + o.attrezzaggio_cent + urgenze_cent;
            let troppi_ritardi = ordini > 0
                && i64::from(s.in_ritardo) * 100 > ordini * i64::from(regole.quota_ritardi_percento);
            Risultato {
                fornitore: o.fornitore.clone(),
                semaforo: if troppi_ritardi { Semaforo::Rosso } else { Semaforo::Giallo },
                totale_cent: o.totale_cent,
                trasporto_cent: o.trasporto_cent,
                attrezzaggio_cent: o.attrezzaggio_cent,
                urgenze_cent,
                costo_vero_cent,
                differenza_cent: None,
                consegna_promessa: o.consegna_giorni,
                consegna_attesa: o.consegna_giorni + media(i64::from(s.giorni_ritardo)) as u32,
                ordini: s.ordini,
                in_ritardo: s.in_ritardo,
                quota_ritardi_percento: (ordini > 0).then(|| media(i64::from(s.in_ritardo) * 100) as u32),
                approva: if costo_vero_cent < regole.soglia_firma_cent {
                    Approva::ResponsabileAcquisti
                } else {
                    Approva::Direzione
                },
                fonti: o.fonti.clone(),
            }
        })
        .collect();

    let migliore =
        fornitori.iter().filter(|f| f.semaforo != Semaforo::Rosso).map(|f| f.costo_vero_cent).min();
    let mut consigliato = None;
    if let Some(migliore) = migliore {
        for f in &mut fornitori {
            f.differenza_cent = Some(f.costo_vero_cent - migliore);
            if f.semaforo != Semaforo::Rosso && f.costo_vero_cent == migliore {
                f.semaforo = Semaforo::Verde;
                consigliato.get_or_insert_with(|| f.fornitore.clone());
            }
        }
    }
    Ok(Confronto { consigliato, fornitori })
}
