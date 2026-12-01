# Avisos de terceros (Third-party notices)

Pradera es Apache-2.0 (ver [LICENSE](LICENSE) y [NOTICE](NOTICE)). Este archivo lista todo lo que **no es de Pradera** y viaja con el repositorio o con la extensión empaquetada, con su origen y su licencia. Si falta algo o algo está mal, abre un issue.

## 1. Código que se incluye dentro del paquete

| Componente | Dónde está | Licencia | Origen |
|---|---|---|---|
| **three.js** r170 (más `CCDIKSolver`, `SkeletonUtils`, `OutlineEffect`, `GLTFLoader` de `examples/jsm`) | `media/video/vendor/pradera-three.js`, y empaquetado en `dist/webview.js` | MIT, © 2010-2024 three.js authors | https://github.com/mrdoob/three.js · texto en `media/video/vendor/three.LICENSE` |
| **mp4-muxer** 5.x | `media/video/vendor/mp4-muxer.js`, y empaquetado en `dist/` | MIT, © 2023 Vanilagy | https://github.com/Vanilagy/mp4-muxer · texto en `media/video/vendor/mp4-muxer.LICENSE` |
| **pdf.js** (el que trae `unpdf`) | `media/ocr/vendor/pdfjs.mjs` (copiado en la compilación desde `node_modules/unpdf`) | Apache-2.0, © Mozilla Foundation | https://github.com/mozilla/pdf.js · licencia en `media/ocr/LICENSE-Apache-2.0.txt`, aviso en `media/ocr/NOTICE.md` |
| **Datos de idioma de Tesseract** (`eng` y `spa`, modelos «best», LSTM) | `media/ocr/lang/*.traineddata.gz` (copiados en la compilación desde `@tesseract.js-data/*`) | Apache-2.0, © los autores de Tesseract / Google | https://github.com/tesseract-ocr/tessdata_best · licencia en `media/ocr/LICENSE-Apache-2.0.txt`, aviso en `media/ocr/NOTICE.md` |
| **tesseract.js** y **tesseract.js-core** (WebAssembly) | empaquetados en `dist/` (`tesseract-core*.wasm`, `ocr-worker.js`) | Apache-2.0 | https://github.com/naptha/tesseract.js |
| **sql.js** (SQLite en WebAssembly) | `dist/sql-wasm.wasm` | MIT | https://github.com/sql-js/sql.js |

### Dependencias de npm (se instalan con `npm install` y se empaquetan en `dist/`)

`@modelcontextprotocol/sdk` (MIT) · `cheerio` (MIT) · `docx` (MIT) · `exceljs` (MIT) · `fast-glob` (MIT) · `fast-xml-parser` (MIT) · `imapflow` (MIT) · `jszip` (MIT o GPL-3.0-or-later; se usa bajo MIT) · `mailparser` (MIT) · `mammoth` (BSD-2-Clause) · `mp4-muxer` (MIT) · `mysql2` (MIT) · `node-cron` (ISC) · `nodemailer` (MIT-0) · `pdf-lib` (MIT) · `pg` (MIT) · `puppeteer-core` (Apache-2.0) · `sql.js` (MIT) · `tesseract.js` (Apache-2.0) · `three` (MIT) · `unpdf` (MIT) · `yaml` (ISC) · `zod` (MIT) · `@tesseract.js-data/eng` y `@tesseract.js-data/spa` (MIT el paquete; los datos, Apache-2.0).

La lista exacta y las versiones están en `package.json` y `package-lock.json`; cada paquete trae su propia licencia dentro de `node_modules/`.

## 2. Código adaptado de terceros (ideas y partes portadas)

Detalle completo en [media/video/THIRD_PARTY.md](media/video/THIRD_PARTY.md). En resumen:

