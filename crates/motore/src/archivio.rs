//! Quello che l'azienda sa già di un fornitore, e come si aggiunge a un preventivo.

use crate::preventivi::{Fonte, Fonti, Offerta, Regole, Storico};
use crate::{Esito, errore, euro_in_cent, giorni};
use serde::{Deserialize, Serialize};

pub const FRANCO_FABBRICA: &str = "Franco fabbrica";

/// Un preventivo letto da un PDF. `righe` dice dove sta ogni valore nel testo del documento.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Preventivo {
    pub documento: String,
    pub fornitore: String,
    pub offerta: String,
    pub articolo: String,
    pub quantita: u32,
    pub totale_cent: i64,
    pub consegna_giorni: u32,
    pub pagamento_giorni: u32,
    pub garanzia_mesi: u32,
    pub riga_totale: usize,
    pub riga_consegna: usize,
}

/// Un preventivo scritto a mano di un fornitore in archivio: il resto lo aggiunge l'archivio.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PreventivoAMano {
    pub fornitore: String,
    pub totale_euro: f64,
    pub consegna_giorni: u32,
    /// Serve per il peso della spedizione.
    pub quantita: u32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Condizioni {
    pub fornitore: String,
    pub sede: String,
    pub resa: String,
    pub attrezzaggio_cent: i64,
    pub fonte_resa: Fonte,
    pub fonte_attrezzaggio: Fonte,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Consegna {
    pub fornitore: String,
    pub prevista: String,
    pub effettiva: String,
    pub urgenze_cent: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Corriere {
    pub partenza: String,
    pub oltre_kg: u32,
    pub fino_a_kg: u32,
    pub prezzo_cent: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Archivio {
    pub condizioni: Vec<Condizioni>,
    pub consegne: Vec<Consegna>,
    pub corrieri: Vec<Corriere>,
    pub regole: Regole,
    pub documento_consegne: String,
    pub documento_corrieri: String,
}

impl Archivio {
    /// Il nome in archivio di un fornitore: «Fornitore A S.r.l.» è «Fornitore A».
    pub fn riconosci(&self, nome: &str) -> Option<&Condizioni> {
        let nome = nome.trim().to_lowercase();
        self.condizioni.iter().find(|c| {
            nome.strip_prefix(c.fornitore.to_lowercase().as_str())
                .is_some_and(|resto| resto.is_empty() || resto.starts_with(' '))
        })
    }

    /// Aggiunge a un preventivo trasporto, attrezzaggio e storico, ognuno con la sua fonte.
    pub fn completa(&self, p: &Preventivo) -> Esito<Offerta> {
        let nel_pdf = |riga| Some(Fonte { documento: p.documento.clone(), righe: vec![riga] });
        let mut offerta = self.offerta(&p.fornitore, p.quantita, p.totale_cent, p.consegna_giorni)?;
        offerta.fonti.prezzo = nel_pdf(p.riga_totale);
        offerta.fonti.consegna = nel_pdf(p.riga_consegna);
        Ok(offerta)
    }

    /// Come `completa`, ma prezzo e consegna li ha scritti una persona e restano senza fonte.
    pub fn completa_a_mano(&self, p: &PreventivoAMano) -> Esito<Offerta> {
        if p.quantita == 0 {
            return errore(format!("{}: i pezzi devono essere almeno uno.", p.fornitore));
        }
        let totale = euro_in_cent(p.totale_euro, &format!("{}, totale", p.fornitore))?;
        self.offerta(&p.fornitore, p.quantita, totale, p.consegna_giorni)
    }

    fn offerta(&self, fornitore: &str, quantita: u32, totale_cent: i64, consegna_giorni: u32) -> Esito<Offerta> {
        let Some(c) = self.riconosci(fornitore) else {
            return errore(format!("«{fornitore}» non è nell'archivio: servono i dati a mano."));
        };
        let (trasporto_cent, fonte_trasporto) = if c.resa == FRANCO_FABBRICA {
            self.trasporto(&c.sede, quantita)?
        } else {
            (0, c.fonte_resa.clone())
        };
        let (storico, fonte_storico) = self.storico(&c.fornitore)?;
        Ok(Offerta {
            fornitore: c.fornitore.clone(),
            totale_cent,
            consegna_giorni,
            trasporto_cent,
            attrezzaggio_cent: c.attrezzaggio_cent,
            fonti: Fonti {
                prezzo: None,
                consegna: None,
                trasporto: Some(fonte_trasporto),
                attrezzaggio: Some(c.fonte_attrezzaggio.clone()),
                storico: storico.is_some().then_some(fonte_storico),
            },
            storico,
        })
    }

    fn trasporto(&self, partenza: &str, quantita: u32) -> Esito<(i64, Fonte)> {
        let grammi = u64::from(quantita) * u64::from(self.regole.peso_pezzo_grammi);
        let dentro = |c: &Corriere| {
            c.partenza == partenza
                && grammi > u64::from(c.oltre_kg) * 1000
                && grammi <= u64::from(c.fino_a_kg) * 1000
        };
        match self.corrieri.iter().position(dentro) {
            Some(i) => Ok((
                self.corrieri[i].prezzo_cent,
                Fonte { documento: self.documento_corrieri.clone(), righe: vec![i] },
            )),
            None => errore(format!(
                "La tabella corrieri non ha un prezzo da {partenza} per {} kg.",
                grammi.div_ceil(1000)
            )),
        }
    }

    fn storico(&self, fornitore: &str) -> Esito<(Option<Storico>, Fonte)> {
        let mut s = Storico::default();
        let mut righe = Vec::new();
        for (i, c) in self.consegne.iter().enumerate().filter(|(_, c)| c.fornitore == fornitore) {
            let ritardo = giorni::ritardo(&c.prevista, &c.effettiva)?;
            s.ordini += 1;
            s.in_ritardo += u32::from(ritardo > self.regole.giorni_tolleranza);
            s.giorni_ritardo += ritardo;
            s.urgenze_cent += c.urgenze_cent;
            righe.push(i);
        }
        let fonte = Fonte { documento: self.documento_consegne.clone(), righe };
        Ok(((s.ordini > 0).then_some(s), fonte))
    }
}
