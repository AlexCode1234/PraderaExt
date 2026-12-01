---
name: Excel, PDF y Word
description: Leer planillas y documentos, consolidar datos, y generar informes en Excel, PDF o Word
triggers: excel, xlsx, planilla, hoja, pdf, word, docx, documento, informe, reporte, resumen, factura, boleta, cotizacion, consolidar, sumar
---
Lectura:
- `excel.read` → array de objetos por cabecera (cada fila trae `_file`). `path` acepta el array de un `fs.glob` anterior.
- `pdf.extract` y `word.read` → texto plano. Para sacar campos, sigue con un paso `ai` que devuelva JSON.
- `pdf.extract` con un PDF escaneado (foto del papel) lo lee por OCR en español e inglés (`"ocr":"auto"` por defecto; `"never"` lo apaga, `"always"` lo fuerza también en páginas con texto). Necesita Chrome o Edge instalado; tarda unos segundos por página.

Cálculo sin IA: `logic.aggregate` (`rows`, `by`, `field`, `fn`) → `{count, items, markdown}`; `markdown` son filas `| a | b |` listas para pegar en un informe.

Escritura (todas con `writes: true`):
- `excel.write` / `excel.append` con `rows` = JSON array de objetos (las claves son las columnas).
- `pdf.create` y `word.create` aceptan markdown simple: `# título`, `## sección`, `- viñeta`, `| tabla |`. Usa `heading` para el título del documento.

Acumular entre ejecuciones: `table.upsert` con `key`, y `table.query` para leerlo después.

Nombres de salida con fecha: `~/Pradera/informes/resumen-{{date}}.pdf`. Rutas siempre como vars con default.
