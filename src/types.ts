import type { AccountService, AccountInfo } from "./services";
/** Tipos compartidos entre host, runner y webview. Espejo de schemas/*.schema.json */

/** Id de una conexión de IA: "claude" | "codex" | "kiro" (CLI de fábrica) o el id de una conexión creada por el usuario. */
export type EngineId = string;
export type BotKind = "samoyedo" | "gata" | "robot" | string;
export type AnimName = "idle" | "walk" | "work" | "sleep" | "celebrate" | "wave" | "hide" | "upright" | "carry" | "scan" | "lift" | "place" | "pet";

export interface BotModel {
  file: string;                 // nombre del .glb en media/models o ruta absoluta importada
  sha256?: string;
  anims: AnimName[];
}

export interface Bot {
  grupoCuentas?: string;
  /** Clave estable de las órdenes externas de alta (src/runner/ordenAlta.ts): repetir la orden no duplica el bot. */
  clave?: string;
  schema: "pradera.bot/1";
  id: string;
  name: string;
  kind: BotKind;
  model: BotModel;
  template?: { id: string; version: number };
  schedule?: string;            // cron de 5 campos; vacío = solo bajo demanda
  engine: EngineId;
  /** Modelo que este bot usa en su conexión (vacío = el de la conexión). Lo respetan el modo Objetivo y las tarjetas de IA que no traen modelo ni conexión propia. */
  engineModel?: string;
  vars: Record<string, string | null>;   // null = secreto que vive en SecretStorage
  position?: [number, number];  // x,z en la pradera
  color?: string;               // #rrggbb: recolorea los materiales tint_* del modelo
  asleep?: boolean;             // apagado: no corre por horario, carpeta ni onSave
  idleAnim?: AnimName | "auto"; // animación de reposo elegida; auto = pasea
  pinned?: boolean;             // anclado: su etiqueta siempre se ve y va primero en la lista
  publicacion?: import("./publicaciones").ModoPublicacion; // por defecto revisar la pieza completa; directo lo elige la persona en el bot
  destinos?: import("./publicaciones").DestinosBot; // redes apagadas en este bot: sus tarjetas de destino se omiten sin tocar la plantilla
  /** Cadencia por canal (cupos diarios a horas de Chile, modo por canal, enlace de destino). Ausente = sin configurar (la migración puede proponerla). */
  cadencia?: import("./cadencia").CadenciaBot;
  goal?: Goal;                  // modo Objetivo: la meta que cumple con la IA y su bitácora de vueltas
  goalHistory?: Goal[];         // histórico de objetivos del bot (tope 20): un objetivo cumplido entra DE INMEDIATO; los demás, al iniciar una meta nueva
  /** Objetivo cumplido con «preguntar»: la persona decide qué hace el bot ahora. Se refiere al último objetivo del histórico. */
  decisionCumplido?: DecisionCumplido;
  pradera?: string;             // id de la pradera (caja) donde vive; sin el campo = la primera
  /** 0.22.0: sitio atado de cada entrada secreta que no declara su plantilla (datos que pidió el formulario del agente). */
  sitios?: Record<string, string>;
  /** 0.23.0: lo que este bot cambia del perfil de agente de su conexión (rol, MCP, herramientas, modelo). Solo campos simples. */
  perfilAgente?: import("./runner/perfilAgente").PerfilEditable;
  /** Dashboard: vista PROPIA del bot (override). Si existe manda sobre `FlowTemplate.views`; el chat visual escribe siempre aquí. Solo la escribe el host tras validarla. */
  views?: import("./resultViews").TemplateView[];
}

// ---------------------------------------------------------------- modo Objetivo (0.19.0; 0.21.0: bot con objetivo, persistencia, necesidades, 3 niveles de autonomía)
/** Autonomía (0.21.0): guiado = aprueba cada vuelta · autonomo = corre solo, pide permiso para lo que sale a terceros y para MCP fuera de los presets · herramientas = además PUEDE PROPONER herramientas propias (JS). NINGÚN nivel ejecuta código sin una revisión explícita (ver GoalRevisor). */
export type GoalModo = "guiado" | "autonomo" | "herramientas";
/** Acepta los valores de la 0.19/0.20 («aprobar» = guiado) y cualquier basura (→ autónomo). */
export const normGoalModo = (m: unknown): GoalModo => (m === "guiado" || m === "aprobar" ? "guiado" : m === "herramientas" ? "herramientas" : "autonomo");
export type GoalEstado = "inactivo" | "trabajando" | "esperando" | "pausado" | "cumplido" | "imposible" | "detenido" | "agotado";
/** Qué espera una meta en estado «esperando»: respuesta a una pregunta, aprobar código, crear una cuenta/conexión, o iniciar sesión en la IA. */
export type GoalEspera = "pregunta" | "codigo" | "cuenta" | "sesion" | "navegador" | "publicacion";
export interface GoalModeloRef { connection: string; model?: string }
/** Configuración POR OBJETIVO: qué decide solo, cuántos caminos prueba, con qué modelo sigue y qué pasa al cumplirlo. */
export type AlCumplir = "unica" | "plantilla" | "desaparecer" | "preguntar";
/** Tarjeta de decisión de un bot cuyo objetivo se cumplió con «preguntar». */
export interface DecisionCumplido { at: string; /** el agente sugiere que el resultado es recurrente (solo recomienda, nunca ejecuta) */ sugiereRecurrente?: boolean; /** por qué no pudo desaparecer todavía (hay otro flujo corriendo) */ bloqueo?: string }
/** Registro de un bot efímero que cumplió su objetivo y desapareció (tope 50, vive en el almacén de la extensión). */
export interface RegistroCumplido { botId: string; nombre: string; meta: string; resultado: string; usd?: number; llamadas?: number; vueltas: number; fecha: string; plantilla?: { id: string; version: number; nombre?: string } }
export interface GoalPoliticas {
  decideMenores?: boolean;       // decide datos menores (un nombre, una descripción) en vez de preguntar; plata, credenciales, términos e irreversibles siempre los pregunta
  maxCaminos?: number;           // caminos distintos que prueba antes de detenerse y decir qué falta
  respaldos?: GoalModeloRef[];   // si el modelo se cae, sigue con estos (en orden)
  escalarAutomatico?: boolean;   // permiso explícito para subir niveles solo dentro del engine/modelo de origen
  escalar?: GoalModeloRef[];     // compatibilidad con objetivos guardados; solo vale en el engine de origen
  maxEscaladas?: number;         // tope de subidas
  alCumplir?: AlCumplir;         // unica = una vez y el bot queda libre · plantilla = el flujo pasa a plantilla y el bot se mantiene · desaparecer = el bot se va (queda un registro) · preguntar = decide la persona
  nombrePlantilla?: string;
  avisarA?: string;              // teléfono de WhatsApp o correo al que se avisa cuando el objetivo espera a la persona; vacío = solo el panel
  recordarHoras?: number;        // un único recordatorio si tras N horas sigue esperando (0 o ausente = sin recordatorio)
}
/** Un aviso a la persona fuera del IDE (WhatsApp o correo) por una espera del objetivo: queda en la traza, enviado o fallido. */
export interface GoalAviso { at: string; desde: string; tipo: "aviso" | "recordatorio"; espera: GoalEspera; canal?: "correo" | "whatsapp"; ok: boolean; error?: string }
/** Un camino que no sirvió: un error (o un flujo) con sus intentos. */
export interface GoalCamino { clave: string; hashes?: string[]; plan: string; porque: string; veces: number; n: number; superado?: boolean }
/** Lo que el navegador necesita de la persona: iniciar sesión, permitir un dominio (SSO) o permitir usar un perfil. Nunca lleva claves, cookies ni parámetros de la dirección. */
export interface GoalPersona { tipo: "login" | "sso" | "permiso_perfil" | "pestana"; solicitud?: string; perfil: string; host?: string; origen?: string; dominios?: string[]; tarjeta?: string }
export interface GoalDecision { que: string; valor: string; porque?: string; n?: number }
export interface GoalCambioModelo { n: number; de: string; a: string; por: "caida" | "atasco"; motivo: string }
export type GoalVeredicto = "pendiente" | "seguir" | "cumplido" | "imposible" | "pregunta" | "invalido" | "rechazado" | "detenido" | "replanteo" | "repetido";
/** Qué hacer con la plantilla que el bot ya tenía: mejorarla (versiones nuevas del mismo id), armar una nueva (la anterior no se borra) o ninguna (bot nuevo). */
export type GoalPlantillaModo = "mejorar" | "nueva" | "vacia" | "agrega";
/** Cómo un objetivo nuevo trata el flujo que el bot ya tiene: reemplaza (= «nueva»), modifica (= «mejorar») o agrega una parte conservando los pasos existentes. */
export type GoalModoFlujo = "reemplaza" | "modifica" | "agrega";
export interface GoalVuelta {
  n: number; at: string;
  plan: string;                  // el flujo que se probó, en una línea
  flowHash?: string;             // huella del flujo (para detectar atasco)
  aprobada?: boolean;            // la persona ya aprobó ejecutar esta vuelta
  ejecutada: boolean; ok?: boolean;
  resultado?: string;            // resumen del resultado por tarjeta (ya sin secretos y recortado)
  errorKey?: string;             // huella del error (para detectar atasco)
  falloFlujo?: number; falloPaso?: number; huellaPrefijo?: string; // prefijo hasta la tarjeta fallida: los cambios posteriores no reejecutan efectos previos
  persona?: boolean;             // se detuvo porque el navegador necesita a la persona: no cuenta como camino fallido
  veredicto: GoalVeredicto; motivo?: string; evidencia?: string;
}
/** Algo que la IA necesita para seguir: un servidor MCP, una cuenta o conexión (nunca la llave), un dato. */
export interface GoalNecesidad { tipo: "mcp" | "cuenta" | "conexion" | "dato"; name?: string; config?: Record<string, unknown>; servicio?: string; para?: string; pregunta?: string;
  /** 0.37.19: lo que ya hay en el equipo y podría resolverlo (CLI + perfil, solo nombres): la persona elige una y el objetivo sigue sin crear nada. `texto` es la respuesta que recibe el bot. */
  opciones?: Array<{ cli: string; perfil?: string; texto: string }> }
/** Herramienta propia: una tarjeta de código JS que el objetivo creó. Solo `js` puede correr sin aprobar tarjeta (nivel «herramientas»). */
/** Quién revisa el código que escribe el bot: la persona (por defecto) o un juez (otra llamada a una IA que la persona escoge). El juez nunca decide solo lo dudoso. */
export type GoalRevisor = "humano" | "juez";
export interface GoalJuez { connection: string; model?: string }
export interface GoalRevision { huella: string; quien: "persona" | "juez"; via?: string; veredicto: "aprobar" | "rechazar" | "duda" | "error" | "omitido"; motivo?: string; queHace?: string; riesgos?: string[]; herramienta?: string; at: string }
export interface GoalHerramienta { id: string; nombre: string; descripcion: string; code: string; lang: string; at: string; revocada?: boolean; usos?: number; hashes?: string[]; red?: boolean; /** quién la aprobó: «persona» o «juez (conexión · modelo)»; sin valor = todavía sin revisión */ aprobadaPor?: string }
export interface GoalEnfoque { n: number; texto: string; porque: string }
export interface GoalHito { texto: string; hecho?: boolean }
export interface ActividadObjetivo {
  fase: "modelo" | "juez" | "plantilla";
  at: string;
  ms: number;
  ok: boolean;
  conexion?: string;
  modelo?: string;
  tokens?: LlmUsage;
  costUsd?: number;
  estimado?: boolean;
  skills?: string[];
  herramientas?: Array<{ nombre: string; comando?: string }>;
  corrida?: string;
  plantilla?: string;
}
export interface Goal {
  actividadDesde?: string;
  herramientaActual?: { nombre: string; comando?: string };
  actividad?: ActividadObjetivo[];
  gastoPlantillas?: LlmTotal;
  text: string; criterio?: string; modo: GoalModo;
  /** Tope de vueltas; 0 = sin tope (mandan el tiempo, el presupuesto y la espera creciente). */
  maxVueltas: number;
  /** Frenos con «sin tope»: minutos totales (0 = sin límite), costo en USD (0 = sin tope; solo se cuenta si la conexión lo informa) y llamadas a la IA (0 = sin tope). */
  tiempoMin?: number; maxUsd?: number; maxLlamadas?: number;
  estado: GoalEstado; vueltas: GoalVuelta[];
  /** Vueltas que ya salieron de la bitácora (se guardan las últimas 30 completas; de las anteriores quedan los enfoques y los hitos). */
  descartadas?: number;
  esperaTipo?: GoalEspera; pregunta?: string; motivo?: string;
  esperaDesde?: string;          // ISO: cuándo empezó la espera actual (clave para avisar una sola vez por espera)
  avisos?: GoalAviso[];          // traza de avisos por WhatsApp/correo (los últimos 20)
  /** 0.22.0: el formulario de datos que la IA pidió con «necesito: dato» o con un bloque pedir (se muestra en el panel del objetivo). Sin valores. */
  pedir?: import("./variablesGlobales").PedirPedido;
  necesidad?: GoalNecesidad;     // lo que espera cuando esperaTipo = «cuenta»
  respuesta?: string;            // lo que la persona contestó a la pregunta (entra al siguiente prompt)
  avisoAtasco?: boolean;
  msUsados?: number;             // tiempo activo acumulado (no cuenta lo que espera a la persona)
  startedAt?: string; endedAt?: string;
  // ---- 0.21.0
  plantillaModo?: GoalPlantillaModo; flujoId?: string;
  plantillaAnterior?: { id: string; version: number };   // la plantilla del bot antes de «armar una nueva» (para volver a ella)
  enfoques?: GoalEnfoque[];      // enfoques ya probados y por qué fallaron (van al prompt)
  hitos?: GoalHito[]; hitoActual?: number;
  memoria?: string[];            // hechos durables aprendidos para este objetivo
  herramientas?: GoalHerramienta[];
  fallasSeguidas?: number; fallasInfra?: number; fallasPlan?: number; replanteo?: boolean; frenado?: boolean;   // fallasPlan = planes sin hitos consecutivos; frenado = los frenos cuentan desde «Seguir»
  indicacion?: string;           // «Cambiar de enfoque»: texto de la persona que entra al prompt de la siguiente vuelta
  actual?: string;               // qué está intentando ahora, en una línea
  proximaEn?: string;            // ISO: cuándo empieza la próxima vuelta (espera creciente)
  seguirAlAbrir?: boolean;       // al abrir el IDE, si estaba trabajando, se reanuda solo
  llamadas?: number; tokIn?: number; tokOut?: number; usd?: number;   // gasto acumulado; tokIn/tokOut/usd ausentes = la conexión no lo informa
  revisionCodigo?: GoalRevisor; juez?: GoalJuez; avisoJuez?: string;
  revisiones?: GoalRevision[];   // bitácora de revisiones de código (huella, quién, veredicto, motivo, fecha)
  rechazosSeguidos?: number;     // rechazos seguidos del juez a herramientas; a los 3 el objetivo espera a la persona
  gastoJuez?: { llamadas: number; tokIn?: number; tokOut?: number; usd?: number };   // lo del juez, aparte (también cuenta en llamadas y costo del objetivo)
  base?: { ms: number; usd: number; llamadas: number };               // lo ya gastado cuando la persona pulsó «Seguir» (los frenos cuentan desde ahí)
  // ---- rutas: caminos, permisos del navegador, decisiones y modelo
  politicas?: GoalPoliticas;
  motorOrigen?: string; modeloOrigen?: string; // snapshot al iniciar, separa la escala de los respaldos de infraestructura
  caminos?: GoalCamino[]; extraCaminos?: number; falta?: string;
  persona?: GoalPersona; personaVeces?: number; puntoLectura?: string;
  sesiones?: Array<{ perfil: string; at: string; origen: "persona" | "nuevo" }>;   // perfiles que este objetivo puede usar
  dominiosVetados?: string[]; dominiosAprobados?: string[];
  decisiones?: GoalDecision[]; rebotes?: number;
  /** 0.37.19: cuántas veces el chequeo «¿lo resuelve lo ya instalado?» devolvió al planificador un pedido de cuenta/conexión, por servicio (tope: después, pregunta a la persona). */
  rebotesConexion?: Record<string, number>;
  modeloActivo?: GoalModeloRef & { por: "caida" | "atasco" }; respaldoIdx?: number; escaladas?: number; cambiosModelo?: GoalCambioModelo[];
  plantillaCreada?: { id: string; version: number };
  /** Al cumplirse: resumen corto del resultado y si el agente cree que es recurrente (solo recomendación). */
  resumen?: string; sugiereRecurrente?: boolean;
  /** Modo «agrega»: ids de los pasos que el flujo tenía al empezar; todos deben seguir presentes. */
  pasosBase?: string[];
}

