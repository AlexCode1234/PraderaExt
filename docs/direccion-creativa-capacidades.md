# Dirección creativa y carga de capacidades

Investigación e integración de noviembre de 2026. Las recetas de Pradera son redacción propia adaptada a sus tarjetas y sus contratos de salida.

## Fuentes y decisiones

| Fuente primaria | Hallazgo y decisión en Pradera |
| --- | --- |
| [BBC Writersroom](https://downloads.bbc.co.uk/writersroom/scripts/screenplay.pdf) | Formato de guion filmable. Receta direccion-guion con escenas y tabla de planos. |
| [VIZ Manga Creation 101](https://www.viz.com/blog/posts/manga-creation-101) y [Kodansha Manga Academy](https://manga-academy.kodansha.com/) | Personajes, miniaturas, diálogo y composición. Receta manga-narrativa con entrega por página. |
| [Remotion skills](https://github.com/remotion-dev/skills) | Referencias de animación, audio y montaje. Receta montaje-musical. El render nativo de Pradera sigue siendo el motor disponible en este proyecto. |
| [ElevenLabs MCP](https://github.com/elevenlabs/elevenlabs-mcp) | El README depreca el servidor local y remite a OAuth alojado. Se añadió un preset para la URL oficial, usando el puente MCP ya disponible. |
| [ElevenLabs alojado](https://elevenlabs.io/docs/eleven-agents/operate/hosted-mcp) | El catálogo depende de los permisos y la conexión. Pradera descubre sus herramientas al solicitarlas. Los créditos y el login se comprueban en la cuenta. |
| [Agent Skills](https://agentskills.io/specification) | Metadatos, instrucciones y referencias progresivas. Se admiten archivos .md existentes y carpetas con SKILL.md y referencias de texto bajo demanda. |
| [Anthropic skills](https://github.com/anthropics/skills/tree/main/skills/skill-creator) | Diseñar recetas alrededor del resultado y evaluar su activación. Los textos externos sirven de referencia y no se ejecutan sus scripts. |
| [skills-mcp](https://github.com/heliowap/skills-mcp) y [skilljack-mcp](https://github.com/olaservo/skilljack-mcp) | Descubrir primero y cargar después. Esa función se integró en el servidor propio y los bloques de Pradera. |
| [Discusión MCP](https://github.com/modelcontextprotocol/modelcontextprotocol/discussions/2460) | El descubrimiento por servidor reduce carga inicial. Cada consulta selecciona servidor y después herramienta. |
| [Suno comunitario](https://github.com/frankxai/suno-mcp-server) | Candidato de ideación musical. Falta verificar servicio de generación y permisos para incorporarlo como preset. |
| [Codex Prompting Guide](https://developers.openai.com/cookbook/examples/gpt-5/codex_prompting_guide) | Persistir en la tarea y verificar resultados. AGENTS.md incorpora un criterio observable de cierre y continuidad. |

## Recetas entregadas

direccion-guion define enfoques realista íntimo, aventura épica, suspense, comedia y promoción, con planos y acción observable. direccion-personajes define intención, subtexto, gesto y voz. novela-serial desarrolla capítulos y canon. manga-narrativa planifica páginas y viñetas. montaje-musical conecta motivos, energía y cortes. capacidades-por-etapa organiza la producción.

La plantilla historia-por-etapas recibe premisa, medio, extensión y archivo de destino. Sus cuatro tarjetas de texto producen personajes, guion, primera entrega y dirección de sonido. El archivo final conserva los resultados. Generar ilustraciones, video o audio requiere las tarjetas y cuentas apropiadas en una etapa posterior.

## Carga en ejecución

El contrato de chat y objetivos incorpora solo las recetas pertinentes. En objetivos con hitos se consulta el actual. Las tarjetas de IA reciben las skills correspondientes a su prompt con un presupuesto de 12000 caracteres.

consultar_capacidades busca metadatos de skills. Con skill carga la receta. Con skill y recurso lee una referencia de texto dentro de esa carpeta. Con servidor carga su índice de herramientas. Con servidor y herramienta devuelve el esquema. Solo se consultan MCP habilitados para la sesión y los permisos de ejecución siguen en las tarjetas.

Los modelos que usan bloques de texto pueden emitir capacidad con el mismo pedido JSON. Chat y objetivos atienden ese bloque y continúan. La consulta tiene límites de contexto y llamadas. Los resultados externos se tratan como datos.

El descubrimiento nativo evita adjuntar automáticamente todos los MCP al proceso del modelo. Los perfiles explícitos conservan sus selecciones y el fallback continúa funcionando sin herramientas nativas.

## Navegador habitual

La lectura usa el complemento browser-share en el perfil real de Chrome o Edge. Se puede compartir una vez o conceder lecturas futuras de un sitio desde el complemento. Una solicitud usa una pestaña ya abierta con la misma URL. El complemento comprueba el permiso de ese sitio, vuelve a verificar la URL al capturar y entrega una lectura saneada. Una verificación humana queda pendiente de intervención del usuario.

El portal se abre al guardar la espera del objetivo y el punto de control. Pausar o detener cancela el portal. Una lectura recibida solo retoma la misma meta y solicitud.

El lector automático valida una solicitud firmada Ed25519 por la instalación de Pradera. La clave privada permanece en SecretStorage. El complemento recibe la clave pública en trust.json y comprueba URL, puerto, token y vencimiento antes de leer una pestaña.

## Audio y formularios

El selector de varias voces muestra nombres, cuenta e IDs guardados. El campo de música del video permite elegir archivos producidos por tarjetas anteriores de ElevenLabs u Openverse. Las búsquedas se distinguen de las descargas. Los formularios con al menos ocho campos se agrupan en acordeones que conservan su estado y abren el grupo de un error obligatorio.
