#!/usr/bin/env bash
# Compila i conti e la lettura dei PDF in WebAssembly e li mette in public/.
# lopdf porta con sé un generatore di numeri casuali che serve solo a cifrare i PDF:
# qui non si cifra niente, quindi lo si dichiara assente invece di collegarlo al browser.
set -euo pipefail
cd "$(dirname "$0")/.."
RUSTFLAGS='--cfg getrandom_backend="unsupported"' \
  cargo build --release --target wasm32-unknown-unknown --target-dir target/browser -p ponte
cp target/browser/wasm32-unknown-unknown/release/ponte.wasm public/motore.wasm
ls -lh public/motore.wasm | awk '{print "public/motore.wasm", $5}'