/** Conexión de IA: un CLI instalado (claude code, codex, kiro u otro) o un proveedor cloud por API. */
export interface Connection {
  id: string;
  name: string;
  type: "cli" | "cloud";
  builtin?: boolean;
  /** cli */
  cli?: "claude" | "codex" | "kiro" | "custom";
  bin?: string;
  args?: string[];              // custom: argumentos; el prompt entra por stdin
  /** cloud */
  provider?: "anthropic" | "openai" | "elevenlabs";   // openai = cualquier API compatible (OpenAI, Ollama, OpenRouter, LM Studio…)
  /** Para qué sirve la conexión: "text" (por defecto) responde texto; "image" genera imágenes (API de imágenes compatible con OpenAI); "voice" narra texto (POST {base}/audio/speech). */
  kind?: "text" | "image" | "voice" | "elevenlabs" | "imagelocal";
  /** Solo kind "voice" y "elevenlabs": la voz por defecto del proveedor ("alloy"; en ElevenLabs, el id de la voz). El modelo por defecto va en `model`. */
  voice?: string;
  baseUrl?: string;
  /** El modelo por defecto de la conexión (el que se usa cuando la tarjeta o el bot no traen uno). */
  model?: string;
  /** Solo cloud: el servidor es un Ollama (los modelos se piden a /api/tags en vez de /models). */
  ollama?: boolean;
  /** el motor recibe imágenes (visión). Sin declarar se deduce por tipo (src/runner/vision.ts); `true` lo afirma (un servidor local con modelo de visión), `false` lo apaga. */
  aceptaImagen?: boolean;
  /** Servidor LOCAL compatible con OpenAI (LM Studio, llama.cpp server, vLLM, KoboldCpp…) en una dirección que no sea loopback (otro equipo de la red propia): cuenta como «Local». En loopback no hace falta. */
  local?: boolean;
  /**
   * Solo kind "imagelocal" (stable-diffusion.cpp en este equipo): las rutas que puso la persona. Pradera solo ejecuta `exe` cuando una tarjeta «Imagen local» elige esta conexión; «Probar» solo mira que los archivos existan.
   * `server` (sd-server) es opcional y por ahora solo se informa. Son datos de ESTE equipo, no secretos.
   */
  imagenLocal?: { exe: string; model: string; llm: string; vae: string; server?: string; extraArgs?: string[]; timeoutS?: number };
  /**
   * Solo CLI claude/codex: carpeta de cuenta PROPIA de esta conexión (`<almacenamiento global de la extensión>/cuentas/<id>`, o una que la persona eligió).
   * El CLI la recibe como CLAUDE_CONFIG_DIR / CODEX_HOME. Vacío = la sesión global del CLI. Es un dato de ESTE equipo: nunca sale en una exportación.
   * Pradera nunca lee ni copia lo que hay dentro (ahí vive la sesión del CLI).
   */
  configDir?: string;
  /**
   * 0.23.0, solo CLI claude/codex: cuánto del usuario entra en cada llamada. «limpio» (por defecto) = la sesión global SIN su configuración (hooks, plugins, memoria, instrucciones, otros MCP);
   * «carpeta» = la cuenta propia de la conexión (`configDir`); «global» = todo lo del usuario, como antes de la 0.23 (opción avanzada, con aviso).
   */
  aislamiento?: import("./runner/perfilAgente").Aislamiento;
  /** 0.23.0: perfiles de agente editables de esta conexión, por uso (chat, objetivo, tarjeta, juez). Lo que falta toma el valor de fábrica. */
  perfiles?: Partial<Record<import("./runner/perfilAgente").UsoPerfil, import("./runner/perfilAgente").PerfilEditable>>;
  /** Modelos cargados al crear la conexión (o con «Actualizar modelos») y cuándo (ISO). */
  models?: ConnModel[];
  modelsAt?: string;
  /** Solo CLI Kiro: por qué no se pudo listar los modelos la última vez y cuándo se intentó (ISO). Se borra al lograrlo. La ficha del bot lo dice en claro. */
  modelsError?: { mensaje: string; kind: "sesion" | "noEncontrado" | "error"; at: string };
  /** Solo ElevenLabs: las voces de la cuenta (GET /v1/voices), guardadas como los modelos. */
  voices?: ConnVoice[];
  /** Biblioteca personal: alias elegidos por la persona. No la reemplaza Actualizar voces. */
  savedVoices?: ConnVoice[];
  voicesAt?: string;
  /** El resultado de la última prueba de la conexión. */
  prueba?: PruebaConexion;
}
/** De dónde salió un modelo de la lista: «servicio» = lo informó el proveedor por API; «programa» = el propio CLI (su catálogo o su configuración); «fabrica» = lista corta de Pradera; «manual» = lo escribió la persona. */
export type ModelOrigin = "servicio" | "programa" | "fabrica" | "manual";
/** Una voz de la cuenta de ElevenLabs: el id va a la API, el nombre se muestra. */
export interface ConnVoice { id: string; name: string; categoria?: string; idioma?: string; /** 0.24.1: la vista previa PÚBLICA que entrega ElevenLabs (https, de sus servidores). Pradera no sintetiza nada para ofrecerla. */ preview?: string }
export interface ConnModel { id: string; label?: string; origin?: ModelOrigin; /** Runtimes locales: está cargado en memoria ahora, VRAM en bytes, cuándo se descarga ("siempre" o ISO), tamaño en disco y cuantización. Se refrescan con «Actualizar modelos». */ cargado?: boolean; vram?: number; expira?: string; tamano?: number; cuant?: string; /** ISO: cuándo una llamada real con este modelo funcionó. Sin esto, el modelo NO está verificado. */ probado?: string; fallo?: string }
export type EstadoConexion = "conectada" | "sesion" | "noEncontrado" | "error";
/** `via`: «estado» = lo dijo el propio programa (`claude auth status` / `codex login status`, sin gastar cupo); «mensaje» = una llamada mínima real. */
/** 0.23.3: la clase del fallo de una conexión por API, para decirlo en palabras: llave inválida · llave válida sin permiso para esa función · cuota agotada · límite de uso · sin red. */
export type ClaseFallo = "llave" | "permiso" | "cuota" | "limite" | "red" | "otro";
export interface PruebaConexion { estado: EstadoConexion; at: string; mensaje?: string; via?: "estado" | "mensaje" | "lectura"; clase?: ClaseFallo }
/**
 * El panel «Iniciar sesión» de una conexión CLI (sin terminal). Del programa solo viajan el SITIO (host) al que se va a autorizar, el código de un solo uso que el propio
 * programa imprime para mostrarlo (Codex) y un motivo corto propio: nunca la dirección completa ni nada de lo que el programa escribió.
 */
export interface IngresoVista { id: string; fase: "preparando" | "abrir" | "esperando" | "ok" | "error" | "cancelado"; host?: string; codigo?: string; pegar?: boolean; motivo?: string }
/** 0.23.0: lo que la interfaz de una conexión CLI muestra del arranque limpio, de los procesos vivos y de sus perfiles de agente (lo arma `Connections.agenteVista`). */
export interface AgenteVista {
  modo: import("./runner/perfilAgente").Aislamiento;
  /** Procesos vivos de esta conexión: cuántos, memoria total medida y la antigüedad del más viejo. */
  vivos: { n: number; memoriaMb?: number; edadMin?: number; reserva: boolean; pids: number[] };
  usos: Array<{ uso: import("./runner/perfilAgente").UsoPerfil; nombre: string; system: string; herramientas: string[]; posibles: string[]; mcp: string[]; permitidas: string[]; prohibidas: string[]; modelo?: string; subagentes: boolean; editado: boolean }>;
}
/** Un runtime local detectado (Ollama, LM Studio…): lo que el panel necesita para sugerir agregarlo. */
export interface RuntimeLocalVista { tipo: "ollama" | "openai"; nombre: string; baseUrl: string; modelos: number; cargados: number }
export interface ConnectionInfo extends Connection { found?: boolean; version?: string; hasKey?: boolean; error?: string; agente?: AgenteVista; /** Solo «Local · Imagen»: cada archivo configurado y si existe en disco. */ archivos?: Array<{ rol: "exe" | "modelo" | "llm" | "vae" | "server"; etiqueta: string; ruta: string; existe: boolean }> }

export type StepKind = "trigger" | "mcp" | "llm" | "logic" | "notify" | "fs" | "excel" | "pdf" | "word" | "web" | "email" | "ai" | "table" | "http" | "db" | "image" | "video" | "voice" | "eleven" | "webtoon" | "director" | "kb" | "conn" | "code" | "program" | "localimage" | "localvideo" | "cutout" | "var" | "convert" | "zip" | "crypto" | "vars" | "sound" | "listen" | "browser" | "higgsfield";

/** Conexión a una base de datos. sqlite = archivo (se crea si no existe); postgres/mysql = servidor (contraseña en SecretStorage). */
export interface DbConnection { id: string; name: string; type: "sqlite" | "postgres" | "mysql"; builtin?: boolean; file?: string; host?: string; port?: number; database?: string; user?: string; ssl?: boolean }
export interface DbConnectionInfo extends DbConnection { ok: boolean; error?: string; tables: string[] }
/** "error" = flujo que corre cuando otro falla (lo lanza el motor, ver FlowTemplate.onError). */
export type TriggerKind = "cron" | "manual" | "folder" | "drop" | "onSave" | "webhook" | "rss" | "email" | "telegram" | "error";

export interface StepBase {
  id: string;
  kind: StepKind;
  title: string;
  anim?: AnimName;              // animación del bot mientras corre el paso
  retries?: number;
  /** Lienzo libre del editor (0.20): dónde se dibuja la tarjeta. SOLO visual: no cambia el orden de ejecución ni `next`. Sin `pos` = disposición automática. */
  pos?: { x: number; y: number };
  writes?: boolean;             // escribe o envía: la prueba del editor no la ejecuta
  revisionObligatoria?: boolean; // En tarjetas de publicación conserva la aprobación aunque el bot use modo directo.
  next?: string | null;         // id del siguiente paso; null = fin
  /**
   * Si la tarjeta falla: "stop" (por defecto) detiene el flujo · "continue" anota el error y sigue con la siguiente ·
   * "goto" anota el error y salta a `onErrorTo`. El error queda en {{steps.error.mensaje}} y {{steps.error.tarjeta}}.
   * En «Por cada fila» significa otra cosa: "skip" (por defecto) salta la fila que falló, "stop" detiene todo.
   */
  onError?: "stop" | "continue" | "goto" | "skip";
  onErrorTo?: string;
}
/**
 * Disparador (siempre steps[0]).
 *  cron: por horario · manual: a mano · folder: cuando llega un archivo a `path` (filtro `pattern`)
 *  drop: cuando se le arrastra un archivo al bot · onSave: al guardar en el IDE un archivo que calce con `glob`
 *  webhook: llega un POST a http://127.0.0.1:<puerto>/hook/<bot>/<flujo> (token por bot) → {{trigger.body}}, {{trigger.query.x}}, {{trigger.headers.x}}
 *  rss: cada `every` minutos revisa `url` y corre una vez por entrada nueva → {{trigger.item.titulo|url|fecha|resumen}}
 *  email: cada `every` minutos revisa los no leídos de la casilla (host, user, pass) y corre una vez por correo nuevo → {{trigger.mail.from|subject|text…}}
 *  telegram: sondeo largo de los mensajes que le escriben al bot de una cuenta de Telegram (`account`); `chat` / `chats` (lista de ids o @usuarios permitidos; sin lista responde a cualquiera y lo avisa en el log) y `prefix` filtran → {{trigger.message.text|chatId|from|command|args…}}
 *  error: lo lanza el motor cuando otro flujo de la plantilla falla → {{trigger.error}}, {{trigger.step}}, {{trigger.flow}}
 * Cualquier plantilla acepta además ejecución manual y archivo arrastrado.
 */
