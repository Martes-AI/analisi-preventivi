"""Genera i sei PDF di esempio in public/documenti/.

Azienda, fornitori e importi sono inventati.
Uso: pip install reportlab && python3 strumenti/genera_pdf.py
"""
from pathlib import Path

from reportlab import rl_config
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table

rl_config.invariant = 1  # stesso contenuto, stesso file: niente data di creazione
USCITA = Path(__file__).resolve().parent.parent / "public" / "documenti"
CLIENTE = "Concessionario Aurelia, Ufficio acquisti, Modena"
ARTICOLO = "Supporti per wallbox a disegno CA-2216"
LARGHEZZA = 170 * mm


def testo(t, font, corpo=11, colore="#1a1a1a", dopo=0, allinea=0):
    stile = ParagraphStyle("x", fontName=font, fontSize=corpo, leading=corpo * 1.4,
                           textColor=HexColor(colore), spaceAfter=dopo, alignment=allinea)
    return Paragraph(t, stile)


def salva(nome, titolo, contenuto, colore):
    def banda(tela, _):
        tela.setFillColor(HexColor(colore))
        tela.rect(0, A4[1] - 5 * mm, A4[0], 5 * mm, stroke=0, fill=1)

    SimpleDocTemplate(str(USCITA / nome), pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm,
                      topMargin=22 * mm, bottomMargin=22 * mm, title=titolo, author="Analisi Preventivi",
                      subject="Documento dimostrativo: aziende e importi sono inventati.",
                      ).build(contenuto, onFirstPage=banda, onLaterPages=banda)


