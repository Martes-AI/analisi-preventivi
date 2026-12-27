//! Quanto di un processo è lavoro, quanto è attesa, e cosa cambia accendendo un interruttore.

use crate::{Esito, dividi_arrotondando, errore};
use serde::{Deserialize, Serialize};

pub const MASSIMO_PASSAGGI: usize = 50;
/// Un anno di lavoro in minuti, abbondante. Serve a tenere le somme piccole.
const MASSIMO_MINUTI: i64 = 200_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Tipo {
    Lavoro,
    Attesa,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Passaggio {
    pub nome: String,
    pub tipo: Tipo,
    pub minuti_prima: i64,
    pub minuti_dopo: i64,
    /// Quale interruttore porta da `minuti_prima` a `minuti_dopo`.
    #[serde(default)]
    pub interruttore: Option<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Tempi {
    pub prima: i64,
    pub lavoro_prima: i64,
    pub attesa_prima: i64,
    pub dopo: i64,
    pub lavoro_dopo: i64,
    pub attesa_dopo: i64,
    pub lavoro_tolto: i64,
    pub attesa_tolta: i64,
    /// Decimi di punto percentuale: 868 vuol dire 86,8%.
    pub riduzione_decimi: i64,
    /// Il passaggio che dura di più adesso.
    pub piu_lungo: String,
}

/// `accesi` elenca gli interruttori accesi. Un passaggio senza interruttore cambia sempre.
pub fn calcola(passaggi: &[Passaggio], accesi: &[u8]) -> Esito<Tempi> {
    if passaggi.is_empty() {
        return errore("Serve almeno un passaggio.");
    }
    if passaggi.len() > MASSIMO_PASSAGGI {
        return errore(format!("Al massimo {MASSIMO_PASSAGGI} passaggi."));
    }
    let mut somme = [0_i64; 4];
    let mut piu_lungo = (-1, "");
    for p in passaggi {
        for m in [p.minuti_prima, p.minuti_dopo] {
            if !(0..=MASSIMO_MINUTI).contains(&m) {
                return errore(format!("«{}»: i minuti vanno da 0 a {MASSIMO_MINUTI}.", p.nome));
            }
        }
        let acceso = p.interruttore.is_none_or(|i| accesi.contains(&i));
        let adesso = if acceso { p.minuti_dopo } else { p.minuti_prima };
        let base = if p.tipo == Tipo::Lavoro { 0 } else { 1 };
        somme[base] += p.minuti_prima;
        somme[base + 2] += adesso;
        if adesso > piu_lungo.0 {
            piu_lungo = (adesso, &p.nome);
        }
    }
    let [lavoro_prima, attesa_prima, lavoro_dopo, attesa_dopo] = somme;
    let (prima, dopo) = (lavoro_prima + attesa_prima, lavoro_dopo + attesa_dopo);
    Ok(Tempi {
        prima,
        lavoro_prima,
        attesa_prima,
        dopo,
        lavoro_dopo,
        attesa_dopo,
        lavoro_tolto: lavoro_prima - lavoro_dopo,
        attesa_tolta: attesa_prima - attesa_dopo,
        riduzione_decimi: if prima == 0 { 0 } else { dividi_arrotondando((prima - dopo) * 1000, prima) },
        piu_lungo: piu_lungo.1.to_string(),
    })
}

/// `1590` diventa `26 h 30`.
pub fn formatta_minuti(minuti: i64) -> String {
    match (minuti / 60, minuti % 60) {
        (0, m) => format!("{m} min"),
        (h, 0) => format!("{h} h"),
        (h, m) => format!("{h} h {m:02}"),
    }
}
