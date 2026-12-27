//! Dal file Excel alle tabelle.
//!
//! I fogli si riconoscono dal nome e le colonne dall'intestazione, in qualsiasi ordine.
//! Una cella che non si legge con certezza è un errore con foglio e riga: non diventa mai zero.

use crate::xlsx::{Cella, Xlsx};
use crate::{FRANCO_DESTINO, RigaConsegna, RigaCorriere, RigaFornitore, Tabelle};
use motore::archivio::FRANCO_FABBRICA;
use motore::{Errore, Esito, euro_in_cent, giorni};
use serde::Serialize;

const MASSIMO_BYTE: usize = 5_000_000;
/// Sopra l'intestazione ci possono stare un titolo o delle note.
const RIGHE_PRIMA_DEI_TITOLI: usize = 20;
const ERRORI_MOSTRATI: usize = 5;

#[derive(Debug, Clone, Serialize)]
pub struct Letto {
    pub tabelle: Tabelle,
    /// Cose che non bloccano i conti, ma che chi ha caricato il file deve sapere.
    pub avvisi: Vec<String>,
}

struct Colonna {
    titolo: &'static str,
    obbligatoria: bool,
}

const fn serve(titolo: &'static str) -> Colonna {
    Colonna { titolo, obbligatoria: true }
}

const fn facoltativa(titolo: &'static str) -> Colonna {
    Colonna { titolo, obbligatoria: false }
}

/// «Attrezzaggio (€)» e «ATTREZZAGGIO» sono la stessa colonna.
fn semplice(testo: &str) -> String {
    testo.split('(').next().unwrap_or_default().split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()
}

fn testo_di(cella: &Cella) -> String {
    match cella {
        Cella::Vuota => String::new(),
        Cella::Numero(n) => n.to_string(),
        Cella::Testo(t) | Cella::Data(t) | Cella::Altro(t) => t.split_whitespace().collect::<Vec<_>>().join(" "),
    }
}

/// Un numero scritto come testo all'italiana: `1450`, `1.450` o `1.450,50 €`.
fn numero_italiano(testo: &str) -> Option<f64> {
    let t = testo.trim().trim_end_matches('€').trim_end();
    let (intero, decimali) = t.split_once(',').unwrap_or((t, "0"));
    let cifre = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    let mut gruppi = intero.split('.');
    let primo = gruppi.next()?;
    let con_punti = intero.contains('.');
    if !cifre(primo) || !cifre(decimali) || con_punti && primo.len() > 3 {
        return None;
    }
    if !gruppi.all(|g| g.len() == 3 && cifre(g)) {
        return None;
    }
    format!("{}.{decimali}", intero.replace('.', "")).parse().ok()
}

/// Una data scritta come testo: `10/02/2026` o `2026-02-10`.
fn data_da_testo(testo: &str) -> Option<String> {
    let iso = match testo.split('/').collect::<Vec<_>>().as_slice() {
        [g, m, a] => format!("{a}-{m:0>2}-{g:0>2}"),
        _ => testo.get(..10)?.to_string(),
    };
    valida(iso)
}

fn valida(iso: String) -> Option<String> {
    giorni::ritardo(&iso, &iso).is_ok().then_some(iso)
}

/// Una riga del foglio, con le celle nell'ordine delle colonne chieste.
struct Riga<'a> {
    foglio: &'static str,
    numero: usize,
    colonne: &'a [Colonna],
    celle: Vec<&'a Cella>,
}

impl Riga<'_> {
    fn no<T>(&self, i: usize, cosa: &str) -> Esito<T> {
        let titolo = self.colonne[i].titolo;
        Err(Errore(format!("{}, riga {}, {titolo}: {cosa}", self.foglio, self.numero)))
    }

    fn vuota(&self, i: usize) -> bool {
        testo_di(self.celle[i]).is_empty()
    }

    fn testo(&self, i: usize) -> Esito<String> {
        let t = testo_di(self.celle[i]);
        if t.is_empty() && self.colonne[i].obbligatoria {
            return self.no(i, "manca.");
        }
        Ok(t)
    }

    fn numero(&self, i: usize) -> Esito<f64> {
        let n = match self.celle[i] {
            Cella::Numero(n) => Some(*n),
            Cella::Testo(t) => numero_italiano(t),
            _ => None,
        };
        match n {
            Some(n) if n.is_finite() && n >= 0.0 => Ok(n),
            _ if self.vuota(i) => self.no(i, "manca. Se è zero, scrivi 0."),
            _ => self.no(i, "scrivi un numero da zero in su."),
        }
    }

    fn euro(&self, i: usize) -> Esito<i64> {
        euro_in_cent(self.numero(i)?, &format!("{}, riga {}, {}", self.foglio, self.numero, self.colonne[i].titolo))
    }

    fn chili(&self, i: usize) -> Esito<u32> {
        let n = self.numero(i)?;
        if n.fract() != 0.0 || n > 1_000_000.0 {
            return self.no(i, "scrivi i chili con un numero intero.");
        }
        Ok(n as u32)
    }

    fn data(&self, i: usize) -> Esito<String> {
        let iso = match self.celle[i] {
            Cella::Data(iso) => valida(iso.clone()),
            Cella::Testo(t) => data_da_testo(t.trim()),
            _ => None,
        };
        match iso {
            Some(iso) => Ok(iso),
            None => self.no(i, "scrivi una data, per esempio 10/02/2026."),
        }
    }
}

