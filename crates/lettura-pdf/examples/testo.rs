//! Stampa il testo di un PDF, una riga per riga, con le celle separate da tabulazioni.
//! Serve a rigenerare i file in dati/documenti/ (vedi strumenti/genera-testi.sh).

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let percorso = std::env::args().nth(1).ok_or("uso: testo <file.pdf>")?;
    for riga in lettura_pdf::righe(&std::fs::read(percorso)?)? {
        println!("{}", riga.join("\t"));
    }
    Ok(())
}
