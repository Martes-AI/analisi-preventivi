//! Dal PDF di un preventivo ai suoi campi.
//!
//! Riconosce solo l'impaginazione dei preventivi di esempio. Se un campo manca o i conti
//! del documento non tornano, non prova a indovinare: dice cosa manca e si compila a mano.

use lopdf::{Document, Object, content::Content};
use motore::archivio::Preventivo;
use motore::{Errore, Esito};

const MASSIMO_BYTE: usize = 5_000_000;
const MASSIMO_PAGINE: usize = 20;
/// Due testi stanno sulla stessa riga se le loro basi distano meno di così, in punti.
const STESSA_RIGA: f32 = 3.5;

/// Una riga del documento, divisa in celle da sinistra a destra.
pub type Riga = Vec<String>;

/// Matrice di trasformazione PDF `[a b c d e f]`.
type Matrice = [f32; 6];
const IDENTITA: Matrice = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0];

fn per(m: Matrice, n: Matrice) -> Matrice {
    [
        m[0] * n[0] + m[1] * n[2],
        m[0] * n[1] + m[1] * n[3],
        m[2] * n[0] + m[3] * n[2],
        m[2] * n[1] + m[3] * n[3],
        m[4] * n[0] + m[5] * n[2] + n[4],
        m[4] * n[1] + m[5] * n[3] + n[5],
    ]
}

/// I PDF di esempio usano la codifica WinAnsi, cioè Windows-1252.
fn decodifica(byte: &[u8]) -> String {
    const ALTI: [char; 32] = [
        '€', '\u{fffd}', '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', '\u{fffd}', 'Ž',
        '\u{fffd}', '\u{fffd}', '‘', '’', '“', '”', '•', '–', '—', '˜', '™', 'š', '›', 'œ',
        '\u{fffd}', 'ž', 'Ÿ',
    ];
    byte.iter()
        .map(|&b| if (0x80..0xa0).contains(&b) { ALTI[usize::from(b - 0x80)] } else { char::from(b) })
        .collect()
}

/// Il testo del PDF, riga per riga, dall'alto in basso.
pub fn righe(pdf: &[u8]) -> Esito<Vec<Riga>> {
    if pdf.len() > MASSIMO_BYTE {
        return Err(Errore("Il file è troppo grande: al massimo 5 MB.".into()));
    }
    let illeggibile = |_| Errore("Non riesco a leggere questo file: non sembra un PDF valido.".into());
    let doc = Document::load_mem(pdf).map_err(illeggibile)?;
    let pagine = doc.get_pages();
    if pagine.len() > MASSIMO_PAGINE {
        return Err(Errore(format!("Il PDF ha troppe pagine: al massimo {MASSIMO_PAGINE}.")));
    }
    let mut tutte = Vec::new();
    for id in pagine.into_values() {
        let contenuto = doc.get_page_content(id);
        tutte.extend(in_righe(pezzi(&Content::decode(&contenuto).map_err(illeggibile)?)));
    }
    Ok(tutte)
}

struct Pezzo {
    x: f32,
    y: f32,
    testo: String,
}

fn pezzi(contenuto: &Content) -> Vec<Pezzo> {
    let (mut pagina, mut salvate) = (IDENTITA, Vec::new());
    let (mut riga, mut interlinea) = (IDENTITA, 0.0);
    let mut trovati = Vec::new();
    for op in &contenuto.operations {
        let numeri: Vec<f32> = op.operands.iter().filter_map(|o| o.as_float().ok()).collect();
        match (op.operator.as_str(), numeri.as_slice()) {
            ("q", _) => salvate.push(pagina),
            ("Q", _) => pagina = salvate.pop().unwrap_or(IDENTITA),
            ("cm", &[a, b, c, d, e, f]) => pagina = per([a, b, c, d, e, f], pagina),
            ("BT", _) => riga = IDENTITA,
            ("Tm", &[a, b, c, d, e, f]) => riga = [a, b, c, d, e, f],
            ("TL", &[l]) => interlinea = l,
            ("Td", &[x, y]) => riga = per([1.0, 0.0, 0.0, 1.0, x, y], riga),
            ("TD", &[x, y]) => {
                interlinea = -y;
                riga = per([1.0, 0.0, 0.0, 1.0, x, y], riga);
            }
            ("T*", _) => riga = per([1.0, 0.0, 0.0, 1.0, 0.0, -interlinea], riga),
            ("Tj" | "TJ", _) => {
                let testo: String = op.operands.iter().map(testo_di).collect();
                if !testo.trim().is_empty() {
                    let m = per(riga, pagina);
                    trovati.push(Pezzo { x: m[4], y: m[5], testo: testo.trim().to_string() });
                }
            }
            _ => {}
        }
    }
    trovati
}

fn testo_di(o: &Object) -> String {
    match o {
        Object::String(byte, _) => decodifica(byte),
        Object::Array(parti) => parti.iter().map(testo_di).collect(),
        _ => String::new(),
    }
}

