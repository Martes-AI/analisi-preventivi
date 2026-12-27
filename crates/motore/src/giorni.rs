//! Differenza in giorni tra due date `AAAA-MM-GG`.

use crate::{Esito, errore};

/// Giorni dal 1970-01-01 (algoritmo `days_from_civil` di Howard Hinnant).
fn numero(data: &str) -> Esito<i64> {
    let parti: Vec<i64> = data.split('-').filter_map(|p| p.parse().ok()).collect();
    let &[anno, mese, giorno] = parti.as_slice() else {
        return errore(format!("Data non valida: «{data}». Serve AAAA-MM-GG."));
    };
    if !(1..=12).contains(&mese) || !(1..=31).contains(&giorno) || !(1900..=2200).contains(&anno) {
        return errore(format!("Data non valida: «{data}». Serve AAAA-MM-GG."));
    }
    let a = if mese <= 2 { anno - 1 } else { anno };
    let era = a.div_euclid(400);
    let anno_era = a - era * 400;
    let giorno_anno = (153 * ((mese + 9) % 12) + 2) / 5 + giorno - 1;
    let giorno_era = anno_era * 365 + anno_era / 4 - anno_era / 100 + giorno_anno;
    Ok(era * 146_097 + giorno_era - 719_468)
}

/// Quanti giorni dopo la data prevista è arrivata la merce. Un anticipo conta zero.
pub fn ritardo(prevista: &str, effettiva: &str) -> Esito<u32> {
    let differenza = numero(effettiva)? - numero(prevista)?;
    Ok(differenza.max(0) as u32)
}

#[cfg(test)]
mod prove {
    use super::*;

    #[test]
    fn conta_i_giorni_anche_tra_mesi_e_anni() {
        assert_eq!(ritardo("2026-02-10", "2026-02-20").unwrap(), 10);
        assert_eq!(ritardo("2026-12-30", "2027-01-02").unwrap(), 3);
        assert_eq!(ritardo("2028-02-28", "2028-03-01").unwrap(), 2);
        assert_eq!(ritardo("2026-05-04", "2026-05-01").unwrap(), 0);
        assert!(ritardo("ieri", "2026-05-01").is_err());
    }
}