- **cth9191/animate** — MIT, © cth9191. Partes portadas a mano a `media/video/pradera-kit.js` y a `skills/`.
- **LottieFiles/motion-design-skill** — MIT, © 2025 LottieFiles. Tablas de duración y curvas con nombre.
- **greensock/gsap-skills** (MIT, © GreenSock), **darkroomengineering/lenis** (MIT, © darkroom.engineering), **heygen-com/hyperframes** (Apache-2.0), **material-components-android** `Motion.md` (Apache-2.0): solo principios y valores; no se copió código.
- **Motion Architect** (MIT): base de algunas plantillas de Remotion citadas en `docs/generacion-local.md`.

## 3. Fuentes tipográficas (SIL Open Font License 1.1)

En `media/fonts/` (subconjunto latino en WOFF2, obtenidas del repositorio oficial `google/fonts`). Cada licencia está en `media/fonts/LICENSES/` y el origen de cada familia en `media/fonts/fuentes.json`.

- **Anton** · **Archivo Black** · **Instrument Serif** · **JetBrains Mono** · **Space Grotesk** · **Space Mono** — todas OFL-1.1. Ninguna declara «Reserved Font Name» en su aviso, por eso el subconjunto es una versión legítima. Las fuentes no se venden por separado.

## 4. Modelos 3D (CC0 1.0, dominio público)

- **Quaternius** — *Universal Base Characters* y *Universal Animation Library 1 y 2* (versión Standard). `media/models/quaternius/` · CC0 1.0 (`LICENSE-CC0.txt`) · https://quaternius.com. Se empaquetaron de `.gltf` a `.glb` y se quitaron las texturas de normal y rugosidad; mallas, esqueleto y clips no se tocaron. Detalle en `media/models/quaternius/FUENTE.md`.
- **KayKit** (Kay Lousberg) — *Adventurers 2.0* y *Character Animations 1.1* (versión FREE). `media/models/kaykit/` · CC0 1.0 (`LICENSE-CC0.txt`) · https://kaylousberg.com. Copiados sin cambios. El autor pide no revender copias sin modificar del pack. Detalle en `media/models/kaykit/FUENTE.md`.

> Los modelos 3D de la pradera (`samoyedo`, `gata`, `robot`, `zorro`, `mapache` y `scene`, en `media/models/`) son **modelos propios, generados por los scripts de este repositorio**: `blender/gen.py` (Blender, solo `bpy`/`bmesh`, sin mallas externas) y `scripts/gen-fauna.mjs` (three.js). No usan assets de terceros.

## 5. Movimiento capturado (atribución obligatoria)

Las curvas de animación 2D derivadas del *CMU Graphics Lab Motion Capture Database* (tabla `MOCAP` dentro de `media/video/pradera-kit.js`, generada por `scripts/mocap-a-claves.mjs`) provienen de datos de http://mocap.cs.cmu.edu/ («free for all uses»; se pueden usar incluso en productos comerciales, pero **los datos no se pueden revender, ni convertidos**).

> *The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.*

Los archivos crudos (ASF/AMC) **no se redistribuyen** aquí. Texto de la licencia: `media/models/mocap/LICENCIA.txt`; clips y sujetos usados: `media/models/mocap/FUENTE.md`.

## 6. Documentación y datos de ejemplo

- La **voz** de los videos de muestra de `docs/muestras/` es la de Windows (`System.Speech`), no una voz clonada ni de un servicio.
- Las muestras de `docs/muestras/` son videos generados por el propio Pradera con datos inventados («datos de muestra, no reales»); la música es sintética, generada por código.
- `examples/guion-editorial/modelo-ia-conceptual.png` es una ilustración conceptual **generada con una herramienta de imágenes con IA** para la muestra editorial (el pedido está en el `.prompt.txt` vecino). No representa una marca ni un producto reales.
- Las URL de ejemplo (`example.com`, `tutienda.cl`) son marcadores de ejemplo.

## 7. Marcas

YouTube, Google, LinkedIn, Instagram, Facebook, Threads, Meta, TikTok, ElevenLabs, Higgsfield, Claude, Codex, OpenAI, Ollama, Visual Studio Code y otros nombres citados son marcas de sus dueños. Pradera es un proyecto independiente y **no está afiliado, respaldado ni patrocinado** por ellos.
