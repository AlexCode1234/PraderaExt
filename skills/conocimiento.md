---
name: Base de conocimiento
description: Leer todos los documentos de una carpeta (PDF, Word, Excel, PowerPoint, texto), guardarlos en una base de datos SQL y buscar o preguntar sobre ellos con fuentes
triggers: base de conocimiento, conocimiento, documentos, pdf, pdfs, carpeta, ingestar, ingesta, indexar, biblioteca, manuales, contratos, preguntar a mis documentos, buscar en mis documentos, rag, embeddings, trozos, chunks
---
**Qué tarjeta usar** (`kind: "kb"`; `connection` por defecto `"pradera"`, `base` por defecto `"conocimiento"`):
- **Ingestar carpeta** (`op:"ingest"`, `"writes": true`): la que resuelve "lee mis documentos y arma una base de conocimiento" en UN paso. Recorre la carpeta y sus subcarpetas, lee cada documento, lo parte en trozos y lo guarda en las tablas `<base>_documentos` y `<base>_trozos`.
  `{"kind":"kb","op":"ingest","path":"{{vars.CARPETA}}","base":"conocimiento","saveAs":"ingesta","writes":true}` → `{revisados, nuevos, actualizados, sin_cambios, quitados, sin_texto, trozos, pendientes, total_documentos, total_trozos, errores:[{archivo, error}], resumen}`.
  Se puede correr todas las veces que se quiera: solo procesa los archivos nuevos o cambiados (compara la huella del contenido), reemplaza los trozos de los que cambiaron y quita los que se borraron de la carpeta (`purge:false` = solo los marca). Un archivo que falla queda en `errores` y no detiene el resto.
- **Preguntar a mis documentos** (`op:"ask"`): `{"kind":"kb","op":"ask","question":"{{vars.PREGUNTA}}","saveAs":"consulta"}` → `{respuesta, fuentes:[{n, documento, pagina, extracto}], fuentes_texto}`. Busca los trozos que sirven y le pide a la IA responder SOLO con ellos, citando `[1]`, `[2]`… Si no hay nada relevante no llama a la IA y lo dice. No armes este prompt a mano con `ai`/`llm`: usa esta tarjeta.
- **Buscar en mis documentos** (`op:"search"`): `{"op":"search","query":"plazo de pago","limit":8}` → filas `{documento, ruta, pagina, n, texto, puntaje}`, sin IA. Úsala cuando el usuario quiere ver los pasajes, o para pasarle los trozos a otra tarjeta (un resumen, un Excel).
- **Leer documento** (`op:"read"`) y **Partir en trozos** (`op:"chunk"`): piezas sueltas para UN archivo (`{{trigger.file}}`), cuando no se quiere guardar nada en la base. `read` → `{nombre, tipo, paginas, caracteres, texto, aviso}`; `chunk` recibe `"text":"{{steps.documento}}"`.

**Cómo se encadena**: se ingesta UNA vez (y de nuevo cuando cambian los documentos) y se pregunta MUCHAS. Lo normal son dos plantillas, o una con dos flujos:
1. Ingesta: disparador `manual` (o `cron` de noche) → `kb.ingest` → `notify` con `{{steps.ingesta.resumen}}`. Agrega un segundo flujo con disparador `folder` sobre la misma carpeta para que se actualice sola cuando llega un archivo.
2. Consulta: disparador `manual` con una entrada `PREGUNTA` → `kb.ask` → `notify` con `{{steps.consulta.respuesta}}` y `{{steps.consulta.fuentes_texto}}`.
La carpeta, el nombre de la base y la pregunta van como entradas (`vars`). Varias bases en la misma base de datos = nombres distintos en `base` (`contratos`, `manuales`); solo letras, números y guion bajo.

**Tipos que lee**: pdf (también escaneados), docx, xlsx, csv, pptx, txt, md, json, html e imágenes (png, jpg, jpeg, bmp, webp) por OCR. De los PDF y PowerPoint guarda la página de cada trozo. Las planillas quedan como texto «Columna: valor | Columna: valor», una línea por fila.

**Límites que hay que decirle al usuario**:
- **OCR** (opción `ocr` de `ingest` y `read`): `"auto"` (por defecto) lee por OCR, en español e inglés, las páginas de PDF sin texto (escaneados) y las imágenes; `"never"` no usa OCR (el PDF escaneado queda con el aviso "sin texto: parece escaneado (necesita OCR)" y cuenta en `sin_texto`); `"always"` reconoce también las páginas que ya traen texto (para cuando la capa de texto viene mala). Los datos de idioma vienen con la extensión: no se descarga nada. Un PDF escaneado necesita Google Chrome o Microsoft Edge instalado (se usa para dibujar las páginas); las imágenes no. Es lento (unos segundos por página; tope de 100 páginas por documento) y la calidad depende del escaneo: un texto torcido o borroso sale con errores. Un papel manuscrito casi no se reconoce.
- Los formatos antiguos de Office (.doc, .xls, .ppt) no se leen: hay que guardarlos como .docx / .xlsx / .pptx.
- Tope por archivo: 50 MB (`maxMb`). Tope de archivos nuevos por pasada: `max` (2000); el resto queda en `pendientes` para la pasada siguiente.
- La búsqueda es por palabras: encuentra aunque cambien tildes, mayúsculas o plurales, pero no sinónimos ("auto" no encuentra "vehículo"). Para eso está la búsqueda por significado.

**Búsqueda por significado (opcional, apagada por defecto)**: `"embed": true` en `ingest` y también en `search`/`ask`. Necesita una conexión de IA que entregue embeddings: Tools y MCP → Conexiones de IA → Agregar conexión → «Local · Ollama» (dirección `http://localhost:11434/v1`) y en Ollama `ollama pull nomic-embed-text`. También sirve una API compatible con OpenAI (`embedModel:"text-embedding-3-small"`). `embedConnection` elige la conexión y `embedModel` el modelo; hay que usar el mismo modelo al ingestar y al buscar. Si no hay conexión, la tarjeta falla con un mensaje que explica cómo activarla; sin `embed` todo funciona igual, por palabras.
