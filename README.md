# Pradera

> **Versión temprana: puede tener defectos.** Si ves bots duplicados, revisa que no tengas dos Pradera instaladas.

![La pradera 3D de Pradera: una casita, un samoyedo, una gata y un robot que son bots, con el menú arriba y la lista de bots a la derecha](docs/img/pradera-3d.jpg)

**Pradera** es una extensión de [Visual Studio Code](https://code.visualstudio.com/) donde creas «bots» que automatizan tareas de verdad: leer correos, procesar archivos, investigar un tema, producir un video con voz y subtítulos, y dejarlo listo para que tú lo revises y lo publiques. Cada bot tiene una *plantilla* (un flujo por pasos, parecido a n8n) que corre a mano, por horario, cuando llega un archivo o cuando se lo pides.

> **Por qué existe.** Pradera es una contribución de código abierto de Ivan Rojas, con una intención simple, en sus palabras: *«que las personas puedan automatizar, aprender y monetizar contenido o sus automatizaciones, y ayudar a las personas que no han podido encontrar trabajo»*.

Licencia Apache-2.0 (ver [LICENSE](LICENSE) y [NOTICE](NOTICE)). Los componentes de terceros y sus licencias están en [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

## Así se ve

Capturas de la vista previa del propio repositorio, con datos de ejemplo.

**La ficha de un bot.** Cada bot elige una plantilla y desde aquí la ves, la editas o pides un cambio.

![Ficha de un bot con su plantilla y los botones Ver plantilla, Editar y Pedir un cambio](docs/img/ficha-bot.jpg)

**El flujo de una plantilla.** Un flujo por pasos: leer el PDF, extraer los datos con IA, anotarlos en un Excel, archivar y avisar.

![Ventana «Ver plantilla» con las tarjetas del flujo paso a paso](docs/img/flujo-plantilla.jpg)

**Publicaciones.** Cada pieza se revisa antes de salir: ves el video, el texto de cada canal de difusión y decides.

![Bandeja de Publicaciones con un video abierto y los canales de difusión LinkedIn, Instagram, TikTok, YouTube y Threads](docs/img/publicaciones.jpg)

**Plantillas.** El cajón con las plantillas ordenadas por categoría, para asignarlas a un bot o editarlas.

![Cajón de Plantillas con categorías y plantillas listas para asignar](docs/img/plantillas.jpg)

**Videos de muestra.** Cuadros de videos generados con Pradera (los MP4 están en [docs/muestras/video](docs/muestras/video)); los gráficos usan datos de ejemplo.

![Cinco cuadros de videos verticales: un anuncio, una oferta, un gráfico de línea, un problema y solución, y un lanzamiento](docs/img/videos-vertical.jpg)

![Cuatro cuadros de otros formatos: gráfico de barras, bloques tipo bento, testimonio y carrera de barras](docs/img/videos-formatos.jpg)

![Animación corta de un gráfico de línea que sube](docs/img/grafico-neon.gif)

---

## Qué puede hacer hoy

- **Bots con plantillas**: automatizan correo, carpetas (PDF → Excel), documentos Word/PDF, páginas web, bases de datos, RSS, Telegram y más. Hay más de 40 plantillas listas en la carpeta `templates/`.
- **Un agente que te ayuda a armarlos**: «Chat con el agente» te devuelve una plantilla lista a partir de lo que cuentas. Usa la CLI de `claude` o de `codex` que ya tengas iniciada, o un modelo local con Ollama.
- **Producción de video**: a partir de una idea o de una noticia investigada con fuentes, escribe el guion, narra con voz, arma escenas animadas, subtítulos y música, y renderiza un MP4 (vertical, cuadrado o apaisado). Las plantillas de video son ejemplos de canales: *video diario de tecnología*, *arquitectura en decisiones*, *taller de programación*, *ciencia explicada*, *cómo se construye un sistema*, *código arcade en un minuto*.
- **Revisión antes de publicar**: todo lo que se publica pasa primero por la bandeja **Publicaciones**, donde ves el texto completo, el video y el destino. Tú apruebas. También existe un modo automático, que debes activar tú, por bot y por red, y que solo funciona si la pieza ya pasó la revisión del «juez» interno.
- **Publicación por las vías oficiales** de YouTube, LinkedIn, TikTok, Instagram y Threads (ver tabla más abajo).
- **La pradera 3D**: una escena three.js con tus bots (samoyedo, gata, robot, zorro, mapache) caminando. Los modelos son propios, generados por los scripts de este repositorio (`blender/gen.py` y `scripts/gen-fauna.mjs`).

---

## Instalación paso a paso

**Necesitas**

| | |
|---|---|
| Obligatorio | [Visual Studio Code](https://code.visualstudio.com/) 1.90 o más nuevo y [Node.js](https://nodejs.org/) 20 o más nuevo (con `npm`). |
| Opcional: motor de IA | La CLI de `claude` o de `codex` **ya con sesión iniciada** (Pradera la usa tal cual: no le pide ni guarda tus claves). O [Ollama](https://ollama.com/) para modelos locales. |
| Opcional: video | [ffmpeg](https://ffmpeg.org/) en el PATH y un navegador Chrome o Edge (Pradera dibuja las escenas con él). Para render local rápido y generación de imágenes con IA local conviene una GPU NVIDIA. |

**Pasos**

**Forma rápida, sin compilar:** descarga [`releases/pradera-0.37.26.vsix`](releases/pradera-0.37.26.vsix) y ve directo al paso 3.

**Compilando tú mismo:**

1. Descarga este repositorio (botón verde «Code» → «Download ZIP», o `git clone`).
2. Abre una terminal en la carpeta y escribe:
   ```bash
   npm install
   npm run build
   npm run package
   ```
   Eso deja un archivo `pradera-<versión>.vsix` en la carpeta.
3. Instálalo: en VS Code, panel de Extensiones → menú `…` → **Instalar desde VSIX…** → elige el archivo. (O por terminal: `code --install-extension pradera-<versión>.vsix`.)
4. Reinicia VS Code y abre la paleta de comandos (`Ctrl+Shift+P`): escribe **Pradera: Abrir la pradera**.

Antes de publicar en redes: **cada persona usa su propia app de desarrollador y sus propias páginas de privacidad y condiciones** (plantillas en `docs/conexion-redes/`); ver [Tu propia app de desarrollador y tus propias políticas](docs/GUIA-CUENTAS-PARA-IA.md#tu-propia-app-de-desarrollador-y-tus-propias-políticas).

Si algo no compila, mira la [referencia técnica](docs/REFERENCIA-TECNICA.md) (sección Desarrollo).

### Camino gratis y camino con servicios

**Camino gratis** (no pagas nada ni creas cuentas de terceros):
- Voz: las voces que ya trae Windows (se usan sin configurar). En macOS se usa el comando `say` (sin probar a fondo). *No hay integración con Edge TTS en esta versión.*
- Modelo: un modelo local con Ollama, o la CLI de `claude`/`codex` que ya tengas.
- Imagen y video: hay recorridos con herramientas locales (ver [docs/generacion-local.md](docs/generacion-local.md)); son avanzados y piden GPU.
- Escenas, gráficos, subtítulos y música sintética: se generan por código, sin servicios.

**Camino con servicios** (opcional, pueden costar plata):
- **ElevenLabs** para voces y música más naturales. Tu llave se guarda en el almacén cifrado del editor (SecretStorage), nunca en un archivo.
- **Higgsfield**, por su **CLI oficial** (`@higgsfield/cli`), para imágenes y clips con IA. Pradera estima el costo antes de gastar y respeta **topes de gasto** configurables (`pradera.higgsfield.maxUsd` por corrida y `maxUsdDia` por día, entre otros). Revisa esos topes antes de encender cualquier servicio de pago.

### Tu primer bot en 5 minutos

1. **Pradera: Abrir la pradera**.
2. Pulsa **Agregar bot** y elige un personaje.
3. Haz clic en el bot → **Plantilla** → elige una (por ejemplo *Carpeta: PDF que llega → Excel* o *Video diario de tecnología e IA*).
4. Rellena las **Entradas** que pide (carpeta, tema, cuenta…). Las claves nunca se escriben en la plantilla: van como variables secretas.
5. Pulsa **Ejecutar ahora** y mira qué hace paso a paso. Si algo falla, el mensaje dice qué cambiar.

### Cómo producir un video

1. Crea un bot con la plantilla *Video diario de tecnología e IA* (o la de tu tema).
2. En sus Entradas elige las fuentes (canales RSS), la voz y el estilo, y **no conectes ninguna red todavía**.
3. **Ejecutar ahora**. El bot investiga, elige una noticia, escribe el guion, narra, arma las escenas y renderiza. Al final deja el MP4, los subtítulos y una hoja de contacto para que lo mires.
4. Mira el video completo. Si no te convence, pide cambios al agente o edita la plantilla ([docs/PLANTILLAS.md](docs/PLANTILLAS.md)).

### Cómo se revisa y se publica

Todo pasa por **Publicaciones**: ves el texto completo, el video y las cuentas de destino, y apruebas, devuelves o descartas cada pieza. Antes de eso, conecta tus cuentas en **Tools y MCP → Cuentas** (y agrupa las de una misma marca en **Marcas**), siguiendo la [guía de cuentas para IA](docs/GUIA-CUENTAS-PARA-IA.md). Detalles en [docs/publicaciones-revision.md](docs/publicaciones-revision.md).

---

## Cómo contribuir

- Abre un *issue* para reportar un problema o proponer algo; cuenta qué hiciste, qué esperabas y qué pasó (sin pegar llaves ni datos personales).
- Para cambios de código: haz un *fork*, crea una rama, ejecuta `npm run typecheck` y las pruebas de lo que tocaste (`npm run test:rapido -- <nombre>`, ver [la referencia técnica](docs/REFERENCIA-TECNICA.md)) y abre un *pull request* explicando el cambio.
- Las plantillas nuevas son muy bienvenidas. Antes de compartir una, lee [docs/SEGURIDAD.md](docs/SEGURIDAD.md): **ni una llave dentro de la plantilla**.
- Problemas de seguridad: no abras un issue público; sigue lo indicado en [docs/SEGURIDAD.md](docs/SEGURIDAD.md).

### Código de conducta (corto)

Sé amable y paciente: este proyecto lo usa gente que recién empieza. Nada de acoso, insultos ni discriminación. Critica el código y las ideas, no a las personas. No uses Pradera para engañar, suplantar a otros, crear cuentas falsas ni hacer *spam*. Quien no cumpla esto puede ser retirado del proyecto.

---

Más documentación: [Guía de cuentas para IA](docs/GUIA-CUENTAS-PARA-IA.md) · [Plantillas](docs/PLANTILLAS.md) · [Seguridad](docs/SEGURIDAD.md) · [Referencia técnica](docs/REFERENCIA-TECNICA.md) · [Revisión de publicaciones](docs/publicaciones-revision.md).