fn in_righe(mut pezzi: Vec<Pezzo>) -> Vec<Riga> {
    pezzi.sort_by(|a, b| b.y.total_cmp(&a.y));
    let mut gruppi: Vec<Vec<Pezzo>> = Vec::new();
    for p in pezzi {
        match gruppi.last_mut() {
            Some(g) if (g[0].y - p.y).abs() < STESSA_RIGA => g.push(p),
            _ => gruppi.push(vec![p]),
        }
    }
    gruppi
        .into_iter()
        .map(|mut g| {
            g.sort_by(|a, b| a.x.total_cmp(&b.x));
            g.into_iter().map(|p| p.testo).collect()
        })
        .collect()
}

/// `38.000,00 €` diventa centesimi. Vuole sempre due decimali e il simbolo dell'euro.
fn importo(testo: &str) -> Option<i64> {
    let (intero, decimali) = testo.strip_suffix('€')?.trim().split_once(',')?;
    if decimali.len() != 2 || !decimali.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    i64::from(numero(intero)?).checked_mul(100)?.checked_add(decimali.parse().ok()?)
}

/// `1.000` diventa 1000. I punti devono separare le migliaia.
fn numero(testo: &str) -> Option<u32> {
    let mut gruppi = testo.split('.');
    let primo = gruppi.next()?;
    let cifre = |g: &str| !g.is_empty() && g.bytes().all(|b| b.is_ascii_digit());
    if !cifre(primo) || testo.contains('.') && primo.len() > 3 {
        return None;
    }
    if !gruppi.all(|g| g.len() == 3 && cifre(g)) {
        return None;
    }
    testo.replace('.', "").parse().ok()
}

/// Cerca `Etichetta | 30 giorni ...` e restituisce la riga e il numero.
fn voce(righe: &[Riga], etichetta: &str, unita: &str) -> Option<(usize, u32)> {
    let i = righe.iter().position(|r| r.len() == 2 && r[0] == etichetta)?;
    let mut parole = righe[i][1].split_whitespace();
    let n = numero(parole.next()?)?;
    (parole.next()? == unita).then_some((i, n))
}

/// I campi del preventivo. L'errore elenca quello che manca.
pub fn preventivo(documento: &str, righe: &[Riga]) -> Result<Preventivo, Vec<&'static str>> {
    let mut mancano = Vec::new();
    let fornitore = righe.first().filter(|r| r.len() == 1).map(|r| r[0].clone());
    let offerta = righe.iter().find_map(|r| r.first()?.strip_prefix("Offerta n. ").map(str::to_string));
    let voci = righe
        .iter()
        .position(|r| r.first().is_some_and(|c| c == "Descrizione"))
        .and_then(|i| righe.get(i + 1))
        .filter(|r| r.len() == 4)
        .and_then(|r| Some((r[0].clone(), numero(&r[1])?, importo(&r[2])?, importo(&r[3])?)));
    let totale = righe
        .iter()
        .position(|r| r.len() == 2 && r[0] == "Totale offerta, IVA esclusa")
        .and_then(|i| Some((i, importo(&righe[i][1])?)));
    let consegna = voce(righe, "Consegna", "giorni");
    let pagamento = voce(righe, "Pagamento", "giorni");
    let garanzia = voce(righe, "Garanzia", "mesi");

    for (nome, manca) in [
        ("il fornitore", fornitore.is_none()),
        ("il numero dell'offerta", offerta.is_none()),
        ("articolo, quantità e prezzo", voci.is_none()),
        ("il totale", totale.is_none()),
        ("i giorni di consegna", consegna.is_none()),
        ("i giorni di pagamento", pagamento.is_none()),
        ("la garanzia", garanzia.is_none()),
    ] {
        if manca {
            mancano.push(nome);
        }
    }
    let (
        Some(fornitore),
        Some(offerta),
        Some((articolo, quantita, unitario, somma)),
        Some((riga_totale, totale_cent)),
        Some((riga_consegna, consegna_giorni)),
        Some((_, pagamento_giorni)),
        Some((_, garanzia_mesi)),
    ) = (fornitore, offerta, voci, totale, consegna, pagamento, garanzia)
    else {
        return Err(mancano);
    };
    if unitario.checked_mul(i64::from(quantita)) != Some(somma) || somma != totale_cent {
        return Err(vec!["un totale che torni con quantità e prezzo"]);
    }
    Ok(Preventivo {
        documento: documento.to_string(),
        fornitore,
        offerta,
        articolo,
        quantita,
        totale_cent,
        consegna_giorni,
        pagamento_giorni,
        garanzia_mesi,
        riga_totale,
        riga_consegna,
    })
}

#[cfg(test)]
mod prove {
    use super::*;

    #[test]
    fn importi_e_numeri_solo_se_scritti_bene() {
        assert_eq!(importo("38.000,00 €"), Some(3_800_000));
        assert_eq!(importo("41,20 €"), Some(4_120));
        for sbagliato in ["38.000 €", "38.000,00", "38,000.00 €", "3.80,00 €", "€", "circa 38,00 €"] {
            assert_eq!(importo(sbagliato), None, "{sbagliato}");
        }
        assert_eq!(numero("1.000"), Some(1000));
        assert_eq!(numero("1000"), Some(1000));
        assert_eq!(numero("1000.000"), None);
    }

    #[test]
    fn un_file_qualsiasi_non_blocca_niente() {
        assert!(righe(b"non sono un pdf").is_err());
        assert!(righe(&[]).is_err());
        assert!(preventivo("x", &[]).is_err());
    }
}
