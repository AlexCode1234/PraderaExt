# Generación local de imagen/video para publicidad (¿"Higgsfield en local"?)

Investigación de factibilidad, 2026-11-16. Solo lectura: no se descargó ni instaló nada; las cifras de repos salen de la API pública de GitHub / Hugging Face consultada hoy. Lo marcado **(estimación)** es cálculo propio, no dato de fuente.

## 1. Veredicto sobre "Higgsfield en local": A MEDIAS (el titular es engañoso)

- **Higgsfield es un servicio en la nube de pago**, no un modelo con pesos publicados. Sus modelos propios (Soul, Cinema Studio) corren en sus servidores y además revende modelos de terceros (Nano Banana, Kling, Seedance, Veo, FLUX.2, Wan…). No hay pesos de Higgsfield descargables (no encontré ninguna publicación; hecho por ausencia).
- **Lo que sí es "local" es solo el cliente**:
  - CLI oficial `higgsfield-ai/cli`, MIT, 718 estrellas, creado 2026-04-29, último push 2026-10-22. Se instala con `npm i -g @higgsfield/cli`, hace `higgsfield auth login` y manda todo a la nube con créditos de la cuenta (README: https://github.com/higgsfield-ai/cli). Hay también un MCP hospedado (`mcp.higgsfield.ai`, según guías de terceros; no está en la página oficial de ayuda consultada).
  - Precios (fuentes de terceros que discrepan entre sí: Starter entre 9 y 19 USD/mes, Plus 49, Ultra 129; el "ilimitado" aplica solo en la web, MCP/CLI gastan créditos). Verificar en higgsfield.ai antes de decidir. La API REST (`cloud.higgsfield.ai`) es de pago por uso aparte; no pude confirmarla contra docs oficiales.
- **Los repos "Open Higgsfield" son clones de interfaz que llaman a APIs de terceros**:

| Repo | Estrellas | Licencia | Actividad | Qué es realmente | Riesgo |
|---|---|---|---|---|---|
| `Anil-matcha/Open-Generative-AI` (antes `Open-Higgsfield-AI`, redirige) | 35.011 | MIT | push 2026-11-16 | Estudio web/escritorio que llama a **MuAPI** (servicio comercial del mismo autor, con white-label desde 49 USD/mes). Solo la app de escritorio trae modo "Local" (sd.cpp para SD1.5/SDXL/Z-Image; Wan2GP propio para video) | Muy popular pero con fin comercial (embudo a MuAPI). Instalador Windows `.exe` de 128 MB sin firma verificada: no ejecutar. Su modo local es un envoltorio de proyectos que se pueden usar directo |
| `wide-trace/open-higgsfield` | 6.113 | **ninguna declarada** (sin licencia = no se puede reusar legalmente) | creado 2026-08-26, último push 2026-09-17 | Next.js que usa **la API de Higgsfield** con tu clave `id:secret` y sube archivos a Vercel Blob. Nada local | Repo de 2,5 meses de vida, cuenta personal, pide claves. Estrellas de fuentes discrepan (863 vs 3.674 en notas de prensa; la API hoy dice 6.113): no confiar |
| forks `avabbbb`, `thecoldblooded`, `sunnychase` | 2 a 302 | sin declarar | congelados desde feb-mar 2026 | Copias del fork antiguo | Descartar |

- Nota de nombre: "higgsfield" también es un framework de entrenamiento distribuido no relacionado (ruido en búsquedas).
- **Conclusión**: ningún repo permite generar con calidad Higgsfield sin nube. Lo "real y local" son modelos abiertos (sección 2) que dan resultados parecidos pero más lentos y de menor calidad.

## 2. Alternativas realmente locales y abiertas (licencias leídas hoy en Hugging Face)

| Modelo | Tipo | Licencia | ¿Publicidad comercial? | Tamaño / VRAM | Entra en 8 GB |
|---|---|---|---|---|---|
| FLUX.2 klein 4B | imagen | **Apache 2.0** | Sí | 7,2 GB bf16 en disco; HF dice ~13 GB VRAM; GGUF Q4 2,3 GB / Q8 4,0 GB (`leejet/FLUX.2-klein-4B-GGUF`) + encoder Qwen3-4B | Sí, vía GGUF |
| FLUX.2 klein 9B / FLUX.2 dev / FLUX.1 dev | imagen | licencia no comercial FLUX | **No** sin acuerdo con BFL | grandes | Descartar para publicidad |
| FLUX.1 schnell | imagen | Apache 2.0 | Sí | ~12B, GGUF viable | Sí con GGUF (más viejo, menos calidad que klein) |
| Z-Image Turbo | imagen | Apache 2.0 | Sí | ~23 GB bf16 en repo; soportado por sd.cpp, versiones cuantizadas existen | Probable con cuantización |
| Qwen-Image | imagen (buen texto en imagen) | Apache 2.0 | Sí | 20B; hace falta GGUF fuerte | Justo / lento |
| SDXL base 1.0 | imagen | OpenRAIL++ (uso comercial permitido con restricciones de uso) | Sí | ~6,9 GB, corre en 8 GB sin problema | Sí, el más seguro |
| SD 3.5 medium | imagen | Comunidad Stability (gratis bajo umbral de ingresos; verificar umbral vigente) | Condicionado | 2,5B | Sí |
| Wan 2.2 TI2V-5B | video t2v/i2v, 720p 24 fps | **Apache 2.0** | Sí | HF: 24 GB VRAM para el comando oficial; docs de ComfyUI: "cabe en 8 GB con offloading nativo" | Sí con ComfyUI/offload; lento |
| Wan 2.2 14B (I2V/T2V) | video | Apache 2.0 | Sí | GGUF Q4 cabe en ~6 GB según guías comunitarias (sin fuente primaria), 10-15+ min por clip | Muy lento |
| Wan 2.2 Fun Camera Control 14B | video con movimientos de cámara (pan, zoom in/out, combinaciones) | Apache 2.0 según docs de ComfyUI en chino (verificar) | Sí | fp8 14B; benchmark visto: 536 s en 4090 de 24 GB a 640x640 | No realista aquí |
| LTX-Video 2B (0.9.x) | video rápido, liviano | licencia "other" de Lightricks (revisar texto) | A revisar | 2B = 5,3-5,9 GB en disco | Sí |
| LTX-2 (19B) | video + audio | Comunidad LTX-2: **gratis bajo 10 M USD de ingresos anuales de todo el grupo**, no es open source | Sí si facturas < 10 M | 19B; guías sugieren 32 GB VRAM | No |
| HunyuanVideo | video | Tencent Hunyuan Community (excluye UE/Reino Unido/Corea del Sur) | Condicionado | 13B+ | No |
| CogVideoX-5B | video | licencia propia | Condicionado | 5B | Apretado |
| Mochi 1 | video | Apache 2.0 | Sí | 10B | No |

- **Efectos de cámara tipo Higgsfield**: en abierto solo existe el "camera control" de Wan 2.2 Fun (movimientos básicos: pan, zoom). No encontré LoRA abierta que reproduzca los 20-70 presets de Higgsfield (crash zoom, dolly zoom, FPV). ReCamMaster aparece solo en una base de conocimiento comunitaria, sin datos de VRAM ni nodo ComfyUI verificados. **Hipótesis**: esos efectos se logran mejor componiéndolos por código sobre un clip/fondo (zoom, paneo, parallax) con el motor de video de Pradera, que genera cámara determinista gratis.
- Servidores/lanzadores: **ComfyUI** (GPL-3.0, 147 mil estrellas, v0.45.0 del 2026-11-10; portable Windows NVIDIA 1,98 GB `.7z`; soporta streaming de pesos "hasta 4 GB VRAM + 8 GB RAM" según su README, afirmación del proyecto sin medir). **stable-diffusion.cpp** (MIT, 8.045 estrellas, push 2026-11-16; `sd-server` con API OpenAI `/v1/images/generations`, soporta FLUX.2 klein, Z-Image, Qwen-Image 2.1, Wan 2.1/2.2; binarios Windows CUDA12 393 MB + 537 MB cudart, Vulkan 28 MB). **Wan2GP/WanGP** (11.932 estrellas, licencia "NOASSERTION" = sin clarificar: leer su LICENSE antes de uso comercial).

## 3. Requisitos orientativos de hardware

Cifras aproximadas (estimaciones, no garantías; cambian con el modelo, el driver y lo que tengas abierto):

| Componente | Orientación |
|---|---|
| GPU | NVIDIA con **8 GB de VRAM** o más para imagen local; 12-24 GB para video más cómodo |
| RAM | 16 GB mínimo; 32 GB ayuda al "offload" de pesos |
| Disco | 20-40 GB libres para modelos (una carpeta, por ejemplo `~/ia-local`) |
| Ollama | opcional, para modelos de texto locales |
| CUDA toolkit (`nvcc`) | no hace falta: los paquetes de PyTorch, ComfyUI y sd.cpp traen su runtime |
| ffmpeg | necesario para unir audio y video |
| ComfyUI | opcional; solo para la tarjeta de recorte de fondo |

**Qué esperar con una GPU de 8 GB** (estimaciones):
- **Imagen: sí, bien.** FLUX.2 klein 4B en GGUF Q4/Q8 vía sd.cpp o ComfyUI a 1024x1024; klein es de 4 pasos, del orden de 10-60 s por imagen. SDXL a 1024x1024: ~10-20 s. El texto legible dentro de la imagen sigue siendo poco fiable: Pradera dibuja los textos ella misma.
- **Video: posible pero modesto.** Wan 2.2 5B a 480p-720p, 3-5 s: viable con offload; esperar de varios minutos a más de 10 minutos por clip. Sirve para **fondos y planos de producto animados**, no para escenas cinematográficas largas.
- Ollama y la generación competirían por la misma VRAM: no corras un LLM y un modelo de imagen a la vez.

## 4. Cómo se integra a Pradera sin infraestructura obligatoria

Hecho verificado en código: `src/runner/llm.ts:132-147` ya implementa `image()` como `POST {baseUrl}/images/generations` con `{model, prompt, n:1, size}` y acepta respuesta con `b64_json` o `url`; la conexión `kind: "image"` ya existe y su `baseUrl` es configurable. Por eso:

1. **Camino cero código (recomendado)**: levantar `sd-server` (stable-diffusion.cpp) en `127.0.0.1`, crear en Pradera una conexión de imagen con `baseUrl = http://127.0.0.1:<puerto>/v1` y `model = sd-cpp-local`. La tarjeta de imagen actual funciona tal cual. Es opcional: sin servidor, la conexión simplemente no existe o apunta a la nube.
2. **ComfyUI como alternativa**: su API es `POST /prompt` (flujo JSON "formato API"), `GET /history/{id}`, `GET /view`, `POST /upload/image` y WebSocket `/ws` (docs.comfy.org). **No habla el formato OpenAI**, así que haría falta un adaptador nuevo en Pradera (kind "comfy" con plantilla de flujo JSON y sustitución del prompt) ~150-250 líneas **(estimación)**. Solo vale la pena para video o flujos complejos (Wan, camera control).
3. **Video generado**: no existe estándar OpenAI para video local; sd-server expone también la API nativa `/sdcpp/v1` y soporta Wan, pero su contrato de video no lo verifiqué a fondo. Propuesta: tarjeta "video generado" que (a) acepta una ruta/URL de clip y (b) opcionalmente llama a ComfyUI. Fuera de alcance de la primera versión.
4. **Combinación con el motor de video por código** (`src/runner/video.ts`, canvas + WebCodecs + mp4-muxer, sin ffmpeg): el clip o imagen generada entra como fondo (`<video>`/`<img>` en la escena); encima se dibujan texto, precio, logo del usuario y audio (voz/música ya soportados). Es la mejor división: el modelo hace solo lo que el código no puede (fondo fotográfico), y lo que debe ser exacto (precio, marca, texto) lo pinta el código, evitando que la IA deforme letras.
5. **Nube de pago por uso si el equipo no alcanza**: la conexión `image` acepta cualquier API compatible con OpenAI (gpt-image-1 u otra). Para video, la API de Higgsfield o de un proveedor (Kling/Seedance/Wan alojado) por uso; costos a verificar con precio vigente de cada proveedor, no medidos aquí. Ejecutar en la nube no requiere cambios para imágenes.

Consideración de seguridad: el servidor local debe escuchar solo en `127.0.0.1` (nunca `--listen 0.0.0.0`), y no aceptar nodos personalizados de ComfyUI sin revisión (los custom nodes ejecutan código arbitrario).

## 5. Plan de prueba propuesto (nada de esto se ha ejecutado; requiere aprobación)

| Paso | Qué se baja / ejecuta | Origen oficial | Tamaño | Qué se comprueba |
|---|---|---|---|---|
| 0 | Nada: crear carpeta `~/ia-local/` | — | 0 | — |
| 1 | `sd-master-...-bin-win-cuda12-x64.zip` + `cudart-sd-bin-win-cu12-x64.zip` | Releases de `leejet/stable-diffusion.cpp` (MIT) | 393 + 537 MB | que `sd-server.exe` arranca en 127.0.0.1 y ve la GPU |
| 2 | `flux-2-klein-4b-Q4_0.gguf` (o Q8_0), encoder Qwen3-4B GGUF y VAE (ver `docs/models/flux2.md` del repositorio de stable-diffusion.cpp) | `leejet/FLUX.2-klein-4B-GGUF` y `unsloth/Qwen3-4B-GGUF` en Hugging Face (Apache 2.0) | 2,3-4,0 GB + ~2,5 GB encoder (estimación) | tiempo y calidad a 1024x1024; test con `POST /v1/images/generations` vía curl |
| 3 | En Pradera, crear conexión `image` → `http://127.0.0.1:<puerto>/v1`, generar 5 fondos publicitarios y componerlos con `video.ts` (texto+precio+logo) | código existente | 0 | flujo completo imagen → video de publicidad con MP4 final |
| 4 (opcional) | ComfyUI portable NVIDIA | Releases de `Comfy-Org/ComfyUI` (GPL-3.0) | 1,98 GB | solo si se quiere video |
| 5 (opcional) | Wan 2.2 TI2V-5B repack de ComfyUI (~10 GB fp16 + encoder umt5 fp8) | `Comfy-Org/Wan_2.2_ComfyUI_Repackaged` / Wan-AI (Apache 2.0) | ~13-15 GB (estimación; el repo original pesa ~32 GB sin repack) | cronometrar un clip de 3 s a 480p; decidir si compensa vs nube |

Criterio de aceptación: imagen de 1024x1024 < 60 s; calidad aprobada por el dueño en 5 muestras; clip de video < 10 min por 3 s. Si el video no cumple, se queda en nube de pago por uso.

## Recomendación

1. **No instalar ningún repo "Open Higgsfield"**: son envoltorios de nube con embudo comercial (Anil-matcha/MuAPI) o repos sin licencia y recientes que piden claves (wide-trace). Si se quiere Higgsfield real, usar su CLI oficial MIT con cuenta propia.
2. **Local para imagen**: FLUX.2 klein 4B (Apache 2.0) con sd.cpp `sd-server`, conectado por la conexión `image` que ya existe. Costo cero de código y de suscripción; texto/precio/logo siempre por el motor de video de Pradera.
3. **Video generado**: probar Wan 2.2 5B en ComfyUI solo después del paso 3; para clips cinematográficos con cámara, usar nube de pago por uso.
4. **Plan B**: SDXL (OpenRAIL++) si klein falla por VRAM; nube OpenAI-compatible para imagen si la calidad local no alcanza.

## Riesgos e incógnitas

- Precios de Higgsfield de fuentes secundarias contradictorias; la API REST no verificada en documentación oficial.
- Todas las velocidades son estimaciones; no hay benchmark confiable de Wan 2.2 en una GPU de 8 GB.
- Licencias que cambian: relevar el texto de LTX-2/Wan2GP y el umbral de SD 3.5 antes de uso comercial. Una licencia de modelo "no comercial" (FLUX dev/9B) invalida su uso en publicidad.
- Derechos de imagen: la salida de un modelo no garantiza ausencia de marcas o rostros reconocibles; revisión humana antes de publicar.

## 6. Tarjeta «Imagen local» (Pradera 0.18.0): cómo dejarla funcionando

> Estado 2026-11-16: implementada. **Pradera no instala ni descarga nada**: ni el programa ni los modelos. Tú los pones a mano (una sola vez) y le dices dónde están en los ajustes. Sin eso la tarjeta falla con un mensaje que dice qué falta.
> **Se usa `sd-cli`, NO `sd-server`**: en el build probado (Windows, CUDA 12, GPU de 8 GB) el modo servidor se cuelga. La tarjeta lanza `sd-cli` como proceso hijo, sin shell, una generación a la vez.

### 6.1 Pasos manuales (una vez)

| Paso | Qué | De dónde | Tamaño aprox. |
|---|---|---|---|
| 1 | Crear una carpeta para todo, por ejemplo `~/ia-local/` (`sd/` para el programa y `modelos/` para los modelos). Cualquier ruta sirve: Pradera no tiene ninguna fija. | tu equipo | 0 |
| 2 | Bajar el build de **stable-diffusion.cpp** para Windows con CUDA 12 (`sd-master-…-bin-win-cuda12-x64.zip`) **y** el zip de las DLL de CUDA (`cudart-sd-bin-win-cu12-x64.zip`), y descomprimir los dos en la misma carpeta `sd\` (queda `sd-cli.exe` junto a las DLL `cudart64_12.dll`, `cublas64_12.dll`…). | Releases de `github.com/leejet/stable-diffusion.cpp` | ~0,4 + ~0,5 GB |
| 3 | Bajar el modelo de difusión **`flux-2-klein-4b-Q4_0.gguf`** a `modelos\`. | Hugging Face: `leejet/FLUX.2-klein-4B-GGUF` | ~2,3 GB |
| 4 | Bajar el modelo de texto **`Qwen3-4B-Q4_K_M.gguf`** a `modelos\`. | Hugging Face: `unsloth/Qwen3-4B-GGUF` | ~2,5 GB |
| 5 | Bajar el VAE **`flux2-vae.safetensors`** a `modelos\` (la guía de FLUX.2 del repositorio de stable-diffusion.cpp dice cuál usar). | Hugging Face (el repositorio que cita esa guía) | pequeño |
| 6 | En VS Code: Ajustes → buscar «Pradera: Local Image» y completar `exe`, `model`, `llm` y `vae` con las **rutas completas** de los 4 archivos. En `settings.json`: ver 6.2. | — | — |
| 7 | Probar a mano (opcional, ver 6.3) y luego usar la tarjeta «Imagen local» o la plantilla «Imagen local → video vertical». | — | — |

Comprueba siempre el origen y la licencia en la página oficial antes de bajar; los nombres de archivo de arriba son los que probó el autor.

### 6.2 Ajustes (no son secretos; viven en `settings.json`)

```json
{
  "pradera.localImage.exe": "~/ia-local/sd/sd-cli.exe",
  "pradera.localImage.model": "~/ia-local/modelos/flux-2-klein-4b-Q4_0.gguf",
  "pradera.localImage.llm": "~/ia-local/modelos/Qwen3-4B-Q4_K_M.gguf",
  "pradera.localImage.vae": "~/ia-local/modelos/flux2-vae.safetensors",
  "pradera.localImage.extraArgs": ["--offload-to-cpu", "--vae-tiling"],
  "pradera.localImage.timeoutSeconds": 600
}
```

`~/ia-local` es solo un ejemplo. `extraArgs` son opciones extra para `sd-cli` (una por elemento, sin shell); el valor por defecto es el que cabe en 8 GB de VRAM. No repitas las que Pradera ya pone (`-p`, `-o`, `-W`, `-H`, `-s`, `--steps`, `--cfg-scale`, `--diffusion-model`, `--llm`, `--vae`): la tarjeta lo rechaza.

### 6.3 Qué ejecuta Pradera (para que puedas repetirlo a mano)

```
sd-cli.exe --diffusion-model <gguf> --llm <qwen gguf> --vae <vae> --steps 4 --cfg-scale 1 -W 720 -H 1280 -s <semilla> --offload-to-cpu --vae-tiling -p "<prompt>" -o <salida.png>
```

Medido por el autor (GPU NVIDIA de 8 GB, FLUX.2 klein 4B Q4_0, 4 pasos, 768x1024): ~51 s por imagen. Presets de la tarjeta: 9:16 = 720x1280, 4:5 = 864x1088, 1:1 = 1024x1024, 16:9 = 1280x720; medidas propias deben ser múltiplos de 16 entre 256 y 2048.

### 6.4 Cómo se comporta

- Proceso hijo **sin shell**: el prompt llega como UN argumento; un prompt con `;`, `&`, comillas o `--steps 99` no ejecuta ni cambia nada.
- Entorno mínimo (no hereda el del IDE), tiempo máximo (`timeoutSeconds`, 600 s por defecto) y, si se pasa, se cierra el programa **y todo lo que lanzó**.
- **Una sola generación a la vez** en toda la extensión (cola): dos modelos juntos reventarían los 8 GB de VRAM. No corras a la vez un LLM local (Ollama) y la generación.
- La imagen se escribe en un temporal junto al destino y solo se renombra si es un PNG válido: nunca queda un archivo a medias.
- El programa y los modelos **solo salen de los ajustes**: una plantilla importada no puede apuntar la tarjeta a otro ejecutable.

### 6.5 Errores frecuentes

| Mensaje | Qué hacer |
|---|---|
| «falta configurar el programa sd-cli (ajuste pradera.localImage.exe)» | Completar el ajuste (6.2). |
| «no encuentro el modelo … en «ruta»» | La ruta está mal o el archivo no se bajó: revisa el nombre exacto. |
| «sd-cli terminó con error (código …)» | Se muestra la última parte de lo que escribió el programa. Casi siempre: falta una DLL de CUDA junto a `sd-cli.exe`, el driver de NVIDIA es viejo o se acabó la VRAM (cierra Ollama, baja el tamaño). |
| «La generación tardó más de N s y se detuvo» | Menos pasos, una imagen más chica o subir `timeoutSeconds`. La primera vez carga los modelos y tarda más. |

### 6.6 Licencias (según la sección 2 de este documento; confírmalas en la página oficial de cada pieza antes de usar comercialmente)

| Pieza | Licencia |
|---|---|
| stable-diffusion.cpp (programa) | MIT |
| FLUX.2 klein 4B (modelo de difusión) | Apache 2.0 |
| Qwen3-4B (modelo de texto) | Apache 2.0 |
| VAE de FLUX.2 | Apache 2.0 |

Los modelos «dev» y «9B» de FLUX tienen licencia **no comercial**: no sirven para publicidad. La salida de un modelo no garantiza que no se parezca a una marca, persona real o personaje con derechos: revisión humana antes de publicar.

### 6.7 Imagen local → video

La plantilla «Imagen local → video vertical» (`templates/imagen-local-video.flow.json`) encadena la tarjeta con el formato `imagen-fondo` del video: el modelo hace solo el fondo y el texto, el cierre y la marca los dibuja el motor de video (sin letras deformadas). El skill «Imagen local» le enseña esto al agente.

### 6.8 Conexiones locales (0.25)

En «Tools y MCP → Conexiones de IA» hay un grupo **Local** (corre en este equipo) y otro **Cloud**.

- **Local · Ollama** y **Local · LM Studio / llama.cpp / servidor compatible con OpenAI** (vLLM, KoboldCpp, Colibrí si habla esa API): muestran los modelos instalados y los **cargados ahora** (Ollama: `/api/tags` + `/api/ps`, con VRAM y cuándo se descargan; LM Studio: `/api/v0/models`; el resto: `/v1/models`, sin afirmar cuáles están cargados). Los cargados salen primero en los selectores de modelo.
- **Local · Imagen (stable-diffusion.cpp)**: guarda las rutas de `sd-cli`, el modelo, el texto, el VAE y, opcional, `sd-server`. «Probar» solo mira que existan; el programa solo se ejecuta cuando una tarjeta «Imagen local» elige la conexión (campo «Conexión»). Con el campo vacío la tarjeta sigue usando los ajustes `pradera.localImage.*`.
- «Buscar en este equipo» prueba solo `127.0.0.1:11434` (Ollama) y `127.0.0.1:1234` (LM Studio) con 0,7 s de plazo y sugiere agregarlos. Nada sale a internet.

### 6.9 Video local: imagen → clip (Pradera 0.29)

Tarjeta «Video local» (`localvideo`): anima UNA imagen con Wan 2.2 TI2V 5B (GGUF Q5_K_M, Apache 2.0) corrido por el mismo `sd-cli` (`-M vid_gen`). Informe y mediciones: (informe interno no incluido).
- **Archivos** (~9,4 GB en `~/ia-local/modelos`, se auto-detectan): `Wan2.2-TI2V-5B-Q5_K_M.gguf`, `umt5-xxl-encoder-Q5_K_M.gguf`, `taew2_2.safetensors` (decodificador rápido) y, opcional, `Wan2.2_VAE.safetensors`. Ajustes: `pradera.localVideo.model|t5|vae|tae` (+ `extraArgs`, `timeoutSeconds`); el programa es `pradera.localImage.exe`. ffmpeg se busca en PATH y en WinGet (`Gyan.FFmpeg`).
- **Comando** (sin shell): `sd-cli -M vid_gen --diffusion-model … --taesd … --t5xxl … -i imagen -p movimiento -n "blurry, distorted, morphing, melting, new objects, scene change, worst quality" --cfg-scale 6.0 --sampling-method euler --flow-shift 3.0 -W 832 -H 480 --video-frames 81 --steps 20 --fps 24 --offload-to-cpu --diffusion-fa -o clip.webm`, y luego `ffmpeg -c:v libx264 -pix_fmt yuv420p -crf 20 -movflags +faststart` → MP4. Al lado queda `<salida>.log` con tiempos y comando.
- **Movimiento**: en inglés y SOLO lo que ya está en la imagen (cámara lenta, luz, sombras). Pradera agrega «, the scene stays the same». Segundos 2 a 5 (3,4 s = 81 cuadros; 5 s = 121, no medido). Resolución 832x480 u 480x832 (auto por la imagen). ~3 min por clip de 3,4 s en una GPU de 8 GB de 8 GB.
- **GPU de a una**: comparte la cola de `sd-cli` con «Imagen local» (`sdcola.ts`) y el candado `gpu` del paralelo.
- **En un video del Director**: pon `maxClips` (1 o 2; 0 = apagado, por defecto) en la tarjeta Director y `"animar": "{{steps.dir.imagenes}}"` en la tarjeta Video. El Director de arte marca imágenes con `animarImagen: true` + `movimiento`; el clip se genera DENTRO del armado del video (tras tener las imágenes), la escena lo usa de fondo (queda quieto en el último cuadro si dura más que el clip) y, si falla, sigue con la imagen fija y avisa.

### 6.10 Remotion: tipografía, UI y datos como clip (técnica «remotion» de la producción, 2026-11-22)
- **Qué es**: el Director de arte puede elegir `remotion` por escena (titular cinético, UI de app, lista, gráfico, contador). El animador escribe UN TSX por escena desde las plantillas del estudio; Pradera lo valida (solo `remotion`, `react`, el kit y `@remotion/transitions|shapes|paths|noise|layout-utils|motion-blur`; nada de disco, red, procesos, window/document, URLs), lo renderiza al tamaño y fps del montaje y entra como escena de formato `clip` (sus cuadros se dibujan en el render y se miden con `movimiento-real` y `toma-sostenida`). Si falla, la escena la anima el animador de canvas.
- **Instalación (una vez, fuera de Pradera)**: un estudio Remotion con `node_modules` y el kit de Pradera en `src/pradera/kit.tsx` (dentro de TU estudio Remotion, no de este repositorio) + `src/pradera/plantillas/` (titular, lista, grafico, ui-mock, contador). En este equipo: `~/ia-local/remotion-estudio` (copia del estudio de Motion Architect, MIT). Ajuste: `pradera.remotion.estudio` (vacío = apagado) y `pradera.remotion.timeoutSeconds` (360).
- **Qué ejecuta**: `node <estudio>/node_modules/@remotion/cli/remotion-cli.js render src/gen/<id>/entrada.tsx Escena <out.mp4> --props=<props.json>` con cwd = estudio, sin shell, entorno mínimo, de a uno (cola única), y `remotion-cli.js ffmpeg` para sacar los cuadros.
- **Licencia**: Remotion es gratis para individuos y equipos de hasta 3 personas (uso propio del autor, confirmado 2026-11-22); para una empresa más grande requiere licencia de empresa.

## Fuentes (consultadas 2026-11-16)

- https://github.com/higgsfield-ai/cli · https://github.com/Anil-matcha/Open-Generative-AI · https://github.com/wide-trace/open-higgsfield
- https://api.github.com/repos/Comfy-Org/ComfyUI · https://github.com/leejet/stable-diffusion.cpp (README y documentación de ese repositorio)
- https://huggingface.co/black-forest-labs/FLUX.2-klein-4B · https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B · https://huggingface.co/Lightricks/LTX-2
- https://docs.comfy.org/development/comfyui-server/comms_routes · https://docs.comfy.org/tutorials/video/wan/wan2_2 · https://docs.comfy.org/tutorials/video/wan/wan2-2-fun-camera
- https://ltx.io/model/license (umbral 10 M USD, según resumen de búsqueda)
- Precios Higgsfield (terceros): https://creatify.ai/blog/higgsfield-pricing-(2026)-plans-and-what-you-ll-actually-pay · https://www.krea.ai/blog/higgsfield-pricing-explained-2026-unlimited-credits-and-real-monthly-costs
- Código local leído: `<repo>/src/runner/llm.ts:132-147`, `<repo>/src/runner/video.ts:8-36`
