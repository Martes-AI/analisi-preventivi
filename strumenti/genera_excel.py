"""Genera l'Excel di esempio da scaricare, quello delle riprese del README e i due file delle prove.

L'esempio ha gli stessi dati di dati/*.csv: una prova in crates/ponte controlla che coincidano.
Uso: pip install openpyxl && python3 strumenti/genera_excel.py
"""
import csv
from datetime import date
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

RADICE = Path(__file__).resolve().parent.parent
EURO, GIORNO, NUMERO = '#,##0.00 "€"', "dd/mm/yyyy", "#,##0"


def foglio(wb, nome, colonne, righe):
    """`colonne` ha titolo, larghezza e formato."""
    f = wb.create_sheet(nome)
    f.append([titolo for titolo, _, _ in colonne])
    for riga in righe:
        f.append(riga)
    for cella, (_, larghezza, formato) in zip(f[1], colonne):
        cella.font = Font(name="Arial", size=11, bold=True, color="FFFFFF")
        cella.fill = PatternFill("solid", fgColor="14532D")
        cella.alignment = Alignment(vertical="center")
        f.column_dimensions[cella.column_letter].width = larghezza
        for sotto in f[cella.column_letter][1:]:
            sotto.font = Font(name="Arial", size=11)
            if formato:
                sotto.number_format = formato
    f.row_dimensions[1].height = 24
    f.freeze_panes = "A2"
    return f


def leggi(nome):
    with open(RADICE / "dati" / nome, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f, delimiter=";"))


def esempio(uscita, consegne):
    wb = Workbook()
    wb.remove(wb.active)
    f = foglio(wb, "Fornitori",
               [("Fornitore", 20, None), ("Sede", 20, None), ("Resa", 20, None), ("Attrezzaggio (€)", 20, EURO)],
               [[r["fornitore"], r["sede"], r["resa"], int(r["attrezzaggio_euro"])] for r in leggi("fornitori.csv")])
    scelta = DataValidation(type="list", formula1='"Franco fabbrica,Franco destino"', allow_blank=False,
                            showErrorMessage=True, errorTitle="Resa", error="Scegli Franco fabbrica o Franco destino.")
    f.add_data_validation(scelta)
    scelta.add("C2:C501")
    foglio(wb, "Consegne",
           [("Fornitore", 20, None), ("Ordine", 12, None), ("Articolo", 32, None), ("Consegna prevista", 22, GIORNO),
            ("Consegna effettiva", 22, GIORNO), ("Urgenze (€)", 16, EURO)],
           [[r["fornitore"], r["ordine"], r["articolo"], date.fromisoformat(r["prevista"]),
             date.fromisoformat(r["effettiva"]), int(r["urgenze_euro"])] for r in consegne])
    foglio(wb, "Corrieri",
           [("Partenza", 20, None), ("Arrivo", 16, None), ("Oltre kg", 14, NUMERO), ("Fino a kg", 14, NUMERO), ("Prezzo (€)", 16, EURO)],
           [[r["partenza"], r["arrivo"], int(r["oltre_kg"]), int(r["fino_a_kg"]), int(r["prezzo_euro"])] for r in leggi("corrieri.csv")])
    wb.save(uscita)


def puntuale(riga):
    """Lo stesso ordine del Fornitore A, arrivato in tempo: nella GIF si vede il costo vero scendere."""
    return riga | {"effettiva": riga["prevista"], "urgenze_euro": "0"} if riga["fornitore"] == "Fornitore A" else riga


def prova(nome, fogli):
    wb = Workbook()
    wb.active.title = "Note"
    wb.active.append(["Un foglio in più non disturba"])
    for titolo, righe in fogli.items():
        f = wb.create_sheet(titolo)
        for riga in righe:
            f.append(riga)
    cartella = RADICE / "prove" / "excel"
    cartella.mkdir(exist_ok=True)
    wb.save(cartella / nome)


if __name__ == "__main__":
    esempio(RADICE / "public" / "documenti" / "Dati_Concessionario_Aurelia.xlsx", leggi("consegne.csv"))
    esempio(RADICE / "strumenti" / "riprese" / "I_miei_dati.xlsx", [puntuale(r) for r in leggi("consegne.csv")])
    # Un'altra azienda: titolo sopra le colonne, ordine diverso, numeri e date scritti come testo.
    prova("altra-azienda.xlsx", {
        "FORNITORI": [["I nostri fornitori"], [], ["Resa", "Attrezzaggio", "Note", "Sede", "Fornitore"],
                      ["franco fabbrica", "2.000,00 €", "x", "Torino", "Fornitore A"],
                      ["Franco Destino", 0, None, "Verona", "Officina Nord"]],
        "Consegne": [["Fornitore", "Consegna prevista", "Consegna effettiva", "Urgenze (€)", "Ordine"],
                     ["fornitore a", "10/02/2026", "20/02/2026", 1000, 7],
                     ["Fornitore A", date(2026, 5, 4), date(2026, 5, 4), 0, 8],
                     ["Fornitore A", date(2026, 12, 4), None, None, 9],
                     [],
                     ["Officina Sud", date(2026, 5, 4), date(2026, 5, 9), 0, 10]],
        "Corrieri": [["Partenza", "Oltre kg", "Fino a kg", "Prezzo"], ["TORINO", 0, "3.000", "2.100"]],
    })
    prova("da-correggere.xlsx", {
        "Fornitori": [["Fornitore", "Sede", "Resa", "Attrezzaggio"], ["Fornitore A", "Brescia", "a carico nostro", 1600],
                      ["Fornitore B", "Reggio Emilia", "Franco destino", None]],
        "Consegne": [["Fornitore", "Consegna prevista", "Consegna effettiva", "Urgenze"],
                     ["Fornitore A", date(2026, 2, 10), "31/02/2026", 0]],
        "Corrieri": [["Partenza", "Oltre kg", "Fino a kg"], ["Brescia", 0, 1000]],
    })