export interface TriggerStep extends StepBase { kind: "trigger"; trigger: TriggerKind; cron?: string; glob?: string; path?: string; pattern?: string;
  url?: string; every?: number | string; host?: string; user?: string; pass?: string; port?: number; mailbox?: string; limit?: number | string;
  account?: string; chat?: string; chats?: string; prefix?: string }
export interface McpStep extends StepBase { kind: "mcp"; server: string; tool: string; args: Record<string, unknown>; guardarImagen?: string; saveAs?: string }
export interface LlmStep extends StepBase { kind: "llm"; engine?: EngineId; model?: string; system?: string; prompt: string; saveAs?: string; cwd?: string }
/**
 * Lógica. if: salta a `then`/`else` según `expr` · wait · aggregate (suma/cuenta por grupo) · set
 * filter: deja las filas de `rows` donde `field` `cmp` `value` (números con $ . , se entienden: "$ 9.990" = 9990) → array
 */
/**
 * Ciclo: "each" abre («Por cada fila») y "endEach" cierra («Fin del ciclo»); las tarjetas entre ambas corren una vez por fila.
 *  each: `rows` = la lista; la fila actual queda en {{steps.<saveAs>}} (por defecto "fila"); `onError`: "skip" (por defecto) sigue con la siguiente fila, "stop" detiene todo;
 *        `ms` = pausa entre filas; `max` = tope de filas (500).
 *  endEach: junta en una sola lista lo que dejó cada vuelta (`value`, o el resultado de la tarjeta anterior) y la guarda en su saveAs.
 * pick: una fila de `rows` (`how`: random | first | last) · split: texto → filas {<field>: trozo} separando por `sep` (coma o salto de línea por defecto).
 */
/**
 * Control de flujo:
 *  switch («Según el valor»): compara `value` con cada caso de `cases` en orden y salta al `to` del primero que calza; si ninguno, a `default`.
 *          Destino vacío = sigue con la tarjeta siguiente; null = termina. Misma comparación que filter (números con $ . , y fechas).
 *  call («Ejecutar otro flujo»): corre el flujo `flow` de la MISMA plantilla con las mismas entradas y su propio contexto; `input` queda en su {{trigger.body}}.
 *          Devuelve lo último que dejó ese flujo, o el `value` de su tarjeta «Devolver un resultado» (return). Máximo 5 niveles; no puede llamarse a sí mismo.
 *  return: termina el flujo y entrega `value`.
 *  approve («Esperar aprobación»): notificación con Aprobar / Rechazar; `timeout` segundos (300). Aprobada → `then`; rechazada, cerrada o sin respuesta → `else`.
 * Datos (todas reciben `rows` y devuelven una lista):
 *  sort: por la columna `by`, `dir` asc|desc, `as` auto|number|date|text · unique: sin repetidos por `by` (o por fila completa)
 *  limit: `count` filas desde el inicio o el final (`from`: first|last), saltando `skip`
 *  fields: `keep` (dejar solo estas), `drop` (quitar), `rename` {vieja: nueva}, `add` {columna: "texto con {{fila.columna}}"}
 *  merge: une `rows` con `with`; `mode` concat (una tras otra) | lookup (a cada fila le completa columnas de la fila de `with` con igual `on` / `onWith`) | except (deja solo las filas cuyo `on` NO está en `with`; `with` puede ser una lista de textos)
 *  plan-dia: el plan de rotación diaria de un video (tipo de pieza, casa, paleta, ritmo… fijados por la fecha, sin repetir lo de los últimos 14 días) o, con `modo` legible, el plan de dirección escrito para leerlo
 *  idea-dia: la idea del día para un canal que no vive de noticias (Código Arcade, TuCanalDev): elige de `lista` (una por línea) o de la `propuesta` del modelo, SIN repetir lo que ya está en `usados` (historial del bot); la posición sale de `fecha`.
 *  date («Fecha y hora»): `action` add (fecha `value` o ahora ± `days`/`hours`) | format | diff (de `value` a `to`, en `unit`); fechas como AAAA-MM-DD.
 */
export interface SwitchCase { label?: string; equals?: unknown; contains?: string; cmp?: Cmp; value?: unknown; to?: string | null }
export type Cmp = "<" | "<=" | ">" | ">=" | "==" | "!=" | "contains";
export interface LogicStep extends StepBase { kind: "logic"; op: "if" | "wait" | "loop" | "aggregate" | "set" | "filter" | "each" | "endEach" | "pick" | "split"
    | "switch" | "call" | "return" | "approve" | "sort" | "unique" | "limit" | "fields" | "merge" | "date" | "plan-dia" | "idea-dia" | "paralelo" | "laboratorio";
  /** paralelo («En paralelo», 2026-11-21): ramas que corren a la vez (cada una desde su tarjeta `desde`), dónde se juntan (`luego`), cuántas a la vez (`max`, 4) y qué hacer si una falla. Ver src/runner/paralelo.ts. */
  ramas?: Array<{ label: string; desde: string }> | string; luego?: string; alFallar?: "detener" | "seguir";
  max?: number; how?: "random" | "first" | "last" | "leastRecent"; sep?: string; expr?: string; ms?: number; then?: string | null; else?: string | null;
  rows?: string; by?: string; field?: string; fn?: "sum" | "count" | "avg" | "max"; value?: unknown; saveAs?: string;
  cmp?: Cmp;
  cases?: SwitchCase[]; default?: string | null;
  flow?: string; input?: unknown;
  message?: string; timeout?: number | string;
  revisionPublicacion?: boolean; // delega esta aprobación a la pieza final; false conserva una decisión personalizada de una plantilla de fábrica
  dir?: "asc" | "desc"; as?: "auto" | "number" | "date" | "text";
  count?: number | string; from?: "first" | "last"; skip?: number | string;
  keep?: string | string[]; drop?: string | string[]; rename?: Record<string, string> | string; add?: Record<string, string> | string;
  with?: string; mode?: "concat" | "lookup" | "except"; on?: string; onWith?: string;
  /** plan-dia («Plan del día»): `modo` plan (el plan de rotación de `fecha`, evitando lo de `usados`) | legible (el plan de dirección de `dir` como texto). */
  modo?: "plan" | "legible"; fecha?: string; usados?: unknown; enfoque?: string; voicesConnection?: string; voces?: unknown; presentador?: unknown; duracion?: number | string; plan?: unknown; guionDir?: unknown; noticia?: unknown; resumen?: string; hoja?: string;
  /** idea-dia: `lista` (texto, una idea por línea), `propuesta` (idea nueva que trajo el modelo, opcional); además usa `fecha` y `usados`. */ lista?: unknown; propuesta?: string;
  action?: "add" | "format" | "diff"; days?: number | string; hours?: number | string; format?: string; to?: string; unit?: "days" | "hours" | "minutes" }
/**
 * Aviso. channel "ide" (por defecto): notificación dentro del IDE · "whatsapp": mensaje al número `to` ·
 * "email": correo a `to` (con `subject`). WhatsApp y correo usan los canales configurados en Tools y MCP.
 */
export interface NotifyStep extends StepBase { kind: "notify"; account?: string; message: string; level?: "info" | "warn" | "error"; channel?: NotifyChannel; to?: string; subject?: string;
  image?: string;                // linkedin: ruta de una imagen para adjuntar a la publicación
  images?: string[] | string;    // linkedin: rutas en el orden en que aparecen en el post
  video?: string; videoTitle?: string; saveAs?: string;
  redesVideo?: { instagram: string; tiktok: string; cuentaInstagram?: string; paginaInstagram?: string; threads?: string; youtube?: string; cuentaYoutube?: string; facebook?: string; cuentaFacebook?: string; paginaFacebook?: string;
    cuentaThreads?: string; cuentaTiktok?: string; videoUrl?: string; perfil?: string;
    privacidadYoutube?: "private"|"unlisted"|"public"; paraNinos?: boolean; privacidadTiktok?: string;
    comentariosTiktok?: boolean; duetosTiktok?: boolean; stitchTiktok?: boolean; envioDirecto?: boolean } }
/** Las imágenes por celdas forman parte del laboratorio hasta que un flujo las pide. */
export interface DirectorStep { celdasExperimentales?: string }
/**
 * Base de datos. select: filas de `table` (filtro por igualdad `where`, `orderBy`, `limit`) · query: SQL de lectura con `params` ·
 * insert: guarda `rows` en `table` (la crea si falta; `key` = columna única; `mode`: insert | ignore duplicados | upsert; `extra` = columnas que se agregan a cada fila) ·
 * exec: SQL de escritura con `params`. Los datos siempre van en `params`/`rows`, nunca pegados al SQL.
 */
export interface DbStep extends StepBase { kind: "db"; op: "select" | "query" | "insert" | "exec"; connection?: string; table?: string; where?: Record<string, unknown> | string; orderBy?: string; limit?: number;
  sql?: string; params?: unknown[] | string; rows?: string; key?: string; mode?: "insert" | "ignore" | "upsert"; extra?: Record<string, unknown> | string; create?: boolean; saveAs?: string }
/** Genera una imagen con un modelo de imágenes y la guarda en `path` → devuelve la ruta. */
export interface ImageStep extends StepBase { kind: "image"; prompt: string; connection?: string; size?: string; path: string; saveAs?: string }
/**
 * Renderiza un video "por código" (sin modelo de video): una escena HTML dibujada cuadro a cuadro → MP4 en `path` → devuelve la ruta.
 * `scene` = plantilla de fábrica ("camara-pixel", "texto-cinetico", "dato-grande"), ruta a un .html, o el HTML completo.
 * Con scene "archivo" (opción del editor) la ruta va en `file`. `params` queda en window.PRADERA_PARAMS de la escena.
 */
export interface VideoStep extends StepBase { kind: "video"; scene: string; /** Con scene «guion»: las imágenes del Director (`{{steps.dir.imagenes}}`, con `animarImagen` y `movimiento`) que se animan con el video local; si un clip falla, la escena queda con la imagen fija. */ animar?: unknown; /** "si" = tras renderizar, hoja de contacto (JPG junto al MP4) y métricas del video en {{steps.<saveAs>Hoja}} (con `segundos` y `quietoPct` enteros para comparar). Con scene «guion», `music:"archivo"` pone `musicFile` como música del guion y `sfxFile` suena en cada cambio de escena. */ hoja?: string; file?: string; params?: Record<string, unknown> | string; seconds?: number | string; fps?: number | string; width?: number | string; height?: number | string; path: string; saveAs?: string;
  /** Narración: la salida de una tarjeta «Texto a voz» por líneas ({{steps.voz}}). El texto en pantalla entra cuando empieza cada voz y la duración se calcula sola. */
  voice?: unknown;
  /** Con scene "guion" y `narrar:"si"`: id de una conexión de voz (incluida ElevenLabs) con que narrar; sin ella, la voz del equipo. */
  narrarCon?: string;
  /** Con `narrarCon` ElevenLabs: id de la voz (se elige por nombre en el editor); vacío = la de la conexión. */
  narrarVoz?: string;
  /** Con un guion del Director: las imágenes ya generadas, [{escena, archivo}]. Las escenas sin imagen se dibujan con el fondo del estilo. */
  imagenes?: unknown;
  /** Música de fondo: "" (ninguna) | "generada" (chiptune por código, según `mood`) | "archivo" (`musicFile`). */
  music?: "" | "generada" | "archivo";
  mood?: "tranquilo" | "alegre" | "tenso" | "epico";
  musicSeed?: number | string; musicFile?: string; /** Efecto de sonido de un archivo (p. ej. de «Buscar sonido libre»): suena en cada cambio de escena de un guion. */ sfxFile?: string; /** Tope de efectos de `audio.sonido` que se generan con ElevenLabs por video (por defecto 8). */ maxSfx?: number | string;
  /** Volumen de la música: 0 a 1 (por defecto 0,5). Con voz, además baja sola mientras se habla. */
  musicGain?: number | string;
  /** Efectos de sonido que declara la escena (whoosh en los cortes, pop por palabra, tick del contador). */
  sfx?: boolean | string;
  /** Escena «guion»: el guion (objeto o JSON), o un `formato` (de escena o de anuncio) con sus datos en `params`. `estilo`, `aspecto` y `musica` (género: chiptune, lofi, corporativo, percusion-anuncio) rellenan lo que el guion no trae. */
  guion?: unknown; estilo?: string; formato?: string; aspecto?: "9:16" | "1:1" | "4:5" | "16:9" | ""; musica?: string;
  /** "si" = narrar con la voz del equipo el texto `voz` de cada escena del guion (los subtítulos quedan sincronizados por frase). */
  narrar?: boolean | string }
/**
 * Texto a voz: narra `text` (un archivo) o `lines` (un archivo por línea) y lo guarda en `path`.
 * Devuelve { archivo, duracion, archivos, duraciones, lineas, total, proveedor, voz, idioma, aviso? } (duraciones en segundos).
 * Sin `connection` usa la voz que trae el sistema (Windows o macOS); con `connection`, una conexión de IA de tipo «voz».
 */
/**
 * ElevenLabs (conexión de tipo «ElevenLabs»): `op` "sfx" crea un efecto de sonido (mp3), "musica" compone música (mp3), "transcribir" pasa un audio a texto.
 * `connection` = id de la conexión (la llave vive en SecretStorage; nunca va en la tarjeta).
 */
