// Parla con motore.wasm, il programma Rust che fa i conti. Lo usano la pagina e il server.

const codifica = new TextEncoder();
const decodifica = new TextDecoder();

export function creaMotore(modulo) {
  let rust = null;

  const scrivi = (byte) => {
    const indirizzo = rust.riserva(byte.length);
    new Uint8Array(rust.memory.buffer, indirizzo, byte.length).set(byte);
    return indirizzo;
  };

  /** Manda una richiesta e restituisce il risultato. Lancia un Error con una frase leggibile. */
  return function chiedi(richiesta, allegato = new Uint8Array()) {
    rust ??= new WebAssembly.Instance(modulo).exports;
    const testo = codifica.encode(JSON.stringify(richiesta));
    let risposta;
    try {
      const a = scrivi(testo);
      const b = scrivi(allegato);
      const doppio = rust.chiama(a, testo.length, b, allegato.length);
      const indirizzo = Number(BigInt.asUintN(32, doppio >> 32n));
      const lunghezza = Number(BigInt.asUintN(32, doppio));
      risposta = JSON.parse(decodifica.decode(new Uint8Array(rust.memory.buffer, indirizzo, lunghezza)));
      rust.libera(a, testo.length);
      rust.libera(b, allegato.length);
      rust.libera(indirizzo, lunghezza);
    } catch (causa) {
      rust = null; // dopo un blocco la memoria non è più affidabile: si riparte da zero
      throw new Error('Non sono riuscito a fare questo conto.', { cause: causa });
    }
    if (risposta.errore) throw new Error(risposta.errore);
    return risposta.ok;
  };
}
