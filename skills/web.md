---
name: Web y scraping
description: Sacar datos de páginas web (precios, tablas, noticias, enlaces), vigilar cambios y llamar APIs
triggers: web, pagina, sitio, url, scrap, scrapear, precio, precios, noticia, noticias, monitorear, vigilar, api, navegador, formulario, login
---
Elige la herramienta más simple que funcione:

1. **API REST** disponible → `http`.
2. **HTML estático** (la mayoría de blogs, tablas, listados) → módulo `web`:
   - `op: "text"` texto legible de la página (o de `selector`).
   - `op: "table"` filas de la primera `<table>` como objetos.
   - `op: "select"` + `selector` CSS (+ `attr` para sacar un atributo como `href`).
   - `op: "links"` todos los enlaces `{text, href}`.
   - `op: "articles"` extrae título, URL, fecha, resumen, autor e imagen cuando RSS, JSON-LD o el HTML la publican.
   - `op: "investigar"` («Investigar a fondo») lee el artículo completo, sigue sus fuentes (paper, sitio original, PDF) y busca noticias relacionadas; entrega `{articulo, fuentes[{n,url,tipo,titulo,dominio,texto,archivo?}], consultas, avisos}` sin IA. **Cuando el flujo trabaja con noticias o artículos y el resumen puede no bastar (explicar un estudio, un anuncio, un invento), ofrece «Investigar a fondo» antes de escribir** y cita las fuentes por su `url`. Con `pdf:"si"` (por defecto) guarda los PDF en `carpeta`.
3. **Sitio con sesión o contenido dinámico** → usa la tarjeta `browser`. Elige el perfil indicado por la persona u omite el campo para compartir la lectura desde su navegador habitual.

Para leer una página con sesión, usa la tarjeta browser sin perfil: abrir y leer la pestaña que comparta la persona en su navegador habitual. Un CAPTCHA deja el objetivo esperando. La persona completa la verificación y comparte el contenido. Conserva la tarjeta y el punto de control.

Vigilar cambios (precio, stock, texto): guarda el último valor con `table.upsert` (`key` = la url o el producto), compara con un paso `ai` o `logic.if`, y notifica solo si cambió.

Sé respetuoso: cron no más frecuente que cada 15 min para una misma página y `limit` razonable.
