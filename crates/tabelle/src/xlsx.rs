//! Quanto basta di un file .xlsx: un archivio zip con dentro dei documenti XML.
//!
//! Le librerie più complete chiedono funzioni del browser, e il motore non deve averne nessuna.

use motore::giorni;
use roxmltree::{Document, Node, ParsingOptions};
use std::collections::HashMap;
use std::io::{Cursor, Read};
use zip::ZipArchive;

/// Un file da pochi KB può contenere gigabyte: oltre questa misura non si apre.
const MASSIMO_XML: u64 = 40_000_000;
const MASSIMO_NODI: u32 = 2_000_000;
const MASSIMO_COLONNE: usize = 100;
/// Il giorno zero di Excel, contato dal 1970, e quello dei vecchi file per Mac.
const ZERO_1900: i64 = -25_569;
const ZERO_1904: i64 = -24_107;

#[derive(Debug, Clone, Default, PartialEq)]
pub enum Cella {
    #[default]
    Vuota,
    Numero(f64),
    /// `AAAA-MM-GG`.
    Data(String),
    Testo(String),
    /// Un errore di formula o un vero/falso.
    Altro(String),
}

/// Il numero della riga come si vede in Excel, e le sue celle da sinistra.
pub type Riga = (usize, Vec<Cella>);

pub struct Xlsx<'a> {
    zip: ZipArchive<Cursor<&'a [u8]>>,
    /// Nome del foglio e file che lo contiene.
    fogli: Vec<(String, String)>,
    testi: Vec<String>,
    /// Per ogni stile, se mostra una data.
    date: Vec<bool>,
    zero: i64,
}

fn figli<'a, 'i>(nodo: Node<'a, 'i>, nome: &'static str) -> impl Iterator<Item = Node<'a, 'i>> {
    nodo.children().filter(move |n| n.tag_name().name() == nome)
}

fn figlio<'a, 'i>(nodo: Node<'a, 'i>, nome: &'static str) -> Option<Node<'a, 'i>> {
    figli(nodo, nome).next()
}

/// Un attributo, qualunque sia il suo prefisso.
fn attributo<'a>(nodo: Node<'a, '_>, nome: &str) -> Option<&'a str> {
    nodo.attributes().find(|a| a.name() == nome).map(|a| a.value())
}

/// Il testo di una cella, che può essere diviso in pezzi con stili diversi.
fn testo(nodo: Node) -> String {
    let pezzo = |n: Node| figli(n, "t").filter_map(|t| t.text()).collect::<String>();
    pezzo(nodo) + &figli(nodo, "r").map(pezzo).collect::<String>()
}

/// Se un formato numerico mostra una data: `dd/mm/yyyy` sì, `#,##0 "di sconto"` no.
fn mostra_data(formato: &str) -> bool {
    let mut lettere = String::new();
    let mut caratteri = formato.chars();
    while let Some(c) = caratteri.next() {
        match c {
            '"' => drop(caratteri.by_ref().find(|c| *c == '"')),
            '[' => drop(caratteri.by_ref().find(|c| *c == ']')),
            '\\' | '_' | '*' => drop(caratteri.next()),
            _ => lettere.extend(c.to_lowercase()),
        }
    }
    lettere.contains('y') || lettere.contains('d') && lettere.contains('m')
}

/// `C12` è la terza colonna: 2.
fn colonna(posizione: &str) -> Option<usize> {
    let mut n = 0_usize;
    for b in posizione.bytes().take_while(u8::is_ascii_alphabetic) {
        n = n.checked_mul(26)?.checked_add(usize::from(b.to_ascii_uppercase() - b'A') + 1)?;
    }
    n.checked_sub(1)
}

impl<'a> Xlsx<'a> {
    pub fn apri(file: &'a [u8]) -> Option<Self> {
        let mut zip = ZipArchive::new(Cursor::new(file)).ok()?;
        let libro = leggi_file(&mut zip, "xl/workbook.xml")?;
        let relazioni = leggi_file(&mut zip, "xl/_rels/workbook.xml.rels")?;
        let relazioni = documento(&relazioni)?;
        let file_di: HashMap<&str, String> = figli(relazioni.root_element(), "Relationship")
            .filter_map(|r| {
                let dove = attributo(r, "Target")?;
                let dove = dove.strip_prefix('/').map_or_else(|| format!("xl/{dove}"), str::to_string);
                Some((attributo(r, "Id")?, dove))
            })
            .collect();
        let libro = documento(&libro)?;
        let radice = libro.root_element();
        let fogli = figli(figlio(radice, "sheets")?, "sheet")
            .filter_map(|f| {
                Some((attributo(f, "name")?.to_string(), file_di.get(attributo(f, "id")?)?.clone()))
            })
            .collect();
        let del_1904 = figlio(radice, "workbookPr")
            .and_then(|p| attributo(p, "date1904"))
            .is_some_and(|v| matches!(v, "1" | "true"));
        let testi = match leggi_file(&mut zip, "xl/sharedStrings.xml") {
            Some(xml) => figli(documento(&xml)?.root_element(), "si").map(testo).collect(),
            None => Vec::new(),
        };
        let date = match leggi_file(&mut zip, "xl/styles.xml") {
            Some(xml) => stili_con_data(&documento(&xml)?),
            None => Vec::new(),
        };
        Some(Self { zip, fogli, testi, date, zero: if del_1904 { ZERO_1904 } else { ZERO_1900 } })
    }

