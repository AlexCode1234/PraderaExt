/**
 * Fixtures compartidos de la producción (extraídos de test/produccion.ts el 2026-11-28 para que test/ciclo-juez.ts los IMPORTE en vez de copiarlos):
 * dossier, biblia buena sección por sección y el WAV mudo del doble de ElevenLabs.
 */
import { nuevaBiblia, validarHistoria, validarEscenas, validarArte, validarCamara, validarSonidoBiblia, type Biblia, type Director, type Secciones } from "../src/runner/produccion";
export const DOSSIER = `# SurfSense: alternativa local a NotebookLM
SurfSense es una aplicación de escritorio de código abierto. Se agregan documentos y se obtienen respuestas citadas. [1] [4]
El índice y los documentos permanecen en el disco del equipo; con un modelo remoto hay comunicación con ese proveedor. [1] [5]
La aplicación es gratuita; una licencia de pago cuesta 60 dólares el primer año y 120 dólares después. [2]

Fuentes:

[1] GitHub - MODSetter/SurfSense — https://github.com/MODSetter/SurfSense
[2] SurfSense Pricing — https://www.surfsense.com/pricing
[4] SurfSense 2.0 — https://www.surfsense.com/announcements
[5] Overview | SurfSense Docs — https://www.surfsense.com/docs/v2`;
export const ENTRADA = { tema: "SurfSense: tus documentos con IA sin salir de tu equipo", dossier: DOSSIER, duracion: 20, aspecto: "9:16", id: "ep-prueba" };