/// Legge le righe di un foglio e raccoglie in `errori` quelle che non vanno.
fn righe_di<T>(
    file: &mut Xlsx,
    foglio: &'static str,
    colonne: &[Colonna],
    errori: &mut Vec<String>,
    leggi: impl Fn(&Riga) -> Esito<T>,
) -> Vec<T> {
    let Some(nome) = file.fogli().find(|n| semplice(n) == foglio.to_lowercase()).map(str::to_string) else {
        errori.push(format!("Manca il foglio «{foglio}»."));
        return Vec::new();
    };
    let Some(righe) = file.righe(&nome) else {
        errori.push(format!("Non riesco a leggere il foglio «{foglio}»."));
        return Vec::new();
    };
    let posti = |riga: &[Cella]| -> Vec<Option<usize>> {
        let titoli: Vec<String> = riga.iter().map(|c| semplice(&testo_di(c))).collect();
        colonne.iter().map(|c| titoli.iter().position(|t| *t == c.titolo.to_lowercase())).collect()
    };
    let trovate = |p: &Vec<Option<usize>>| p.iter().flatten().count();
    // L'intestazione è la riga con più colonne riconosciute; a parità, la prima.
    let (mut titoli, mut dove) = (0, vec![None; colonne.len()]);
    for (i, (_, riga)) in righe.iter().take(RIGHE_PRIMA_DEI_TITOLI).enumerate() {
        let p = posti(riga);
        if trovate(&p) > trovate(&dove) {
            (titoli, dove) = (i, p);
        }
    }
    let mancano: Vec<&str> =
        colonne.iter().zip(&dove).filter(|(c, p)| c.obbligatoria && p.is_none()).map(|(c, _)| c.titolo).collect();
    if !mancano.is_empty() {
        let quali = if mancano.len() == 1 { "manca la colonna" } else { "mancano le colonne" };
        errori.push(format!("Foglio «{foglio}»: {quali} {}.", mancano.join(", ")));
        return Vec::new();
    }
    let mut lette = Vec::new();
    for (numero, valori) in righe.iter().skip(titoli + 1) {
        let riga = Riga {
            foglio,
            numero: *numero,
            colonne,
            celle: dove.iter().map(|p| p.and_then(|p| valori.get(p)).unwrap_or(&Cella::Vuota)).collect(),
        };
        if (0..colonne.len()).all(|c| riga.vuota(c)) {
            continue;
        }
        match leggi(&riga) {
            Ok(t) => lette.push(t),
            Err(e) => errori.push(e.0),
        }
    }
    lette
}