    pub fn fogli(&self) -> impl Iterator<Item = &str> {
        self.fogli.iter().map(|(nome, _)| nome.as_str())
    }

    /// Le righe di un foglio, senza quelle che nel file non ci sono.
    pub fn righe(&mut self, foglio: &str) -> Option<Vec<Riga>> {
        let dove = self.fogli.iter().find(|(nome, _)| nome == foglio)?.1.clone();
        let xml = leggi_file(&mut self.zip, &dove)?;
        let documento = documento(&xml)?;
        let mut lette: Vec<Riga> = Vec::new();
        for riga in figli(figlio(documento.root_element(), "sheetData")?, "row") {
            let seguente = lette.last().map_or(1, |(n, _)| n + 1);
            let numero = attributo(riga, "r").and_then(|r| r.parse().ok()).unwrap_or(seguente);
            let mut celle: Vec<Cella> = Vec::new();
            for c in figli(riga, "c") {
                let i = attributo(c, "r").and_then(colonna).unwrap_or(celle.len());
                if i >= MASSIMO_COLONNE {
                    break;
                }
                if celle.len() <= i {
                    celle.resize(i + 1, Cella::Vuota);
                }
                celle[i] = self.cella(c);
            }
            lette.push((numero, celle));
        }
        Some(lette)
    }

    fn cella(&self, c: Node) -> Cella {
        let valore = figlio(c, "v").and_then(|v| v.text()).unwrap_or_default();
        let come_testo = |t: String| if t.trim().is_empty() { Cella::Vuota } else { Cella::Testo(t) };
        match attributo(c, "t").unwrap_or("n") {
            "s" => come_testo(valore.parse().ok().and_then(|i: usize| self.testi.get(i)).cloned().unwrap_or_default()),
            "inlineStr" => come_testo(figlio(c, "is").map(testo).unwrap_or_default()),
            "str" | "d" => come_testo(valore.to_string()),
            "n" if valore.is_empty() => Cella::Vuota,
            "n" => {
                let Ok(n) = valore.parse::<f64>() else { return Cella::Altro(valore.to_string()) };
                let stile: usize = attributo(c, "s").and_then(|s| s.parse().ok()).unwrap_or(0);
                if self.date.get(stile) == Some(&true) && (1.0..200_000.0).contains(&n) {
                    return Cella::Data(giorni::data(n.floor() as i64 + self.zero));
                }
                Cella::Numero(n)
            }
            _ => Cella::Altro(valore.to_string()),
        }
    }
}

fn leggi_file(zip: &mut ZipArchive<Cursor<&[u8]>>, nome: &str) -> Option<String> {
    let mut xml = String::new();
    zip.by_name(nome).ok()?.take(MASSIMO_XML + 1).read_to_string(&mut xml).ok()?;
    (xml.len() as u64 <= MASSIMO_XML).then_some(xml)
}

fn documento(xml: &str) -> Option<Document<'_>> {
    let opzioni = ParsingOptions { nodes_limit: MASSIMO_NODI, ..ParsingOptions::default() };
    Document::parse_with_options(xml.trim_start_matches('\u{feff}'), opzioni).ok()
}

fn stili_con_data(stili: &Document) -> Vec<bool> {
    let radice = stili.root_element();
    let scritti: HashMap<&str, bool> = figlio(radice, "numFmts")
        .into_iter()
        .flat_map(|n| figli(n, "numFmt"))
        .filter_map(|f| Some((attributo(f, "numFmtId")?, mostra_data(attributo(f, "formatCode")?))))
        .collect();
    let mostra = |id: &str| match scritti.get(id) {
        Some(data) => *data,
        // I formati di data che Excel conosce già, compresi quelli che cambiano con la lingua.
        None => matches!(id.parse(), Ok(14..=17 | 22 | 27..=31 | 34..=36 | 50..=54 | 57 | 58)),
    };
    figlio(radice, "cellXfs")
        .into_iter()
        .flat_map(|x| figli(x, "xf"))
        .map(|x| attributo(x, "numFmtId").is_some_and(mostra))
        .collect()
}

#[cfg(test)]
mod prove {
    use super::*;

    #[test]
    fn formati_di_data_e_colonne() {
        for data in ["dd/mm/yyyy", "[$-410]d mmmm yyyy;@", "d\\-m", "mmm\\-yy"] {
            assert!(mostra_data(data), "{data}");
        }
        for altro in ["General", "#,##0.00 \"€\"", "#,##0 \"giorni di ritardo medio\"", "[Red]0", "hh:mm", "0.00E+00"] {
            assert!(!mostra_data(altro), "{altro}");
        }
        assert_eq!((colonna("A1"), colonna("Z9"), colonna("AA10"), colonna("7")), (Some(0), Some(25), Some(26), None));
    }
}