/**
 * Director de video (op "video") y Guionista (op "historia"): la IA arma la pieza completa y se VALIDA contra el motor (hasta 2 reintentos; si falla, dirección segura).
 * Entrega {titulo, guion, imagenes:[{escena, prompt}], musica, avisos, segura, intentos}. El `guion` va a la tarjeta «Renderizar video»; las imágenes, a «Imagen local».
 */
export interface DirectorStep extends StepBase { kind: "director"; op: "video" | "historia" | "revisar" | "produccion"; /** op «produccion»: "si" = el video final lleva voz (una por escena): la conexión de voz de «narrarCon» (p. ej. ElevenLabs) con la voz «narrarVoz»; sin «narrarCon», la voz del equipo (local). Sin «narrar», mudo con subtítulos. */ narrar?: string; narrarCon?: string; narrarVoz?: string; /** op «produccion»: "si" = la música se compone con ElevenLabs según la partitura del Director de sonido (conexión «musicaCon», por defecto la primera de ElevenLabs) y "si" en «sfx» = un efecto por acción (ElevenLabs SFX, caché por contenido, tope «maxSfx»). Gastan créditos de ElevenLabs: opt-in. */ musica?: string; musicaCon?: string; sfx?: string; /** op «produccion»: la música de fondo se elige SOLA de la biblioteca de música con licencia (<datos>/musica/indice.json) cuando tiene una pista usable; "no" la apaga. */ musicaBiblioteca?: string; maxSfx?: number | string; /** op «video»: cuántas imágenes puede pedir animar (`animarImagen`) el Director de arte, de 0 (apagado, por defecto) a 2. Solo cuenta si el video local está configurado. */ maxClips?: number | string; /** op «produccion» (pipeline de 5 directores + animatic + crítico ciego): carpeta de salida (biblia.json, animatic.mp4…), tope de llamadas a la IA, umbral del crítico (1-10), "si" = animar cada escena tras la puerta, serie de la biblioteca y "si" = hay clips locales (Wan). */ carpeta?: string; maxLlamadas?: number | string; umbral?: number | string; producir?: string; serie?: string; clipsLocales?: string; /** "auto" (por defecto) = averigua si hay generación local de imágenes; "si" / "no" lo fuerza. */ imagenesLocales?: string; /** "si" = mide el plan dibujado y lo corrige UNA vez si falla. */ revisar?: string; /** op «video»: tripulación de fábrica: "luna-primero" (por defecto, la escalera de siempre) o "tripulacion-claude" (Fable dirige, Opus anima, Sonnet sonido/texto/crítico por el CLI de Claude; consume cupo de Claude). */ tripulacionPreset?: string; /** op «video»: modelo y conexión por función, encima del preset: {guionista, arte, camara, animacion, sonido, texto, critico}, cada una {conexion?, modelo?} (JSON; vacío = el preset). */ tripulacion?: import("./runner/tripulacion").Tripulacion | string; /** op «video»: "si" (por defecto) = tres roles (Guionista, Director de arte, Director de cámara y montaje) con control anti-repetición; "no" = un solo llamado (respaldo). */ roles?: string; /** op «video» con roles: "si" (por defecto) = storyboard de acción del Director de arte y una animación por escena escrita en paralelo por el animador; "no" = tarjetas de texto como antes. */ animar?: string; /** op «revisar»: el plan del Director y las métricas de la hoja de contacto. En «video» e «historia»: el plan del día ({{steps.plan}}, tarjeta «Plan del día»): el Director lo recibe como restricciones y el motor lo impone sobre el guion. */ plan?: unknown; metricas?: unknown; engine?: string; tema?: string; datos?: unknown; objetivo?: string; duracion?: number | string; aspecto?: string; tono?: string; presentador?: string; premisa?: string; elenco?: string; maxImagenes?: number | string; semilla?: number | string; saveAs?: string }
export interface ElevenStep extends StepBase { kind: "eleven"; op: "sfx" | "musica" | "partitura" | "transcribir"; plan?: {chunks: import("./runner/partitura").SeccionMusical[]} | string; connection?: string; text?: string; seconds?: number | string; instrumental?: "" | "si" | "no"; file?: string; language?: string; model?: string; path?: string; saveAs?: string }
export interface VoiceStep extends StepBase { kind: "voice"; mode?: "lineas" | "texto"; text?: string; lines?: string | string[]; connection?: string; voice?: string; rate?: number | string; format?: "" | "mp3" | "wav"; path: string; saveAs?: string }
/**
 * Base de conocimiento: documentos de una carpeta → trozos de texto en tablas SQL → búsqueda y preguntas con fuentes.
 *  read: `path` → {archivo, nombre, tipo, paginas?, caracteres, texto, aviso?, ocr?} (pdf, docx, xlsx, csv, pptx, txt, md, json, html y las imágenes png, jpg, bmp, webp por OCR)
 *  `ocr` (read e ingest): "auto" (por defecto) lee por OCR en español e inglés lo que no trae texto (páginas de PDF escaneado, imágenes); "never" nunca; "always" también las páginas de PDF que ya traen texto
 *  chunk: `text` (o un documento de read) → filas {n, texto, inicio, fin, pagina?}; `size` y `overlap` en caracteres
 *  ingest (escribe): recorre la carpeta `path` (`pattern`), y guarda en `connection` las tablas <base>_documentos y <base>_trozos;
 *          solo procesa archivos nuevos o cambiados (huella sha-256) y quita los que ya no están (`purge`); `max` = tope de archivos por pasada
 *  search: `query` → filas {documento, ruta, pagina, n, texto, puntaje} · ask: `question` → {respuesta, fuentes:[{n, documento, pagina, extracto}]}
 *  `embed`: además búsqueda por significado con un servicio de embeddings compatible con OpenAI (`embedConnection`, `embedModel`).
 */
export interface KbStep extends StepBase { kind: "kb"; op: "read" | "chunk" | "ingest" | "search" | "ask"; path?: string; text?: string; size?: number | string; overlap?: number | string;
  pattern?: string; connection?: string; base?: string; max?: number | string; maxMb?: number | string; purge?: boolean | string; ocr?: "auto" | "never" | "always";
  embed?: boolean | string; embedConnection?: string; embedModel?: string; query?: string; question?: string; limit?: number | string; engine?: EngineId; saveAs?: string }
/**
 * Conector a un servicio externo con una CUENTA (Tools y MCP → Cuentas). `op` = "<servicio>.<acción>":
 *  telegram.send {chat, text, format?} · telegram.file {chat, path, caption?, as?} · slack.send {text, heading?, blocks?} · discord.send {content, username?, embedTitle?, embedText?, color?, link?}
 *  sheets.read {sheet, range?, limit?} · sheets.append {sheet, range?, rows} · sheets.update {sheet, range?, key, keyValue, values, create?}
 *  drive.list {folder, limit?} · drive.download {file, path} · drive.upload {path, folder, name?}
 *  notion.read {database, filter? | filterProp+filterValue, limit?} · notion.create {database, properties}
 *  github.issues {repo, what?, state?, labels?, limit?} · github.create {repo, issueTitle, body?, labels?, assignees?} · github.comment {repo, number, body}
 *  s3.upload {path, key} · s3.download {key, path} · s3.list {prefix?, limit?}
 * Los campos propios de cada acción quedan sueltos en el paso (ver catalog.ts).
 */
export interface ConnStep extends StepBase { kind: "conn"; op: string; account?: string; saveAs?: string; [field: string]: unknown }
/** Lenguajes de la tarjeta «Código». js/ts corren en un proceso aparte con el modelo de permisos de Node; los demás usan el intérprete que la persona ya tiene instalado. */
export type CodeLang = "js" | "ts" | "python" | "powershell" | "bash" | "cmd";
/**
 * Código de la persona (nada viene aprobado: corre solo si su hash fue aprobado en el host; ver src/runner/codeHash.ts).
 * js/ts: cuerpo de función async con `input` y `return`; python: `def main(entrada)`; powershell: `$entrada`; bash/cmd: variables PRADERA_INPUT / PRADERA_OUTPUT.
 * El texto de `code` NUNCA se interpola ({{…}} queda tal cual): los datos del flujo entran solo por el objeto `input` ({trigger, steps, vars, item?, index?, items?}).
 *  mode "once" (por defecto): corre una vez (`rows`, si hay, llega como `input.items`) · "each": una vez por cada fila de `rows`; retornar undefined descarta la fila.
 *  env: NOMBRE → valor ("{{vars.X}}" para un secreto). Es la ÚNICA vía de los secretos; el proceso no hereda el entorno del IDE.
 *  cwd: "temp" (carpeta temporal por ejecución, por defecto) | "workspace" | una carpeta. timeout: segundos (30, máx 600).
 *  testable: permite correrlo en «Probar» (solo lenguajes que no son js/ts; exige aprobación).
 */
export interface CodeStep extends StepBase { kind: "code"; lang: CodeLang; code: string; source?: "inline"; mode?: "once" | "each"; rows?: string;
  env?: Record<string, string>; cwd?: string; timeout?: number | string; testable?: boolean | string; saveAs?: string }
/**
 * Ejecutar un programa del equipo: `program` + lista de `args` SIN shell (cada argumento va aparte, nunca se arma una línea de comando).
 * Devuelve {codigo, salida, error}. Mismo control de tiempo, salida, entorno mínimo y aprobación por hash que «Código».
 */
export interface ProgramStep extends StepBase { kind: "program"; program: string; args?: string[] | string; cwd?: string; env?: Record<string, string>;
  timeout?: number | string; testable?: boolean | string; saveAs?: string }
/**
 * Imagen local (stable-diffusion.cpp, sin nube): el programa y los modelos salen de los ajustes `pradera.localImage.*`, nunca de la tarjeta.
 * `preset` "9:16" | "4:5" | "1:1" | "16:9" | "custom" (con ancho y alto, múltiplos de 16). Devuelve {archivo, semilla, ancho, alto, pasos, ms}.
 */
export interface CutoutStep extends StepBase { kind: "cutout"; file: string; path: string; saveAs?: string }
/** Tira vertical (webtoon) de un episodio. Op «fichas»: lista los personajes disponibles (de la biblioteca de producción o del JSON). Op «tira»: guion de viñetas → una imagen por viñeta (imagen local) → tramos PNG de 800 px de ANCHO y hasta 1280 px de ALTO (corte sin partir viñetas ni globos) → hoja de contacto. «carpeta» es donde queda todo. */
export interface WebtoonStep extends StepBase { kind: "webtoon"; op: "fichas" | "tira"; /** JSON de fichas o «biblioteca:<serie>». */ fichas?: string; /** Viñetas del episodio (JSON de la tarjeta anterior). */ guion?: string; carpeta?: string; estilo?: string; altoMaxTramo?: number | string; /** Tope de tramos (10 = carrusel de Instagram): si no cabe, se detiene antes de dibujar. */ maxTramos?: number | string; canaleta?: string; prefijo?: string; /** Id de una conexión «Local · Imagen»; vacío = los ajustes pradera.localImage.*. */ connection?: string; saveAs?: string }
export interface LocalImageStep extends StepBase { kind: "localimage"; prompt: string; /** Id de una conexión «Local · Imagen». Vacío = los ajustes pradera.localImage.* (como antes). */ connection?: string; preset?: string; width?: number | string; height?: number | string; seed?: number | string; steps?: number | string; cfg?: number | string; path: string; /** «clave» = pide el sujeto sobre fondo plano de color y lo recorta (PNG con alfa para el collage). */ recorte?: string; marcaLogo?: string; fichaDidactica?: string; fichaNoticia?: string; saveAs?: string }
/**
 * Video local (imagen → clip, sin nube): Wan 2.2 5B con sd-cli. El programa y los modelos salen de los ajustes `pradera.localImage.exe` y `pradera.localVideo.*`.
 * `image` (ruta), `prompt` (movimiento, en inglés), `seconds` (2 a 5), `preset` auto | horizontal | vertical (o 16:9, 9:16…), `seed`, `path` (.mp4).
 * Devuelve {archivo, semilla, ancho, alto, cuadros, fps, segundos, ms, msGeneracion, msConversion, bitacora}.
 */