export const HISTORIA = { logline: "Una carpeta, una lupa y un interruptor muestran que tus documentos pueden quedarse en casa", tesis: { texto: "SurfSense responde con citas usando tus documentos sin sacarlos del equipo si eliges un modelo local", fuentes: [1, 5] }, gancho: "Una carpeta se abre y nadie se lleva sus hojas", arco: { inicio: "los documentos esperan en el escritorio", giro: "con un modelo remoto los datos sí viajan", cierre: "con un modelo local todo queda en casa" }, reparto: [{ id: "carpeta", nombre: "Carpeta", tipo: "objeto", rol: "guarda los documentos", descripcion: "carpeta de cartón con pestañas" }, { id: "lupa", nombre: "Lupa", tipo: "objeto", rol: "busca y cita fragmentos", descripcion: "lupa curiosa" }, { id: "interruptor", nombre: "Interruptor", tipo: "objeto", rol: "decide local o remoto", descripcion: "interruptor de palanca" }], afirmaciones: [{ texto: "Las respuestas citan los documentos que agregas", fuentes: [1, 4] }, { texto: "La licencia cuesta 60 dólares el primer año", fuentes: [2] }] };
export const ESCENAS = { escenas: [
  { n: 1, beat: "gancho", duracion: 3, lugar: "escritorio", sujetos: ["carpeta"], accion: "la carpeta se abre y suelta sus documentos", interaccion: "", voz: { quien: "narrador", texto: "¿Tus documentos salen de casa?" } },
  { n: 2, beat: "desarrollo", duracion: 5, lugar: "escritorio", sujetos: ["lupa", "carpeta"], accion: "la lupa recorre las páginas y levanta un fragmento", interaccion: "la lupa saca hojas de la carpeta", voz: { quien: "lupa", texto: "Pregunto y respondo citando la hoja exacta de tus apuntes." } },
  { n: 3, beat: "giro", duracion: 4, lugar: "la red", sujetos: ["interruptor"], accion: "el interruptor cambia a remoto y aparece un cable", interaccion: "", voz: { quien: "narrador", texto: "Con un modelo remoto, tus datos sí viajan." } },
  { n: 4, beat: "desarrollo", duracion: 4, lugar: "la red", sujetos: ["interruptor", "lupa"], accion: "la lupa empuja el interruptor a local y el cable se corta", interaccion: "la lupa empuja al interruptor", voz: { quien: "interruptor", texto: "Local: sin conexión y sin salir de casa." } },
  { n: 5, beat: "cierre", duracion: 5, lugar: "escritorio", sujetos: ["carpeta"], accion: "la carpeta se cierra con la respuesta adentro", interaccion: "", voz: { quien: "narrador", texto: "La app es gratis; los plugins cuestan 60 dólares." } },
] };
export const ARTE = { estilo: "2d", paleta: ["#101826", "#f4f1ea", "#ffb703", "#219ebc"], personajes: [{ id: "carpeta", diseno: "carpeta de cartón con dos pestañas", ancla: ["pestaña roja", "clip plateado"], color: "#e09f3e" }, { id: "lupa", diseno: "lupa redonda de mango largo", ancla: ["aro dorado", "ojo grande"], color: "#ffb703" }, { id: "interruptor", diseno: "interruptor de palanca sobre placa", ancla: ["palanca roja", "placa gris"], color: "#219ebc" }], mundo: { nombre: "Escritorio nocturno", descripcion: "un escritorio de madera bajo una lámpara cálida", }, lugares: [{ lugar: "escritorio", fondo: "escritorio" }, { lugar: "la red", fondo: "espacio" }], tecnicas: [1, 2, 3, 4, 5].map(n => ({ escena: n, elementos: [{ elemento: "personaje", tecnica: n % 2 ? "kit" : "codigo", motivo: "necesita gestos simples" }] })) };
export const LUZ = (clave: string) => ({ clave, direccion: "lateral", sombras: "suaves", color: "calida" });
export const CAMARA = { escenas: [
  { escena: 1, plano: "general", lente: "normal", movimiento: "fijo", motivo: "ubica la carpeta en su escritorio", luz: LUZ("calido") },
  { escena: 2, plano: "detalle", lente: "tele", movimiento: "acercar", motivo: "la lupa revela el fragmento citado", luz: LUZ("calido") },
  { escena: 3, plano: "medio", lente: "gran-angular", movimiento: "paneo", motivo: "seguimos el cable que sale afuera", luz: LUZ("tenso") },
  { escena: 4, plano: "primer-plano", lente: "normal", movimiento: "fijo", motivo: "el empujón al interruptor es la decisión", luz: LUZ("noche") },
  { escena: 5, plano: "general", lente: "normal", movimiento: "alejar", motivo: "la carpeta cerrada queda en casa", luz: LUZ("calido") },
] };
export const SONIDO = { musica: { genero: "lofi", descripcion: "piano suave y vinilo", curva: [1, 2, 3, 4, 5].map((n, i) => ({ escena: n, energia: ["media", "baja", "alta", "media", "baja"][i] })) }, voces: [{ quien: "narrador", casting: "mujer adulta voz cálida pausada" }, { quien: "lupa", casting: "voz aguda curiosa rápida" }, { quien: "interruptor", casting: "voz grave mecánica seca" }], sfx: [1, 2, 3, 4, 5].map(n => ({ escena: n, accion: "acción", sonido: "clic seco de papel" })) };
export const BUENAS: Record<Director, unknown> = { historia: HISTORIA, escenas: ESCENAS, arte: ARTE, camara: CAMARA, sonido: SONIDO };
export const ctxV = { dossier: DOSSIER, tema: ENTRADA.tema };
export const sec = (): Secciones => ({ historia: validarHistoria(HISTORIA, ctxV).valor!, escenas: validarEscenas(ESCENAS, validarHistoria(HISTORIA, ctxV).valor!, ctxV).valor!, arte: validarArte(ARTE, validarHistoria(HISTORIA, ctxV).valor!, validarEscenas(ESCENAS, validarHistoria(HISTORIA, ctxV).valor!, ctxV).valor!).valor!, camara: validarCamara(CAMARA, validarEscenas(ESCENAS, validarHistoria(HISTORIA, ctxV).valor!, ctxV).valor!).valor!, sonido: validarSonidoBiblia(SONIDO, validarEscenas(ESCENAS, validarHistoria(HISTORIA, ctxV).valor!, ctxV).valor!).valor! });
export const bibliaLista = (): Biblia & Secciones => ({ ...nuevaBiblia({ id: "ep-prueba", tema: ENTRADA.tema, dossier: DOSSIER, aspecto: "9:16", duracionObjetivo: 20 }), ...sec() });

/** WAV mudo de `seg` segundos (PCM 16 bits, 8 kHz): lo que el doble de ElevenLabs «sintetiza»; la duración se lee de su cabecera. */
export const wavMudo = (seg: number) => {
  const sr = 8000, n = Math.round(sr * seg), b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  return b;
};