/// Legge il file. L'errore dice foglio, riga e colonna da correggere.
pub fn leggi(file: &[u8]) -> Esito<Letto> {
    if file.len() > MASSIMO_BYTE {
        return Err(Errore("Il file è troppo grande: al massimo 5 MB.".into()));
    }
    let Some(mut file) = Xlsx::apri(file) else {
        return Err(Errore("Non riesco a leggere questo file: serve un Excel .xlsx senza password.".into()));
    };
    let mut errori = Vec::new();

    let fornitori = righe_di(
        &mut file,
        "Fornitori",
        &[serve("Fornitore"), serve("Sede"), serve("Resa"), serve("Attrezzaggio")],
        &mut errori,
        |r| {
            let scritta = r.testo(2)?;
            let Some(resa) = [FRANCO_FABBRICA, FRANCO_DESTINO].into_iter().find(|x| semplice(&scritta) == x.to_lowercase())
            else {
                return r.no(2, &format!("scrivi «{FRANCO_FABBRICA}» (il trasporto lo paghi tu) o «{FRANCO_DESTINO}»."));
            };
            Ok(RigaFornitore { nome: r.testo(0)?, sede: r.testo(1)?, resa: resa.into(), attrezzaggio_cent: r.euro(3)? })
        },
    );
    let consegne = righe_di(
        &mut file,
        "Consegne",
        &[
            serve("Fornitore"),
            facoltativa("Ordine"),
            facoltativa("Articolo"),
            serve("Consegna prevista"),
            serve("Consegna effettiva"),
            serve("Urgenze"),
        ],
        &mut errori,
        |r| {
            let fornitore = r.testo(0)?;
            // Un ordine non ancora arrivato non dice se il fornitore è puntuale.
            if r.vuota(4) {
                return Ok(None);
            }
            Ok(Some(RigaConsegna {
                fornitore,
                ordine: r.testo(1)?,
                articolo: r.testo(2)?,
                prevista: r.data(3)?,
                effettiva: r.data(4)?,
                urgenze_cent: r.euro(5)?,
            }))
        },
    );
    let corrieri = righe_di(
        &mut file,
        "Corrieri",
        &[serve("Partenza"), facoltativa("Arrivo"), serve("Oltre kg"), serve("Fino a kg"), serve("Prezzo")],
        &mut errori,
        |r| {
            Ok(RigaCorriere {
                partenza: r.testo(0)?,
                arrivo: r.testo(1)?,
                oltre_kg: r.chili(2)?,
                fino_a_kg: r.chili(3)?,
                prezzo_cent: r.euro(4)?,
            })
        },
    );
    if !errori.is_empty() {
        let altri = errori.len().saturating_sub(ERRORI_MOSTRATI);
        errori.truncate(ERRORI_MOSTRATI);
        if altri > 0 {
            errori.push(format!("E altri {altri} punti da correggere."));
        }
        return Err(Errore(errori.join("\n")));
    }

    let in_viaggio = consegne.iter().filter(|c| c.is_none()).count();
    let mut tabelle = Tabelle { fornitori, consegne: consegne.into_iter().flatten().collect(), corrieri };
    let mut avvisi = tabelle.allinea();
    if in_viaggio > 0 {
        avvisi.push(format!("Ordini senza data di arrivo, non contati nello storico: {in_viaggio}."));
    }
    tabelle.controlla()?;
    Ok(Letto { tabelle, avvisi })
}

impl Tabelle {
    /// Usa ovunque i nomi del foglio Fornitori e segnala quelli che non ci stanno.
    fn allinea(&mut self) -> Vec<String> {
        let mut avvisi = Vec::new();
        let mut sconosciuti: Vec<String> = Vec::new();
        for c in &mut self.consegne {
            match self.fornitori.iter().find(|f| f.nome.to_lowercase() == c.fornitore.to_lowercase()) {
                Some(f) => c.fornitore.clone_from(&f.nome),
                None if !sconosciuti.contains(&c.fornitore) => sconosciuti.push(c.fornitore.clone()),
                None => {}
            }
        }
        for c in &mut self.corrieri {
            if let Some(f) = self.fornitori.iter().find(|f| f.sede.to_lowercase() == c.partenza.to_lowercase()) {
                c.partenza.clone_from(&f.sede);
            }
        }
        if !sconosciuti.is_empty() {
            avvisi.push(format!(
                "Nel foglio Consegne ci sono nomi che mancano nel foglio Fornitori: {}. Non li conto.",
                sconosciuti.join(", ")
            ));
        }
        let senza: Vec<&str> = self
            .fornitori
            .iter()
            .filter(|f| f.resa == FRANCO_FABBRICA && !self.corrieri.iter().any(|c| c.partenza == f.sede))
            .map(|f| f.nome.as_str())
            .collect();
        if !senza.is_empty() {
            avvisi.push(format!("Nel foglio Corrieri manca la partenza di {}: il trasporto non si può calcolare.", senza.join(", ")));
        }
        avvisi
    }
}

#[cfg(test)]
mod prove {
    use super::*;

    #[test]
    fn numeri_e_date_solo_se_scritti_bene() {
        assert_eq!(numero_italiano("1.450,50 €"), Some(1450.5));
        assert_eq!(numero_italiano("1450"), Some(1450.0));
        for sbagliato in ["", "€", "12.5", "1.45,0", "-3", "circa 10", "1,2,3", "1000.000"] {
            assert_eq!(numero_italiano(sbagliato), None, "{sbagliato}");
        }
        assert_eq!(data_da_testo("1/2/2026").as_deref(), Some("2026-02-01"));
        assert_eq!(data_da_testo("2026-02-10T00:00:00").as_deref(), Some("2026-02-10"));
        for sbagliata in ["", "ieri", "31/02/2026", "10/02/26", "2026", "10-02-2026"] {
            assert_eq!(data_da_testo(sbagliata), None, "{sbagliata}");
        }
    }

    #[test]
    fn un_file_qualsiasi_non_blocca_niente() {
        assert!(leggi(b"non sono un excel").is_err());
        assert!(leggi(&[]).is_err());
    }
}