def preventivo(f):
    n, b, c = f["font"], f["grassetto"], f["colore"]
    righe = [("Consegna", f"{f['consegna']} giorni dalla data dell'ordine" + f.get("consegna_nota", "")),
             ("Pagamento", f"{f['pagamento']} giorni data fattura"),
             ("Garanzia", f"{f['garanzia']} mesi"),
             ("Qualità", f["qualita"]),
             ("Condizioni", "Per quanto non indicato valgono le nostre condizioni generali di vendita, "
                            "già in vostro possesso."),
             ("Validità", "60 giorni")]
    voci = Table(
        [[testo(t, b, 10, "#ffffff", allinea=a) for t, a in
          (("Descrizione", 0), ("Q.tà", 2), ("Prezzo", 2), ("Totale", 2))],
         [testo(ARTICOLO, n), testo("1.000", n, allinea=2),
          testo(f"{f['unitario']} €", n, allinea=2), testo(f"{f['totale']} €", n, allinea=2)]],
        colWidths=[LARGHEZZA - 84 * mm, 20 * mm, 28 * mm, 36 * mm],
        style=[("BACKGROUND", (0, 0), (-1, 0), HexColor(c)), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
               ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
               ("LINEBELOW", (0, 1), (-1, 1), 0.6, HexColor("#bbbbbb"))])
    totale = Table([[testo("Totale offerta, IVA esclusa", b, 12), testo(f"{f['totale']} €", b, 20, c, allinea=2)]],
                   colWidths=[LARGHEZZA - 70 * mm, 70 * mm],
                   style=[("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 10)])
    dettagli = Table([[testo(a, b), testo(v, n)] for a, v in righe], colWidths=[42 * mm, LARGHEZZA - 42 * mm],
                     style=[("VALIGN", (0, 0), (-1, -1), "TOP"),
                            ("LINEBELOW", (0, 0), (-1, -1), 0.4, HexColor("#dddddd")),
                            ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)])
    salva(f"Preventivo_Fornitore_{f['lettera']}.pdf", f"Offerta {f['numero']}", [
        testo(f["ragione"], b, 22, c), testo(f["mestiere"], n, 10, "#555555", 20),
        testo(f"Offerta n. {f['numero']} del {f['data']}", b, 13, dopo=4),
        testo(f"Spett.le {CLIENTE}", n, dopo=16), voci, Spacer(1, 4), totale, Spacer(1, 22), dettagli,
        Spacer(1, 22), testo(f["firma"], n)], c)


def condizioni(f):
    n, b, c = f["font"], f["grassetto"], f["colore"]
    flusso = [testo(f["ragione"], b, 22, c, 2), testo("Condizioni generali di vendita, edizione 2025", b, 14, dopo=18)]
    for i, (titolo, corpo) in enumerate(f["articoli"], 1):
        flusso += [testo(f"{i}. {titolo}", b, 12, dopo=2), testo(corpo, n, dopo=12)]
    salva(f"Condizioni_generali_Fornitore_{f['lettera']}.pdf", "Condizioni generali di vendita", flusso, c)


COMPRESI = [("Resa e trasporto", "La merce è resa franco destino. Trasporto e assicurazione sono compresi nel prezzo."),
            ("Attrezzaggio", "Per i particolari a disegno l'attrezzaggio è compreso nel prezzo.")]
FORNITORI = [
    dict(lettera="A", ragione="Fornitore A S.r.l.", mestiere="Carpenteria metallica di precisione, Brescia",
         numero="2026/214", data="17 dicembre 2026", unitario="38,00", totale="38.000,00",
         consegna=15, consegna_nota=", con linea dedicata", pagamento=60, garanzia=24,
         qualita="Controllo dimensionale sul 100% dei pezzi, certificato del materiale 3.1 compreso nel prezzo",
         firma="Restiamo a disposizione per avviare subito la produzione.<br/>Ufficio commerciale, Fornitore A S.r.l.",
         colore="#0f5c8a", font="Helvetica", grassetto="Helvetica-Bold",
         articoli=[("Ordini", "L'ordine è valido dopo la nostra conferma scritta."),
                   ("Prezzi", "I prezzi si intendono al netto di IVA e di quanto indicato agli articoli 3 e 4."),
                   ("Resa e trasporto", "La merce è resa franco fabbrica, stabilimento di Brescia. "
                                        "Trasporto e assicurazione sono a carico del cliente."),
                   ("Attrezzaggio", "Per i particolari a disegno l'attrezzaggio è fatturato a parte, "
                                    "1.600 € per ogni codice, insieme alla prima consegna."),
                   ("Termini di consegna", "I termini sono indicativi. Un ritardo non dà diritto a penali né a rimborsi."),
                   ("Garanzia", "La garanzia copre la sostituzione dei pezzi difettosi, esclusi i costi di fermo lavori."),
                   ("Pagamenti", "Vale il termine indicato in offerta.")]),
    dict(lettera="B", ragione="Fornitore B S.p.A.", mestiere="Officina meccanica, Reggio Emilia",
         numero="1187/26", data="18 dicembre 2026", unitario="41,20", totale="41.200,00",
         consegna=30, pagamento=30, garanzia=12, qualita="Controllo dimensionale a campione",
         firma="Distinti saluti,<br/>Fornitore B S.p.A.",
         colore="#6b2d2d", font="Times-Roman", grassetto="Times-Bold",
         articoli=[("Ordini", "L'ordine si conferma per iscritto."), ("Prezzi", "I prezzi si intendono al netto di IVA."),
                   *COMPRESI, ("Termini di consegna", "Dopo cinque giorni di ritardo si applica una penale.")]),
    dict(lettera="C", ragione="Fornitore C S.r.l.", mestiere="Carpenteria leggera, Bologna",
         numero="C-26-318", data="18 dicembre 2026", unitario="42,50", totale="42.500,00",
         consegna=25, pagamento=30, garanzia=12,
         qualita="Controllo dimensionale a campione, certificato del materiale su richiesta",
         firma="Cordiali saluti,<br/>Fornitore C S.r.l.",
         colore="#3d3d3d", font="Helvetica", grassetto="Helvetica-Bold",
         articoli=[("Ordini", "L'ordine si conferma per iscritto."), ("Prezzi", "I prezzi si intendono al netto di IVA."),
                   *COMPRESI, ("Termini di consegna", "I termini sono indicativi e non prevedono penali.")]),
]

if __name__ == "__main__":
    USCITA.mkdir(parents=True, exist_ok=True)
    for fornitore in FORNITORI:
        preventivo(fornitore)
        condizioni(fornitore)
    print(*sorted(p.name for p in USCITA.glob("*.pdf")), sep="\n")
