# Aviso de los componentes de OCR (Apache-2.0)

Estos archivos se copian durante `npm run build` desde `node_modules` y viajan con la extensión para que el OCR funcione sin descargar nada la primera vez.

| Archivo | Qué es | Licencia | Origen |
|---|---|---|---|
| `lang/eng.traineddata.gz`, `lang/spa.traineddata.gz` | Datos de idioma de Tesseract (modelos «best», LSTM, enteros) | Apache-2.0 | https://github.com/tesseract-ocr/tessdata_best (vía el paquete npm `@tesseract.js-data/*`) |
| `vendor/pdfjs.mjs` | pdf.js de Mozilla, tal como lo empaqueta `unpdf` | Apache-2.0 (© Mozilla Foundation); `unpdf` es MIT | https://github.com/mozilla/pdf.js |

El texto completo de la licencia Apache 2.0 está en [`LICENSE-Apache-2.0.txt`](LICENSE-Apache-2.0.txt). Estos archivos **no se modificaron**.

Los módulos de Tesseract en WebAssembly (`tesseract-core*.wasm`) y `tesseract.js` también son Apache-2.0; ver `THIRD_PARTY_NOTICES.md` en la raíz.
