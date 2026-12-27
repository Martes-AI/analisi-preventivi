//! Differenza in giorni tra due date `AAAA-MM-GG`.

use crate::{Esito, errore};

/// Giorni dal 1970-01-01 (algoritmo `days_from_civil` di Howard Hinnant).
fn numero(data: &str) -> Esito<i64> {
    let parti: Vec<i64> = data.split('-').filter_map(|p| p.parse().ok()).collect();
    let &[anno, mese, giorno] = parti.as_slice() else {
        return errore(format!("Data non valida: «{data}». Serve AAAA-MM-GG."));
    };
    let bisestile = anno % 4 == 0 && (anno % 100 != 0 || anno % 400 == 0);
    let ultimo = match mese {
        2 => 28 + i64::from(bisestile),
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    };
    if !(1..=12).contains(&mese) || !(1..=ultimo).contains(&giorno) || !(1900..=2200).contains(&anno) {
        return errore(format!("Data non valida: «{data}». Serve AAAA-MM-GG."));
    }
    let a = if mese <= 2 { anno - 1 } else { anno };
    let era = a.div_euclid(400);
    let anno_era = a - era * 400;
    let giorno_anno = (153 * ((mese + 9) % 12) + 2) / 5 + giorno - 1;
    let giorno_era = anno_era * 365 + anno_era / 4 - anno_era / 100 + giorno_anno;
    Ok(era * 146_097 + giorno_era - 719_468)
}

/// La data `AAAA-MM-GG` a tanti giorni dal 1970-01-01 (algoritmo `civil_from_days` di Howard Hinnant).
pub fn data(numero: i64) -> String {
    let n = numero + 719_468;
    let era = n.div_euclid(146_097);
    let giorno_era = n.rem_euclid(146_097);
    let anno_era = (giorno_era - giorno_era / 1_460 + giorno_era / 36_524 - giorno_era / 146_096) / 365;
    let giorno_anno = giorno_era - (365 * anno_era + anno_era / 4 - anno_era / 100);
    let m = (5 * giorno_anno + 2) / 153;
    let giorno = giorno_anno - (153 * m + 2) / 5 + 1;
    let mese = if m < 10 { m + 3 } else { m - 9 };
    let anno = anno_era + era * 400 + i64::from(mese <= 2);
    format!("{anno:04}-{mese:02}-{giorno:02}")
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
        for n in (-25_000..80_000).step_by(17) {
            assert_eq!(numero(&data(n)).unwrap(), n);
        }
        for sbagliata in ["ieri", "2026-02-29", "2026-04-31", "2026-13-01"] {
            assert!(ritardo(sbagliata, "2026-05-01").is_err(), "{sbagliata}");
        }
    }
}
