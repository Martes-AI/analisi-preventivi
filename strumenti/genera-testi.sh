#!/usr/bin/env bash
# Rifà dati/documenti/*.tsv dal testo dei PDF in public/documenti/.
set -euo pipefail
cd "$(dirname "$0")/.."
for lettera in A B C; do
  minuscola=$(printf %s "$lettera" | tr '[:upper:]' '[:lower:]')
  cargo run -q -p lettura-pdf --example testo -- "public/documenti/Preventivo_Fornitore_$lettera.pdf" > "dati/documenti/preventivo-fornitore-$minuscola.tsv"
  cargo run -q -p lettura-pdf --example testo -- "public/documenti/Condizioni_generali_Fornitore_$lettera.pdf" > "dati/documenti/condizioni-fornitore-$minuscola.tsv"
done