export interface LocalVideoStep extends StepBase { kind: "localvideo"; image: string; prompt: string; seconds?: number | string; preset?: string; seed?: number | string; path: string; saveAs?: string }
/** Variable guardada: un valor que persiste entre ejecuciones, por bot. `op` get | set | add | push | delete. */
export interface VarStep extends StepBase { kind: "var"; op: "get" | "set" | "add" | "push" | "delete"; key: string; value?: unknown; amount?: number | string; default?: unknown; max?: number | string; unique?: boolean | string; saveAs?: string }
/** Convertir datos: `op` csv-json | json-csv | xml-json | yaml-json | json-yaml. El dato llega en `data` o desde `file`; con `path` además se guarda el resultado. */
export interface ConvertStep extends StepBase { kind: "convert"; op: "csv-json" | "json-csv" | "xml-json" | "yaml-json" | "json-yaml"; data?: unknown; file?: string; path?: string; delimiter?: string; header?: boolean | string; numbers?: boolean | string; protect?: boolean | string; encoding?: string; saveAs?: string }
/** Comprimir / descomprimir (zip) con topes de tamaño y de entradas. */
export interface ZipStep extends StepBase { kind: "zip"; op: "zip" | "unzip"; sources?: string | string[]; file?: string; path?: string; dest?: string; overwrite?: boolean | string; maxEntries?: number | string; maxMb?: number | string; saveAs?: string }
/** Cifrado y firmas. La clave sale de una cuenta «Clave de cifrado y firmas» (SecretStorage), nunca de la tarjeta. */
export interface CryptoStep extends StepBase { kind: "crypto"; op: "hash" | "hmac" | "b64enc" | "b64dec" | "encrypt" | "decrypt"; text?: unknown; file?: string; path?: string; account?: string; algorithm?: string; output?: string; keyFormat?: string; expected?: string; urlSafe?: boolean | string; saveAs?: string }
/** Buscar sonido libre (Openverse): buscar | descargar | creditos. La cuenta (id y secreto del cliente) es opcional y vive en SecretStorage. */
export interface SoundStep extends StepBase { kind: "sound"; op: "buscar" | "descargar" | "creditos"; q?: string; tipo?: string; licencia?: string; duracionMax?: number | string; limit?: number | string; sonido?: string; url?: string; path?: string; carpeta?: string; archivos?: unknown; account?: string; saveAs?: string }
/** Clip de video IA (Higgsfield, de pago): op «clip». Sin llave, sin saldo, con un tope alcanzado o con error NO corta la plantilla: devuelve {generado:false, aviso} y sigue el motor de siempre. La llave vive en una cuenta (SecretStorage). */
/** Higgsfield: «clip» = por la API con llave (Kling 2.6); «imagen-ia» y «clip-ia» = por la herramienta oficial de terminal (`higgsfield`), con topes de créditos por corrida y por día y sin llave en el flujo. */
export interface HiggsfieldStep extends StepBase { kind: "higgsfield"; op: "clip" | "imagen-ia" | "clip-ia" | "voz-ia"; vozId?: string; vozTipo?: "preset" | "element"; vozMotor?: "seed_audio" | "elevenlabs" | "seed_speech"; calidad?: string; prompt?: string; imagen?: string; imagenFin?: string; referenciasImagen?: string | string[]; referenciasVideo?: string | string[]; referenciasAudio?: string | string[]; duracion?: number | string; aspecto?: string; sonido?: string; modelo?: string; path?: string; espera?: number | string; account?: string; saveAs?: string }
/** Escuchar audio (análisis local): medir | imagen | transcribir | resumen | cortes | sincronia | planos | colocar. */
export interface ListenStep extends StepBase { kind: "listen"; op: "medir" | "imagen" | "transcribir" | "resumen" | "cortes" | "sincronia" | "planos" | "colocar"; file?: string; path?: string; connection?: string; language?: string; cada?: string; min?: number | string; max?: number | string; cortes?: unknown; medida?: unknown; sensibilidad?: number | string; efectos?: unknown; palabras?: unknown; saveAs?: string }
export type NotifyChannel = "ide" | "whatsapp" | "email" | "linkedin";
/** Canales de aviso (se configuran una vez; los secretos viven en SecretStorage). */
export interface ChannelsConfig {
  whatsapp?: { mode: "cloud" | "webhook"; phoneId?: string; url?: string };   // cloud = WhatsApp Cloud API de Meta · webhook = POST {to, message} a tu n8n / gateway
  email?: { host: string; port?: number; user: string; from?: string };       // SMTP
  /** api = LinkedIn REST (token con permiso de publicar + URN del autor: urn:li:person:… u organization) · webhook = POST {text, imageBase64?, imageName?} a tu n8n / Make. */
  linkedin?: { mode: "api" | "webhook"; author?: string; url?: string; version?: string; clientId?: string; redirectUri?: string; nombre?: string; expiresAt?: number; scopes?: string[] };
}
export interface ChannelsInfo extends ChannelsConfig { whatsappReady: boolean; emailReady: boolean; linkedinReady: boolean; linkedinConectando?: boolean; linkedinAppSecret?: boolean; linkedinError?: string }

/** ---- módulos nativos (no requieren MCP) ---- */
export interface FsStep extends StepBase { kind: "fs"; op: "glob" | "read" | "write" | "copy" | "move" | "delete" | "list"; path: string; pattern?: string; content?: string; to?: string; saveAs?: string }
export interface ExcelStep extends StepBase { kind: "excel"; op: "read" | "write" | "append"; path: string; sheet?: string; rows?: string; saveAs?: string }
export interface PdfStep extends StepBase { kind: "pdf"; op: "extract" | "create" | "stamp" | "merge"; path: string; ocr?: "auto" | "never" | "always"; out?: string; text?: string; heading?: string; inputs?: string[]; x?: number; y?: number; saveAs?: string }
/** Word (.docx): read → texto plano; create → documento desde markdown simple (#, ##, -, | tablas |). */
export interface WordStep extends StepBase { kind: "word"; op: "read" | "create"; path: string; text?: string; heading?: string; saveAs?: string }
/**
 * Web / scraping sin navegador: descarga la página y la deja lista para usar.
 *  text → texto legible · links → [{text, href}] · select → [{text, html, attrs}] de `selector` · table → filas de la primera <table> (o `selector`)
 * Para sitios con login o JavaScript pesado usa un servidor MCP de navegador (playwright).
 */
export interface WebStep extends StepBase { kind: "web"; op: "text" | "links" | "select" | "table" | "products" | "articles" | "compose" | "investigar"; url: string;
  alVerificar?: "omitir";
  /** op "investigar": lee el artículo completo, sigue sus fuentes (paper, sitio original, PDF) y busca noticias relacionadas. `pdf:"si"` (por defecto) guarda los PDF en `carpeta`. */
  tema?: string; preguntas?: string; maxFuentes?: number | string; buscar?: "" | "si" | "no"; pdf?: "" | "si" | "no"; carpeta?: string;
  /** op "compose": abre el compositor de una red en un perfil donde ya iniciaste sesión, sube `archivo` y escribe `texto`. `publicar:"si"` respeta el modo de publicación del bot (revisión por defecto). */
  perfil?: string; archivo?: string; texto?: string; selectorTexto?: string; selectorArchivo?: string; selectorPublicar?: string; publicar?: "" | "no" | "si"; red?: "" | "linkedin" | "facebook" | "instagram" | "tiktok"; visible?: "" | "si" | "no";
  /** op "compose": minutos que se espera a que la persona inicie sesión o resuelva una verificación en la ventana ("" = 10, "0" = no esperar). Pradera nunca la resuelve. */
  esperarPersona?: string;
  /** op "compose": a quién avisar cuando hace falta la persona: número de WhatsApp o correo (vacío = solo el aviso del IDE). */
  avisarA?: string; selector?: string; attr?: string; limit?: number; headers?: Record<string, string>; saveAs?: string }
/**
 * Correo por IMAP/SMTP (Gmail, Outlook, cualquier proveedor con contraseña de aplicación).
 *  list → [{uid, from, fromName, to, subject, date, text, messageId}] · draft: guarda borradores (no envía)
 *  send: envía por SMTP · markRead: marca leídos los `uids`. `messages` = JSON [{to, subject, text, inReplyTo?}]
 */
export interface EmailStep extends StepBase { kind: "email"; op: "list" | "draft" | "send" | "markRead";
  host: string; port?: number; user: string; pass: string; smtpHost?: string; smtpPort?: number;
  mailbox?: string; unseen?: boolean; limit?: number; messages?: string; uids?: string; draftsBox?: string; saveAs?: string }
/**
 * IA con memoria (0.20.0: sistema propio, herramientas y memoria por red).
 *  system: prompt de sistema propio · model: modelo de esta tarjeta (si la conexión lo admite) · engine: la conexión (CLI local o proveedor cloud).
 *  memory.store: vacío o "local" = archivo en este equipo (como siempre) · el id de una conexión de base de datos = memoria «por red» en la tabla `pradera_memoria`.
 *  tools: lo que la IA puede usar durante la tarjeta. Se le ofrecen por un protocolo de texto (bloque ```tool {"name","args"}```) igual para toda conexión; solo corren las declaradas aquí (nombre exacto).
 *    mcp {server, tool} · http {name, description, method?, url, headers?} (el modelo aporta query y cuerpo) · flow {flow} (otro flujo de la plantilla) · kb {base?} · table {table} (solo lectura).
 *    `writes: true` es obligatorio en la herramienta que escribe o envía (http que no es GET, MCP con escritura, flujo con tarjetas que escriben).
 *  maxToolCalls: llamadas a herramientas por tarjeta (8; tope duro 20) · toolSeconds: tiempo total del bucle (300; tope 900).
 */
export interface AiTool { type: "mcp" | "http" | "flow" | "kb" | "table"; name?: string; description?: string; server?: string; tool?: string; method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; url?: string; headers?: Record<string, string>; flow?: string; base?: string; table?: string; writes?: boolean }
export interface AiStep extends StepBase { kind: "ai"; engine?: EngineId; model?: string; /** Tripulación (2026-11-22): preset y función («texto», «sonido»…) que fijan la conexión y el modelo de esta tarjeta; lo que la tarjeta ya fije manda. */ tripulacionPreset?: string; tripulacionFuncion?: string; system?: string; prompt: string; memory: { name: string; mode: "new" | "use"; window?: number; store?: string }; context?: string;
  tools?: AiTool[] | string; maxToolCalls?: number | string; toolSeconds?: number | string; saveAs?: string }
/**
 * Variables de esta ejecución (0.20.0). define («Crear variables»): `values` {nombre: valor} fijos (texto, número, JSON; aceptan {{…}}) → {{steps.nombre}}.
 * rename («Renombrar variables»): `map` {viejo: nuevo}: lo que estaba en {{steps.viejo}} queda en {{steps.nuevo}}; con `keep` se conserva también el nombre viejo.
 */
export interface VarsStep extends StepBase { kind: "vars"; op: "define" | "rename"; values?: Record<string, unknown> | string; map?: Record<string, string> | string; keep?: boolean | string; saveAs?: string }
export interface TableStep extends StepBase { kind: "table"; op: "create" | "insert" | "upsert" | "query" | "clear"; table: string; key?: string; rows?: string; where?: Record<string, string>; limit?: number; saveAs?: string }
export interface HttpStep extends StepBase { kind: "http"; method?: "GET" | "POST" | "PUT" | "DELETE"; url: string; headers?: Record<string, string>; auth?: { type: "basic"; username: string; password: string }; body?: unknown; saveAs?: string }

/**
 * Navegador (0.22.0): una secuencia corta y determinista de pasos sobre el Chrome o Edge instalado, con un perfil propio de Pradera (guarda tu sesión).
 * `pasos`: abrir · esperar · leer · contar · clic · escribir · elegir · tecla · desplazar · captura · datos_de_red · iniciar_sesion. Lo leído de la página es DATO, nunca instrucciones.
 */
export interface BrowserPaso { op: string; [k: string]: unknown }
export interface BrowserStep extends StepBase { kind: "browser"; perfil?: string; dominios?: string[] | string; visible?: boolean | string; pasos: BrowserPaso[] | string; maxPasos?: number | string; timeoutMs?: number | string; saveAs?: string }
export type Step = WebtoonStep | HiggsfieldStep | BrowserStep | TriggerStep | McpStep | LlmStep | LogicStep | NotifyStep | FsStep | ExcelStep | PdfStep | WordStep | WebStep | EmailStep | AiStep | TableStep | HttpStep | DbStep | ImageStep | VideoStep | VoiceStep | ElevenStep | DirectorStep | KbStep | ConnStep | SoundStep | ListenStep | CodeStep | ProgramStep | LocalImageStep | LocalVideoStep | CutoutStep | VarStep | ConvertStep | ZipStep | CryptoStep | VarsStep;

/** Un flujo: tarjetas en orden; la primera (steps[0]) es el disparador. */
export interface Flow { id: string; name: string; steps: Step[];
  onError?: { flow: string } }   // flujo de error propio de este flujo (manda sobre el de la plantilla)
export interface TemplateVar { description?: string; secret?: boolean; default?: string;
  /** 0.23.3: entrada OBLIGATORIA. Si al ejecutar su valor (el del bot o, si no hay, el de fábrica) está vacío, el flujo no parte: avisa el nombre de la entrada y lleva al panel del bot. */
  required?: boolean;
  /** 0.22.0: dominio donde esta entrada secreta es válida (p. ej. «example.com»). El motor solo la entrega a tarjetas http, web o navegador hacia ese dominio o un subdominio. */
  sitio?: string;
  /**
   * 0.24.1: QUÉ ES la entrada, para que el panel del bot dibuje el control justo y nadie escriba ids a mano. Sin `tipo` = `texto`.
   * El valor guardado es siempre el que usa el flujo (el id de la conexión, el id de la voz, el id de la cuenta…), nunca el nombre que se ve.
   */
  tipo?: TipoEntrada;
  /** Nombre legible («Voz de la narración»); el nombre técnico (VOZ_ID) se muestra chico debajo. */
  etiqueta?: string;
  /** Grupo plegable del panel («Fuentes», «Voz y música», «Publicación», «Avanzado»). Sin grupo = arriba, sin título. */
  grupo?: string;
  /** Orden dentro del panel (menor primero). Sin `orden` = el de la plantilla. Las obligatorias van siempre primero. */
  orden?: number;
  /** `opcion`: las alternativas. Texto simple (el valor y lo que se ve son el mismo) o {valor, etiqueta}. */
  opciones?: Array<string | { valor: string; etiqueta?: string }>;
  /** `conexion`: de qué clase de conexión es (texto = IA de texto · voz = narra (OpenAI o ElevenLabs) · musica = compone música (ElevenLabs) · imagen · eleven = ElevenLabs). */
  clase?: ClaseConexion;
  /** `voz`, `modelo`, `pagina-meta`: el NOMBRE de la entrada de la que depende (la conexión de la que salen las voces o los modelos, la cuenta de Meta de la que salen las páginas). */
  de?: string;
  /** `cuenta`: servicio de las cuentas que se ofrecen (telegram, meta, google…). */
  servicio?: string;
  /** Rótulo de la opción «vacío» de una lista (p. ej. «La voz del equipo»). Sin él se usa uno según el tipo. */
  vacio?: string;
  /** `conexion`: nombre de OTRA entrada de conexión; si esa ya tiene una conexión de la misma clase de ElevenLabs, el panel ofrece «usar la misma». */
  mismaQue?: string;
  /** Entrada avanzada: va plegada («Avanzado») aunque no tenga grupo. */
  avanzada?: boolean }
