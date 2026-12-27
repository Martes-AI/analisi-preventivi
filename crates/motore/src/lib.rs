//! I conti, e nient'altro: niente rete, niente file, niente AI.
//!
//! Gli importi sono interi in centesimi. I numeri con la virgola si accettano
//! solo in ingresso (`euro_in_cent`) e diventano subito centesimi.

pub mod archivio;
pub mod collo_di_bottiglia;
pub mod giorni;
pub mod preventivi;

use std::fmt;

/// Un ingresso che non si può calcolare, con una frase da mostrare a chi usa l'app.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Errore(pub String);

impl fmt::Display for Errore {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for Errore {}

pub type Esito<T> = Result<T, Errore>;

pub(crate) fn errore<T>(testo: impl Into<String>) -> Esito<T> {
    Err(Errore(testo.into()))
}

/// Il massimo accettato per un importo: dieci miliardi di euro. Tiene le somme lontane dall'overflow.
pub const MASSIMO_CENT: i64 = 1_000_000_000_000;

pub fn euro_in_cent(euro: f64, cosa: &str) -> Esito<i64> {
    if !euro.is_finite() || euro < 0.0 {
        return errore(format!("{cosa}: serve un importo da zero in su."));
    }
    let cent = (euro * 100.0).round();
    if cent > MASSIMO_CENT as f64 {
        return errore(format!("{cosa}: importo troppo grande."));
    }
    Ok(cent as i64)
}

/// Divisione tra interi arrotondata al più vicino, con la metà verso l'alto.
pub(crate) fn dividi_arrotondando(somma: i64, parti: i64) -> i64 {
    (2 * somma + parti).div_euclid(2 * parti)
}

/// `4600000` diventa `46.000 €`. I centesimi compaiono solo se ci sono.
pub fn formatta_euro(cent: i64) -> String {
    let segno = if cent < 0 { "-" } else { "" };
    let (euro, resto) = (cent.abs() / 100, cent.abs() % 100);
    let cifre = euro.to_string();
    let mut intero = String::new();
    for (i, c) in cifre.chars().enumerate() {
        if i > 0 && (cifre.len() - i) % 3 == 0 {
            intero.push('.');
        }
        intero.push(c);
    }
    if resto == 0 {
        format!("{segno}{intero} €")
    } else {
        format!("{segno}{intero},{resto:02} €")
    }
}
