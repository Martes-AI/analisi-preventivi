//! Il confine tra Rust e JavaScript, lo stesso nel browser e sul server.
//!
//! Una richiesta è un oggetto JSON con `op`, più un allegato in byte per i PDF.
//! La risposta è `{"ok": ...}` oppure `{"errore": "..."}`.

use motore::archivio::Preventivo;
use motore::collo_di_bottiglia::{self, Passaggio};
use motore::preventivi::{self, Ipotesi, OffertaManuale, Regole};
use motore::{Errore, Esito};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case")]
enum Richiesta {
    /// Documenti, regole, preventivi e passaggi di esempio.
    Demo,
    /// Legge il PDF allegato.
    LeggiPdf { documento: String },
    Confronta {
        #[serde(default)]
        preventivi: Vec<Preventivo>,
        #[serde(default)]
        manuali: Vec<OffertaManuale>,
        #[serde(default)]
        ipotesi: Vec<Ipotesi>,
        /// Le regole di chi usa l'app. Se mancano valgono quelle di partenza.
        #[serde(default)]
        regole: Option<Regole>,
    },
    /// Controlla delle regole e le restituisce come documento.
    Regole { regole: Regole },
    Tempi { passaggi: Vec<Passaggio>, accesi: Vec<u8> },
    Mcp { corpo: String },
}

fn preventivi_demo() -> Vec<Preventivo> {
    demo::preventivi(|nome, righe| lettura_pdf::preventivo(nome, righe))
}

fn json_di(valore: impl Serialize) -> Esito<Value> {
    serde_json::to_value(valore).map_err(|e| Errore(e.to_string()))
}

fn esegui(richiesta: Richiesta, allegato: &[u8]) -> Esito<Value> {
    match richiesta {
        Richiesta::Demo => Ok(json!({
            "azienda": demo::AZIENDA,
            "versione": env!("CARGO_PKG_VERSION"),
            "documenti": demo::documenti(),
            "regole": demo::regole(),
            "voci_regole": demo::voci_regole(),
            "preventivi": preventivi_demo(),
            "passaggi": demo::passaggi(),
        })),
        Richiesta::LeggiPdf { documento } => {
            let righe = lettura_pdf::righe(allegato)?;
            Ok(match lettura_pdf::preventivo(&documento, &righe) {
                Ok(p) => {
                    let conosciuto = demo::archivio().riconosci(&p.fornitore).is_some();
                    json!({ "righe": righe, "preventivo": p, "conosciuto": conosciuto })
                }
                Err(mancano) => json!({ "righe": righe, "mancano": mancano }),
            })
        }
        Richiesta::Regole { regole } => {
            regole.controlla()?;
            json_di(demo::documento_regole(&regole))
        }
        Richiesta::Confronta { preventivi: letti, manuali, ipotesi, regole } => {
            let mut archivio = demo::archivio();
            if let Some(regole) = regole {
                regole.controlla()?;
                archivio.regole = regole;
            }
            let mut offerte = letti.iter().map(|p| archivio.completa(p)).collect::<Esito<Vec<_>>>()?;
            for m in manuali {
                offerte.push(m.in_offerta()?);
            }
            for i in &ipotesi {
                preventivi::supponi(&mut offerte, i)?;
            }
            json_di(preventivi::confronta(&offerte, &archivio.regole)?)
        }
        Richiesta::Tempi { passaggi, accesi } => json_di(collo_di_bottiglia::calcola(&passaggi, &accesi)?),
        Richiesta::Mcp { corpo } => {
            let r = mcp::gestisci(&corpo, &preventivi_demo());
            Ok(json!({ "stato": r.stato, "corpo": r.corpo }))
        }
    }
}

/// Esegue una richiesta e restituisce sempre un JSON.
pub fn rispondi(richiesta: &[u8], allegato: &[u8]) -> String {
    let esito = serde_json::from_slice(richiesta)
        .map_err(|e| Errore(format!("Dati non validi: {e}")))
        .and_then(|r| esegui(r, allegato));
    match esito {
        Ok(v) => json!({ "ok": v }),
        Err(e) => json!({ "errore": e.0 }),
    }
    .to_string()
}

#[cfg(target_arch = "wasm32")]
mod confine {
    /// Riserva `len` byte che JavaScript riempie prima di chiamare `chiama`.
    #[unsafe(no_mangle)]
    pub extern "C" fn riserva(len: usize) -> *mut u8 {
        Box::into_raw(vec![0_u8; len].into_boxed_slice()).cast()
    }

    /// # Safety
    /// `ptr` e `len` devono arrivare da `riserva` o dalla risposta di `chiama`, una volta sola.
    #[unsafe(no_mangle)]
    pub unsafe extern "C" fn libera(ptr: *mut u8, len: usize) {
        drop(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)) });
    }

    /// Restituisce indirizzo (32 bit alti) e lunghezza (32 bit bassi) della risposta in UTF-8.
    ///
    /// # Safety
    /// Le due coppie devono arrivare da `riserva`. Restano di chi chiama, che poi le libera.
    #[unsafe(no_mangle)]
    pub unsafe extern "C" fn chiama(r: *const u8, r_len: usize, a: *const u8, a_len: usize) -> u64 {
        let (richiesta, allegato) =
            unsafe { (std::slice::from_raw_parts(r, r_len), std::slice::from_raw_parts(a, a_len)) };
        let risposta = super::rispondi(richiesta, allegato).into_bytes().into_boxed_slice();
        let len = risposta.len();
        ((Box::into_raw(risposta).cast::<u8>() as u64) << 32) | len as u64
    }
}