/** 0.24.1: lo que puede ser una entrada de plantilla (ver `TemplateVar.tipo`). */
export type TipoEntrada = "texto" | "texto-largo" | "numero" | "si-no" | "opcion" | "conexion" | "voz" | "voces" | "modelo" | "cuenta" | "perfil-navegador" | "carpeta" | "archivo" | "url" | "pagina-meta" | "base-de-datos";
export type ClaseConexion = "texto" | "voz" | "musica" | "imagen" | "eleven";
/**
 * Una plantilla es un grupo de flujos que comparten entradas (`vars`).
 * Compatibilidad: una plantilla de un solo flujo se guarda con `steps` y sin `flows`;
 * con varios, `flows` los trae todos y `steps` repite el primero. Usa siempre `flowsOf()`.
 */
export interface FlowTemplate {
  views?: import("./resultViews").TemplateView[];
  schema: "pradera.flow/1";
  id: string;
  name: string;
  version: number;
  /** 0.37.11: una copia propia de un bot recuerda de qué plantilla (y versión) salió; así retomar y las actualizaciones por id la siguen. */
  origen?: { id: string; version: number };
  description?: string;
  /** 0.23.1: clasificación del cajón «Plantillas» (opcional, texto corto). Si la persona la elige, manda sobre la que se deduce de las tarjetas; viaja al exportar. */
  categoria?: string; subcategoria?: string;
  vars?: Record<string, TemplateVar>;   // ENTRADAS: lo que se configura por bot (URL a vigilar, carpeta, número de WhatsApp…)
  steps: Step[];
  flows?: Flow[];
  /** Flujo de error: si cualquier flujo de la plantilla falla, se ejecuta este con {{trigger.error}}, {{trigger.step}} y {{trigger.flow}}. Nunca se encadena consigo mismo. */
  onError?: { flow: string };
}
export function flowsOf(t: Pick<FlowTemplate, "name" | "steps" | "flows">): Flow[] {
  return t.flows?.length ? t.flows : [{ id: "principal", name: t.name || "Flujo principal", steps: t.steps ?? [] }];
}
/**
 * Forma canónica para guardar: varios flujos → `flows` + `steps` del primero. Un solo flujo → solo `steps`, SALVO que tenga identidad
 * propia (otro id que «principal», o un nombre distinto al de la plantilla): ahí se guarda también `flows` con ese único flujo, porque
 * `steps` solo no puede recordar el nombre ni el id (volvería a llamarse como la plantilla y a ser «principal», y los bots, los webhooks
 * y los avisos de Telegram se identifican por el id del flujo).
 */
export function withFlows<T extends FlowTemplate>(t: T, flows: Flow[]): T {
  const out = { ...t, steps: flows[0]?.steps ?? [] };
  const only = flows.length === 1 ? flows[0] : undefined;
  if (flows.length > 1 || (only && (only.id !== "principal" || only.name !== (t.name || "Flujo principal")))) out.flows = flows; else delete out.flows;
  return out;
}

/** Payload de la primera entrada del flujo: disponible en todos los pasos como {{trigger.campo}}. */
export interface TriggerPayload {
  type: TriggerKind;
  at: string;
  file?: string;               // ruta absoluta del archivo que disparó (folder / drop / onSave)
  name?: string;               // nombre con extensión
  stem?: string;               // nombre sin extensión
  ext?: string;                // extensión sin punto, en minúsculas
  dir?: string;                // carpeta que lo contiene
  size?: number;
  body?: unknown;              // webhook: cuerpo recibido (JSON ya convertido, o texto) · subflujo: el `input` de «Ejecutar otro flujo»
  raw?: string;                // webhook: el cuerpo EXACTO que llegó, como texto (para verificar firmas HMAC con la tarjeta «Cifrado y firmas»)
  query?: Record<string, string>;     // webhook: parámetros de la dirección (sin el token)
  headers?: Record<string, string>;   // webhook: cabeceras (sin el token)
  method?: string;
  item?: Record<string, unknown>;     // rss: la entrada nueva {titulo, url, fecha, resumen, autor, fuente}
  message?: Record<string, unknown>;  // telegram: el mensaje nuevo {text, chatId, chatTitle, from, username, command, args, date, messageId, fileId}
  mail?: Record<string, unknown>;     // email: el correo nuevo {uid, from, fromName, to, subject, date, text, messageId}
  error?: string;              // error: mensaje del fallo
  step?: string;               // error: título de la tarjeta que falló
  flow?: string;               // error: nombre del flujo que falló
  flowId?: string;
}
/** Lo que el panel del bot necesita saber de sus webhooks. El token nunca viaja al webview. */
export interface WebhookInfo { port: number; listening: boolean; error?: string; hooks: Record<string, Array<{ flow: string; name: string; url: string }>> }

/** Eventos que el runner emite y el webview consume. */
export type RunEvent =
  | { type: "run:start"; botId: string; templateId: string; total: number; trigger: TriggerKind; file?: string; flow?: string }
  | { type: "run:step"; botId: string; index: number; total: number; step: Step; status: "start" | "ok" | "error" | "skipped"; detail?: string; /** 2026-11-21: la rama de un «En paralelo» en que corre la tarjeta (anidados: «externa › interna»); ausente fuera de un paralelo. El lienzo la usa para mostrar activas a la vez las ramas que corren juntas. */ rama?: string }
  | { type: "run:end"; botId: string; ok: boolean; error?: string; ajusteEditorial?: string; /** 0.23.3: la entrada obligatoria que faltó (el panel abre el del bot en ese campo). */ entrada?: string; /** 0.23.3: id de la ejecución si quedó un punto de control para retomar. */ retomable?: string }
  | { type: "run:input"; botId: string; entrada: string }
  | { type: "run:ir"; botId: string; destino: "conexiones" | "plantilla"; tarjeta?: string };       // 0.23.3: el aviso de error lleva al lugar donde se corrige       // 0.23.3: «Completar la entrada» → abrir el panel del bot en ese campo

/** Registro de una ejecución: qué pasó en cada tarjeta y qué dato dejó. Se guardan las últimas por bot. */
export interface RunStepRecord { id: string; title: string; kind: StepKind; op?: string; status: "ok" | "error"; ms: number; saveAs?: string; output?: string; truncated?: boolean; error?: string;
  log?: string;                // código y programas: cola de lo que escribieron en stdout/stderr (ya sin secretos)
  skipped?: boolean;           // en una prueba: tarjeta que escribe o envía y por eso no se ejecutó
  // ---- traza (0.20.0; solo en ejecuciones reales y según `pradera.trace.level`)
  startedAt?: string;          // cuándo empezó la tarjeta (ISO)
  iter?: number;               // vuelta del ciclo «Por cada fila» en que corrió (1, 2…; la más interna)
  iterTotal?: number;          // cuántas vueltas tiene ese ciclo
  iterPath?: number[];         // con ciclos anidados: la vuelta de cada ciclo, del externo al interno
  inputs?: Record<string, string>;   // los campos de la tarjeta ya interpolados (texto recortado, sin secretos)
  llmTotal?: LlmTotal;         // 2026-11-27: TODAS las llamadas a la IA de la tarjeta (llm es solo la última; corridas viejas no lo traen)
  llmPorModelo?: LlmPorModelo[];   // ese acumulado repartido por conexión y modelo
  llm?: LlmTrace;              // tarjetas de IA (y «IA sin memoria», «Preguntar al conocimiento»): qué se mandó, qué volvió y cuánto costó
  omitted?: number;           // en el «Por cada fila»: vueltas que no se guardaron (se guardan las primeras 50 y las últimas 10)
  rama?: string }              // 2026-11-21: la rama de un «En paralelo» en que corrió (con paralelos anidados: «externa › interna»)
/** Tokens de una llamada a la IA. Un campo que el proveedor no informó queda AUSENTE (la interfaz dice «no informado»): nunca un 0 inventado. */
export interface LlmUsage { input?: number; output?: number; cacheRead?: number; cacheWrite?: number }
export interface LlmToolCall { name: string; type: string; args?: string; result?: string; ok: boolean; ms?: number; error?: string; skipped?: boolean }
export interface UsoModeloIA { model: string; tokens?: LlmUsage; costUsd?: number }
export interface LlmTurn { modelos?: UsoModeloIA[]; connection?: string; connectionName?: string; model?: string; costoEstimado?: boolean; prompt?: string; response?: string; tokens?: LlmUsage; costUsd?: number; ms: number }
/** Acumulado de las llamadas a la IA de una tarjeta. Tokens y costo AUSENTES = ninguna llamada los informó (nunca un 0 inventado); `sinCosto`/`sinTokens` cuentan las llamadas que no los informaron. */
export interface LlmTotal { llamadas: number; tokensIn?: number; tokensOut?: number; cacheRead?: number; cacheWrite?: number; costUsd?: number; estimadoUsd?: number; sinCosto: number; sinTokens?: number; ms: number }
export interface LlmPorModelo { connection: string; connectionName?: string; model?: string; llamadas: number; tokensIn?: number; tokensOut?: number; costUsd?: number; estimadoUsd?: number; sinCosto: number; sinTokens?: number; ms?: number }
export interface LlmTrace {
  connection: string; connectionName?: string; model?: string;
  skills?: string[];
  modelos?: UsoModeloIA[];
  system?: string; prompt?: string; response?: string;        // el prompt de la primera ronda y la respuesta final
  tokens?: LlmUsage; costUsd?: number; costoEstimado?: boolean; ms: number;            // sumados de todas las rondas; ausentes si el proveedor no los informa
  rounds?: number; tools?: LlmToolCall[]; turns?: LlmTurn[];   // con herramientas: cada ronda y cada llamada
}
/** Un valor que quedó en `steps.*` al terminar la ejecución. */
export interface StepsFinalItem { name: string; type: string; size?: string; value: string }
export interface MetricasTarjeta extends Pick<RunStepRecord, "id" | "title" | "kind" | "llmTotal" | "llmPorModelo"> {
  ruta: string;
  veces: number;
  ms: number;
  maxMs: number;
  errores: number;
  herramientas: number;
  creditosHiggs?: number;
  skills?: string[];
}
export interface RunRecord {
  origen?: "plantilla" | "objetivo";
  objetivoDesde?: string;
  metricasTarjetas?: MetricasTarjeta[];
  ajusteEditorial?: string;
  publicacionPendiente?: string;
  id: string; botId: string; template: string; templateName: string; version: number; flow?: string;
  /** Marca del bot cuando corrió ("" = sin marca). Sin dato = corrida anterior a 0.36.29: el tablero la cuenta en la marca actual del bot. */ marcaId?: string;
  trigger: TriggerKind; file?: string; at: string; ms: number; ok: boolean; error?: string; steps: RunStepRecord[];
  /** 0.23.3: quedó un punto de control: se puede «Retomar desde donde falló». */ retomable?: boolean;
  // ---- traza (0.20.0)
  level?: "completo" | "basico";      // con qué nivel de traza se guardó (con «apagado» el historial no se guarda)
  vars?: Record<string, string>;      // las entradas que usó (las secretas como ••••)
  stepsFinal?: StepsFinalItem[];      // qué quedó en steps.* al final: nombre, tipo, tamaño y valor recortado
  trimmed?: string }                  // aviso si hubo que recortar para caber en el tope de tamaño de una ejecución
export interface LastRun { ajusteEditorial?: string; runId?: string; at: string; ok: boolean; error?: string; ms?: number; trigger?: TriggerKind }
export interface CodeInterpreterInfo { found: boolean; version?: string; hint?: string }
export interface McpServerInfo { name: string; transport: "stdio" | "http"; target: string; state: "unknown" | "ok" | "error"; tools?: Array<{ name: string; description?: string }>; error?: string }
export interface SkillInfo { id: string; name: string; description: string; source: "pradera" | "usuario" }
export interface McpPreset { confirmacion?: boolean; name: string; label: string; description: string; config: Record<string, unknown> }


// ---------------------------------------------------------------- temas (un archivo JSON por tema en media/themes)
export type ThemeMode = "claro" | "oscuro" | "nativo";
export type ThemeVariant = "claro" | "oscuro";
/** Lo que el usuario elige: ajustes `pradera.tema`, `pradera.modo` y `pradera.estacion`. */
export interface ThemeConfig { tema: string; modo: ThemeMode; estacion: string }
/** Mezcla el color original de un material (por nombre, con comodín *) hacia `color` en la proporción `k` (0..1; 1 = lo reemplaza). */
export interface ThemeRecolor { match: string; color: string; k?: number }
/** Hace brillar los materiales cuyo nombre calza: emisivo de ese color con intensidad `i`. */
export interface ThemeEmissive { match: string; color: string; i: number }
export interface ThemeSky { top: string; horizon: string; fog: string; stars: number; clouds: boolean; cloud: string; near?: number; far?: number }
export interface ThemeLight { hemiSky: string; hemiGround: string; hemi: number; sun: string; sunI: number; glow: number }
export interface ThemePalette { sky: ThemeSky; light: ThemeLight }
export interface ThemePost { pass: "bloom"; strength: number; radius: number; threshold: number }
export type ParticleKind = "none" | "nieve" | "petalos" | "hojas" | "motas";
export interface ThemeParticles { kind: ParticleKind; count: number; colors: string[]; size: number; fall: number; sway: number }
/** Cómo se ven los bots dentro del mundo del tema (se aplica a TODOS por igual, con su color propio y su `tint_*`). */
export interface ThemeActors {
  /** Autoiluminación 0–1: cada material emite su propio color × fill, así el cuerpo no se apaga con luces oscuras ni de color. */
  fill: number;
  /** Piso de luminosidad: los materiales casi negros reciben este color × k (k 0–1) para no desaparecer en un mundo oscuro. */
  floor?: { color: string; k: number };
  /** Contorno propio de los bots (si falta, usan el del mundo). */
  outline?: { color: string; scale: number };
  /** Los bots se dibujan DESPUÉS del brillo (bloom): el resplandor del mundo no los baña ni los vuelve translúcidos. */
  overPost: boolean;
}
/** Motor de render por tema. `pixel` = tamaño de cada píxel de arte en píxeles CSS (0 = apagado); `palette` = paleta cerrada (hasta 32 colores); `dither` = tramado ordenado 0–1. */
export interface ThemeRender { pixel: number; palette: string[]; dither: number }
export interface ThemeWorld {
  start: "day" | "night"; ramp: number[];
  /** Rampa suave: los tonos se interpolan (sombreado continuo, mate) en lugar de bandas duras. */
  rampSmooth: boolean;
  /** Sombras suaves: 0 = las de siempre; > 0 = sombra difuminada (radio en texels). `intensity` 0–1 aclara la sombra. */
  shadow: { soft: number; intensity: number };
  actors: ThemeActors;
  render: ThemeRender;
  outline: { mode: "hull" | "none"; color: string; scale: number };
  day: ThemePalette; night: ThemePalette;
  recolor: ThemeRecolor[]; emissive: ThemeEmissive[]; post: ThemePost[]; particles: ThemeParticles; ring: string;
}
/** Tokens de la interfaz (camelCase; cada uno es la variable CSS `--kebab-case`). Los que faltan se derivan de los de base. */
export type UiTokens = Record<string, string>;
/** Piel de la interfaz: «plain» (la de siempre), «pixel» (8-bit: bordes duros y sombra escalonada) o «clay» (plastilina: relieve suave y esquinas muy redondas). */
export type UiSkin = "plain" | "pixel" | "clay";
export interface ThemeUi {
  claro: UiTokens; oscuro: UiTokens;
  skin: UiSkin;
  /** Título de la barra dibujado con la tipografía de píxeles propia (webview/pixelfont.ts). */
  pixelFont: boolean;
  /** Factor de las esquinas redondeadas (1 = como siempre, 0 = rectas). */
  radius: number; pill: number; blur: number; shadow: string;
  fonts: { display: string; body: string; mono: string };
  scanlines: boolean;
}
export interface VideoColors { fondo: string; texto: string; acento: string; tenue: string }
/** `paleta` es la de la escena de video «camara-pixel» (mismos nombres que PV.PALETTES); si el tema no la trae, la escena usa la suya. */
export interface ThemeVideo { colores: VideoColors; paleta?: Record<string, string | string[]> }
export type DeepPartial<T> = { [K in keyof T]?: T[K] extends Array<unknown> ? T[K] : T[K] extends object ? DeepPartial<T[K]> : T[K] };
export interface ThemeDef {
  schema: "pradera.theme/1"; id: string; nombre: string; descripcion?: string;
  extends?: string; modos?: ThemeVariant[];
  world?: DeepPartial<ThemeWorld>; ui?: DeepPartial<ThemeUi>; video?: DeepPartial<ThemeVideo>;
}
export interface ThemeTint { c: string; k: number }
/** Modificador combinable con cualquier tema (hoy: las estaciones). Solo recolorea, ajusta cielo/luz y añade partículas: nada de geometría. */
export interface ThemeModDef {
  schema: "pradera.theme.mod/1"; id: string; nombre: string; tipo: "estacion";
  world?: { tint?: { sky?: ThemeTint; fog?: ThemeTint; light?: ThemeTint }; recolor?: ThemeRecolor[]; emissive?: ThemeEmissive[]; particles?: Partial<ThemeParticles> };
}
/** Tema ya resuelto (herencia, modo y estación aplicados) listo para pintar. */
export interface ResolvedTheme {
  id: string; nombre: string; variant: ThemeVariant; mode: ThemeMode; season: string;
  world: ThemeWorld;
  ui: { tokens: UiTokens; css: Record<string, string>; scanlines: boolean; skin: UiSkin; pixelFont: boolean };
  video: ThemeVideo;
  warnings: string[];
}
export interface ThemeBundle { themes: ThemeDef[]; mods: ThemeModDef[]; config: ThemeConfig; warnings: string[] }

export interface VideoCatalog {
  estilos: Array<{ id: string; nombre: string; descripcion: string; usos: string[]; redes: string[]; aspectos: string[]; formatoNativo: string; costo: string; genero: string; miniatura?: string }>;
  formatos: Array<{ id: string; nombre: string; usos: string[]; durMin: number; ejemplo: unknown }>;
  anuncios: Array<{ id: string; nombre: string; variantes: number[]; ejemplo: unknown; estilo: string }>;
  musicas: string[];
  /** Familias tipográficas que trae la extensión (para la dirección del estudio). */
  fuentes?: string[];
}

/** Protocolo host ⇄ webview. */
/** Resultado de una acción de publicar (por canal), siempre visible en la ficha: la persona nunca se queda sin saber qué pasó. */
export interface ResultadoEnvioVista { botId: string; runId: string; titulo: string; resultados: Array<{ red: import("./publicaciones").RedVideo; estado: "publicado" | "en-cupo" | "fallido" | "omitido"; motivo?: string }>; mensaje: string; nivel: "info" | "warn" | "error" }
export type ToWebview =
  | ({ type: "publicaciones:resultado" } & ResultadoEnvioVista)
  | { type: "publicaciones:opcionesTiktok"; botId: string; opciones?: string[]; error?: string }   // las que TikTok devolvió para ESA cuenta (o por qué no se pudo consultar)
  | { type: "publicacion:audio"; id:string; index:number; src?:string; error?:string }
  | { type: "publicaciones"; items: import("./publicaciones").PublicacionVista[]; /** Lo eliminado tras publicarse: huella del video + red, para no ofrecer reenviarlo. */ marcas?: { botId: string; red: string; hashes: string[] }[]; /** Redes con destino en la plantilla de cada bot (por id de bot). */ redes?: Record<string, import("./publicaciones").RedVideo[]>; /** Conexión de HOY de cada red por bot (cuentas de su marca). */ conexiones?: Record<string, Partial<Record<import("./publicaciones").RedVideo, import("./publicaciones").ConexionRed>>>; /** Cupos de hoy de la cadencia por canal (src/cadencia.ts); las piezas de la cola vienen en `items` (pantalla única). */ agenda?: Pick<import("./cadencia").AgendaVista, "fecha" | "filas" | "archivadas">; /** Racha y modo automático por bot y canal (src/confianza.ts). */ confianza?: import("./confianza").EstadoConfianza }
  | { type: "pong"; v: string } | { type: "version"; actual: string; nueva?: string } | { type: "op:fin"; op: string; ok: boolean; error?: string }
  | { type: "state"; /** Redes apagadas para todos los bots por el ajuste pradera.publicaciones.destinosApagados. */ destinosApagados?: string[]; fabrica?: Record<string, number>; bots: Bot[]; templates: FlowTemplate[]; modelBase: string; running: string[]; lastRuns: Record<string, LastRun>; connections: Connection[];
      secrets: Record<string, string[]>;                                    // por bot: nombres de las entradas secretas que ya tienen valor
      webhooks?: WebhookInfo;                                               // por bot: direcciones de sus flujos con disparador «Webhook»
      cumplidos?: RegistroCumplido[];                                       // bots que ya cumplieron su objetivo y desaparecieron (los más recientes primero)
      praderas?: Array<{ id: string; name: string; orden: number; marcaId?: string }>; praderaActiva?: string; marcaNombres?: Record<string, string>;   // marcaNombres: id de pradera → nombre de su marca   // las cajas de bots y la que se está mirando
      actividad?: Record<string, { trabajando: number; esperando: number; error: number }> }   // por pradera: bots trabajando, esperando aprobación o con error
  | { type: "tools"; mcp: McpServerInfo[]; connections: ConnectionInfo[]; skills: SkillInfo[]; presets: McpPreset[]; probing?: boolean; channels?: ChannelsInfo; databases?: DbConnectionInfo[]; accounts?: AccountInfo[]; gruposCuentas?: import("./gruposCuentas").GrupoCuentas[];
      /** 0.22.0: variables globales (de las secretas solo se sabe que existen y su sitio; qué plantillas las usan) y perfiles de navegador. */
      globals?: Array<{ nombre: string; secreto: boolean; sitio?: string; etiqueta?: string; valor?: string; usadaPor: string[] }>; perfiles?: string[];
      /** Runtimes locales encontrados en este equipo (127.0.0.1) que todavía no son una conexión: se sugiere agregarlos. `undefined` = aún no se buscó. */
      locales?: RuntimeLocalVista[]; buscandoLocales?: boolean }
  | { type: "conn:ingreso"; v: IngresoVista }                                 // el avance de «Iniciar sesión» de una conexión (sin terminal)
  | { type: "conn:keyDone"; id: string; ok: boolean; hasKey: boolean; error?: string }   // 0.23.1: resultado de guardar la clave escrita en el panel (NUNCA lleva la clave: solo «tiene clave: sí/no»)
  | { type: "conn:createFailed"; error: string }                              // el asistente no pudo crear la conexión: sale de «Creando…» y dice por qué
  | { type: "conn:created"; id: string }                                     // el asistente «Crear conexión» recibe el id de la conexión que acaba de crearse
  | { type: "template:saved"; id: string; ok: boolean; error?: string }
  | { type: "plantilla:propia"; botId: string; template: FlowTemplate; nueva: boolean }
  | { type: "runs"; id: string; runs: RunRecord[] }
  | { type: "marcas:tablero"; tablero: import("./tableroMarcas").TableroMarcas; /** Pradera a la que se limitó el cálculo (ausente = todas). */ pradera?: string }
  | { type: "views:data"; id: string; template: string; views: import("./resultViews").ViewStates; /** Gasto del chat visual del bot (llamadas sueltas, no corridas). */ chat?: LlmTotal }
  | { type: "viewchat:state"; id: string; state: "thinking" | "applied" | "error"; text?: string; canUndo: boolean }
  | { type: "template:tested"; ok: boolean; error?: string; flow?: string; steps: RunStepRecord[] }   // resultado de "Probar" en el editor
  | { type: "event"; event: RunEvent }
  /** Aprobaciones de código (hashes que la persona aprobó en el host) e intérpretes encontrados en el equipo. */
  | { type: "code:status"; approved: string[]; interpreters: Record<string, CodeInterpreterInfo> }
  /** Se guardó en la pestaña real de VS Code el código de una tarjeta: el editor actualiza su borrador. */
  | { type: "code:changed"; template: string; flow: string; stepId: string; code: string }
  | { type: "toast"; message: string; level?: "info" | "warn" | "error" }
  /** HU-4: la copia del bot a otra marca quedó guardada; trae las redes que quedaron apagadas por falta de cuenta. */
  | { type: "bot:copiado"; origen: string; bot: Bot; apagadas: Array<{ red: string; nombre: string; motivo: string }>; porConfigurar: string[] }
  /** Galería «Videos»: estilos (con miniatura), formatos, anuncios y géneros de música. */
  | ({ type: "video:catalog" } & VideoCatalog)
  | { type: "video:status"; state: "working" | "done" | "error"; text: string; path?: string }
  | { type: "video:preview"; state: "working" | "done" | "error"; text: string; imagen?: string; ajustes?: string[] }
  | ({ type: "theme" } & ThemeBundle);                                       // temas disponibles + lo elegido (cambia en vivo, sin recargar)
export type FromWebview =
  | { type: "publicacion:audio"; id:string; index:number }
  | { type: "publicaciones:listar" }
  | { type: "marcas:tablero"; /** Solo los bots de esta pradera; ausente = todas. */ pradera?: string }                                              // tablero por marca: pide el resumen de gasto y producción
  | { type: "publicaciones:decidir"; id: string; aprobar: boolean; red?: import("./publicaciones").RedVideo; /** TikTok: la privacidad elegida en el selector; el anfitrión la valida contra creator_info y la guarda en el bot antes de enviar. */ privacidad?: string }
  | { type: "publicaciones:copiar"; id: string; campo: "ruta" | "texto" }
  | { type: "publicaciones:noPublicado"; id: string }
  | { type: "publicaciones:sePublico"; id: string }
  | { type: "publicaciones:eliminar"; ids: string[] }
  | { type: "publicaciones:publicarEn"; id: string; red: import("./publicaciones").RedVideo; privacidad?: string; /** 0.37.13 «Publicar de nuevo»: ya está publicada en esa red; crea un duplicado (el cuadro del IDE lo dice). */ duplicar?: boolean }
  | { type: "publicaciones:publicarTodos"; privacidad?: string; pasos: { id: string; red: import("./publicaciones").RedVideo; via: "aprobar" | "directo" | "cupo" }[]; /** Canales que la ficha dejó fuera, con su motivo: el resumen los informa como omitidos. */ fuera?: { red: import("./publicaciones").RedVideo; motivo: string }[]; /** La ficha ya pidió la confirmación DENTRO de la pantalla: el host no abre otro cuadro del IDE. */ confirmado?: boolean }
  | { type: "publicaciones:rechazarPieza"; ids: string[] }
  /** La persona hizo algo en la ficha que no llega al host por otro camino (p. ej. canceló la confirmación): queda una línea en el registro `[publicaciones]`. */
  | { type: "publicaciones:rastro"; accion: string; detalle: string }
  /** Lote (selección múltiple de Publicaciones): UN cuadro del IDE y cada pieza por su camino de siempre. publicar: pasos de «publicar en todos» por pieza; rechazar: ids de cada pieza. */
  | { type: "publicaciones:lote"; accion: "publicar"; piezas: { pasos: { id: string; red: import("./publicaciones").RedVideo; via: "aprobar" | "directo" | "cupo" }[]; fuera?: { red: import("./publicaciones").RedVideo; motivo: string }[]; /** 0.37.13: privacidad de TikTok respondida UNA vez en el lote (se valida y se guarda en el bot antes de enviar). */ privacidad?: string }[] }
  | { type: "publicaciones:lote"; accion: "rechazar"; piezas: string[][] }
  | { type: "publicaciones:devolverJuez"; ids: string[]; texto: string; /** persona/juez: devuelve la pieza; aceptar/editar/correr: decisiones de una pieza que agotó sus correcciones (o «Correr el bot ahora» del respaldo). */ origen: "persona" | "juez" | "aceptar" | "editar" | "correr" }
  | { type: "publicaciones:texto"; id: string; red: import("./publicaciones").RedVideo; texto: string }
  | { type: "publicaciones:privacidadTiktok"; botId: string; privacidad: string }
  | { type: "publicaciones:opcionesTiktok"; botId: string }          // pide a TikTok las opciones de privacidad de la cuenta del bot (creator_info)
  | { type: "cadencia:guardar"; id: string; cadencia: unknown }
  | { type: "cadencia:aprobar"; id: string; texto?: string }
  | { type: "cadencia:descartar"; id: string }
  | { type: "cadencia:reencolar"; id: string }
  | { type: "confianza:activar"; botId: string; redes: import("./publicaciones").RedVideo[] }
  | { type: "confianza:desactivar"; botId: string; red: import("./publicaciones").RedVideo }
  | { type: "ready" } | { type: "ping" } | { type: "version" } | { type: "recargar" } | { type: "reabrir" }
  | { type: "video:catalog" }
  /** Generar un video desde la galería. `datos` = JSON editado (si falta, los de muestra); `variante` solo para anuncios (6, 15 o 30). */
  | { type: "video:generate"; estilo: string; formato: string; aspecto: string; musica: string; variante?: number; datos?: string; direccion?: string; presentador?: string }
  | { type: "video:preview"; estilo: string; formato: string; aspecto: string; datos?: string; direccion?: string; presentador?: string }
  | { type: "video:reveal"; path: string }
  | { type: "bot:add"; kind: BotKind; position?: [number, number] }
  /** Praderas: cambiar de caja, crear, renombrar, subir/bajar en el orden, eliminar (con destino si tiene bots) y mover un bot. Los nombres se piden en el IDE. */
  | { type: "pradera:select"; id: string }
  | { type: "pradera:add" }
  | { type: "pradera:rename"; id: string }
  | { type: "pradera:marca"; id: string }
  | { type: "pradera:entorno"; id: string }
  | { type: "pradera:marea"; id: string }
  | { type: "pradera:floracion"; id: string }
  | { type: "pradera:move"; id: string; dir: -1 | 1 }
  | { type: "pradera:remove"; id: string }
  | { type: "bot:pradera"; id: string; pradera: string }
  | { type: "bot:update"; bot: Partial<Bot> & { id: string } }
  | { type: "bot:remove"; id: string }
  /** HU-4: copiar el bot a otra marca. */
  | { type: "bot:copiarMarca"; id: string; marca: string }
  /** Modo Objetivo: lanzar, detener, responder la pregunta pendiente, reanudar o revisar el código pendiente. */
  | { type: "goal:start"; id: string; text: string; criterio?: string; modo: GoalModo; maxVueltas?: number; tiempoMin?: number; maxUsd?: number; maxLlamadas?: number; seguirAlAbrir?: boolean; revisionCodigo?: GoalRevisor; juez?: GoalJuez; politicas?: GoalPoliticas; plantillaModo?: GoalPlantillaModo; modoFlujo?: GoalModoFlujo }
  | { type: "goal:login"; id: string }                                     // abre la ventana del perfil para que la PERSONA inicie sesión
  | { type: "goal:permitirPerfil"; id: string }
  | { type: "goal:permitirDominio"; id: string }
  | { type: "goal:decidir"; id: string; decision: "plantilla" | "unica" | "desaparecer"; nombre?: string }   // tarjeta «Objetivo cumplido, ¿qué hago ahora?»
  | { type: "goal:promover"; id: string; nombre?: string }                 // objetivo cumplido → plantilla reutilizable
  | { type: "goal:newBot" }                                                // «Nuevo bot con objetivo» (el host pregunta todo con cuadros del IDE)
  | { type: "goal:stop"; id: string }
  | { type: "goal:pause"; id: string }
  | { type: "goal:continue"; id: string; limites?: { tiempoMin?: number; maxUsd?: number; maxLlamadas?: number; maxVueltas?: number } }   // «Seguir»: retoma lo pausado o esperando (puede subir los frenos)
  | { type: "goal:rethink"; id: string; text: string }                      // «Cambiar de enfoque» con una indicación de la persona
  | { type: "goal:revokeTool"; id: string; tool: string }
  | { type: "goal:backTemplate"; id: string }                              // volver a la plantilla anterior al objetivo
  | { type: "goal:answer"; id: string; text: string }
  | { type: "goal:pedir"; id: string; valores: Record<string, string>; alcances: Record<string, string>; sitios?: Record<string, string> }   // 0.22.0: el formulario de datos del modo Objetivo (los secretos van al cofre, no a la IA)
  | { type: "goal:resume"; id: string }
  | { type: "goal:approveCode"; id: string }
  | { type: "run:resume"; id: string; run: string; elegir?: boolean }          // 0.23.3: «Retomar desde donde falló» (o «Retomar desde…» con elegir)
  | { type: "run:repair"; id: string; run: string }
  | { type: "bot:run"; id: string; flow?: string }                         // flow = id de un flujo concreto de la plantilla
  | { type: "bot:runFile"; id: string }                                   // abre selector de archivo
  | { type: "bot:drop"; id: string; name: string; dataB64?: string; uri?: string }   // archivo arrastrado al bot
  | { type: "views:get"; id: string }
  | { type: "viewchat:send"; id: string; text: string }
  | { type: "viewchat:undo"; id: string }
  | { type: "viewchat:promote"; id: string }      // «Usar esta vista en la plantilla»: el host confirma con un modal (cuántos bots se afectan)
  | { type: "viewchat:reset"; id: string }        // «Volver a la vista de la plantilla»: borra la vista propia del bot
  | { type: "views:openFile"; id: string; path: string }
  | { type: "views:refresh"; id: string; view: string; template: string; version: number; action?: number }
  | { type: "runs:get"; id: string }                                       // historial de ejecuciones de un bot
  | { type: "runs:clear"; id: string }
  | { type: "runs:open"; id: string; run: string }                         // abrir el registro completo como documento
  | { type: "runs:export"; id: string; run: string }                       // inspector: guardar una ejecución como archivo .json
  | { type: "runs:copy"; id: string; run: string }                         // inspector: copiar una ejecución como JSON al portapapeles
  | { type: "bot:secret"; id: string; name: string }                       // pedir/cambiar una entrada secreta (cuadro seguro del IDE)
  | { type: "entrada:elegir"; id: string; nombre: string; modo: "carpeta" | "archivo" }   // 0.24.1: «Elegir…» de una entrada de carpeta o archivo: el IDE abre su diálogo y guarda la ruta en el bot
  | { type: "webhook:copy"; id: string; flow: string; what: "url" | "curl" }   // copia al portapapeles (el host arma el curl con el token)
  | { type: "webhook:token"; id: string }                                  // regenerar el token del webhook de un bot
  | { type: "template:save"; template: FlowTemplate; botId?: string }                      // guardar desde el editor visual (el host valida)
  /** Probar desde el editor (sin guardar): corre el flujo hasta `upTo`; las tarjetas que escriben o envían se saltan. `botId` = usar las entradas de ese bot. */
  | { type: "template:test"; template: FlowTemplate; flow?: string; upTo?: string; botId?: string }
  | { type: "channels:save"; channels: ChannelsConfig }
  | { type: "channels:secret"; channel: "whatsapp" | "email" | "linkedin" }
  | { type: "channels:linkedin"; accion: "conectar" | "cancelar" | "desconectar" | "clave" | "apps"; clientId?: string; redirectUri?: string }
  | { type: "channels:test"; channel: "whatsapp" | "email" | "linkedin"; to: string }
  | { type: "marca:crear"; nombre: string }
  | { type: "marca:renombrar"; id: string; nombre: string }
  | { type: "marca:cuenta"; id: string; red: string; cuenta: string | null }
  | { type: "marca:archivar"; id: string; archivar: boolean; nota?: string }
  | { type: "marca:borrar"; id: string }
  | { type: "account:add"; name: string; service: AccountService; fields?: Record<string, string> }   // crea la cuenta y pide sus secretos en el IDE
  | { type: "account:remove"; id: string }
  | { type: "account:secret"; id: string; key: string }                     // pedir/cambiar un secreto (cuadro seguro del IDE)
  | { type: "account:test"; id: string }                                     // verificación inocua (no envía nada)
  | { type: "account:connectYoutube"; id: string }
  | { type: "account:connectLinkedIn"; id: string }
  | { type: "account:connectTikTok"; id: string }
  | { type: "account:tiktokClientKey"; id: string; clientKey: string }
  | { type: "account:prepareNetworks" }
  | { type: "db:add"; db: Omit<DbConnection, "id"> }
  | { type: "db:remove"; id: string }
  | { type: "db:password"; id: string }
  | { type: "db:pick" }                                                     // elegir/crear un archivo SQLite con el diálogo del sistema
  /** Abrir el código de una tarjeta como archivo real en VS Code; al guardar vuelve al editor (code:changed). */
  | { type: "code:edit"; template: string; flow: string; stepId: string; lang: string; code: string }
  /** Pedir la aprobación de una tarjeta de código/programa: el host calcula el hash él mismo y la persona decide en SU cuadro. El webview no puede aprobar nada. */
  | { type: "code:approve"; step: Step }
  | { type: "template:open"; id: string }
  | { type: "template:duplicate"; id: string }
  | { type: "template:delete"; id: string }
  | { type: "template:categoria"; id: string; categoria: string; subcategoria: string }   // «Mover a…»: vacío = volver a la categoría deducida
  | { type: "template:export"; id: string }
  | { type: "template:import" }
  | { type: "tools:refresh"; probe?: boolean }
  | { type: "conn:locales" }                                              // «Buscar en este equipo» / «Actualizar»: detecta Ollama y LM Studio en 127.0.0.1 y vuelve a pedir los modelos (instalados y cargados) de las conexiones locales
  | { type: "mcp:add"; name: string; config: string }
  | { type: "mcp:remove"; name: string }
  | { type: "mcp:settings" }
  | { type: "conn:add"; conn: Omit<Connection, "id">; sesion?: "propia" | "global" }
  | { type: "conn:remove"; id: string }                                     // el host pregunta si además se borra la carpeta de cuenta (por defecto no)
  | { type: "conn:key"; id: string }                                       // «Clave» de la lista: cuadro de arriba de la ventana (alternativa)
  | { type: "conn:keySave"; id: string; key: string }                        // 0.23.1: la clave escrita DENTRO del panel; el host la manda directo a SecretStorage y no la devuelve
  | { type: "conn:login"; id: string }                                      // Claude y Codex: inicio de sesión sin terminal (panel de pasos); Kiro y otros: abre la terminal del IDE
  | { type: "conn:loginAbrir"; id: string }                                 // «Abrir»: abre en el navegador la dirección que el host ya validó (el webview no la conoce)
  | { type: "conn:loginCopiar"; id: string; que: "enlace" | "codigo" }
  | { type: "conn:loginCancelar"; id: string }
  | { type: "conn:loginCodigo"; id: string; codigo: string }                // el código que la persona pegó: el host lo manda por stdin y lo olvida
  | { type: "conn:loginTerminal"; id: string }                              // respaldo: «Abrir en una terminal»
  | { type: "conn:test"; id: string }                                       // «Probar»: estado del propio programa (sin gastar cupo); si no lo tiene, una llamada mínima
  | { type: "conn:testMsg"; id: string }                                    // «Probar con un mensaje»: llamada mínima y estado visible
  | { type: "conn:session"; id: string; mode: "propia" | "global" | "carpeta" }
  | { type: "conn:aislamiento"; id: string; modo: "limpio" | "carpeta" | "global" }
  | { type: "conn:perfil"; id: string; uso: "chat" | "objetivo" | "tarjeta" | "juez"; perfil: import("./runner/perfilAgente").PerfilEditable | null }
  | { type: "conn:cerrarProcesos" }
  | { type: "conn:models"; id: string; /** Carga automática de la ficha del bot: usa la caché corta y no avisa con un toast. */ auto?: boolean }                                     // «Actualizar modelos»
  | { type: "conn:voiceTest"; id: string }                                 // ElevenLabs: sintetizar una frase mínima (gasta caracteres; el host pide confirmar)
  | { type: "conn:voices"; id: string }                                     // «Actualizar voces» (ElevenLabs)
  | { type: "conn:voiceSave"; id: string; voice: { id: string; name: string; idioma?: string } }
  | { type: "conn:voiceRemove"; id: string; voice: string }
  | { type: "conn:voiceDefault"; id: string; voice: string }
  | { type: "bot:perfilMultimedia"; id: string }
  | { type: "conn:modelAdd"; id: string; model: string }
  | { type: "conn:modelTest"; id: string; model: string }
  | { type: "conn:modelDefault"; id: string; model: string }                // "" = el del propio programa
  | { type: "conn:modelRemove"; id: string; model: string }
  | { type: "var:save"; nombre: string; secreto: boolean; valor?: string; sitio?: string }   // 0.22.0: crea o cambia una variable global (el valor de una secreta lo pide el host en un cuadro enmascarado)
  | { type: "var:remove"; nombre: string }
  | { type: "perfil:abrir"; nombre: string; url: string }                    // «Abrir para iniciar sesión»: ventana visible con ese perfil
  | { type: "perfil:lector" }
  | { type: "perfil:borrar"; nombre: string }
  | { type: "skills:open" }
  | { type: "agent:open"; prompt?: string; /** «Pedir un cambio» desde el bot: el chat se abre enfocado en esa plantilla de ese bot, con sugerencias. */ foco?: { botId: string; bot: string; plantillaId: string; plantilla: string; deFabrica: boolean; sugerencias: string[] } }
  | { type: "bot:plantillaPropia"; botId: string }
  | { type: "bot:plantillaOriginal"; botId: string }
  | { type: "theme:set"; patch: Partial<ThemeConfig> }                      // el selector de la pradera cambia un ajuste `pradera.*`
  | { type: "import" } | { type: "export"; ids?: string[] };
