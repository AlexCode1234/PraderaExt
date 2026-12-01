// Convierte una plantilla editorial generada del molde de NOTICIAS (Canelo) en una plantilla de IDEA: Código Arcade (minijuegos) y TuCanalDev (cómo se construye).
// Quita el RSS, la elección de noticia y la investigación de artículo; pone en su lugar «idea editable → idea del día sin repetir → producir» (el laboratorio real vive en la línea editorial
// del host: el modelo escribe el juego o la medición y el host lo corre sin cabeza). Es idempotente: se puede correr sobre una plantilla ya convertida y no cambia nada.
// Las listas semilla se repiten en src/runner/produccion/editorialIdeas.ts; test/editorial-idea.ts comprueba que sean idénticas.
export const IDEAS_ARCADE = [
  "Pong donde la pelota rebota y acelera con cada golpe de pala",
  "Serpiente que crece al comer y muere si se muerde la cola",
  "Salto con gravedad: un cuadrado que salta plataformas",
  "Lluvia de asteroides que hay que esquivar moviendo una nave",
  "Fondo con parallax: tres capas de montañas que se mueven a distinta velocidad",
  "Partículas que explotan al chocar una bola contra la pared",
  "Enemigo que persigue al jugador y lo alcanza si se queda quieto",
  "Rompe ladrillos: la bola rompe bloques y rebota según dónde pega en la pala",
  "Nave que dispara balas con enfriamiento entre disparo y disparo",
  "Péndulo con física: una bola colgada de un hilo que oscila y se amortigua",
  "Plataforma con doble salto y coyote time",
  "Laberinto que se genera solo con un algoritmo y un jugador que lo recorre",
  "Pájaro que salta entre tuberías al estilo Flappy",
  "Cámara que sigue al jugador con suavizado sobre un mapa grande",
  "Gravedad entre planetas: una nave curva su trayectoria cerca de un planeta",
  "Pelotas que rebotan unas con otras dentro de una caja",
  "Corredor infinito con obstáculos que aparecen cada vez más rápido",
  "Tablero de 15 bloques que se acomodan solos con un movimiento animado",
  "Disparo con puntería asistida: un cañón apunta al objetivo que se mueve",
  "Estela luminosa que sigue al jugador y se desvanece",
  "Space Invaders: filas de enemigos que bajan y se aceleran al quedar pocos",
  "Ola de enemigos que aparecen en círculo y el jugador los esquiva",
];
export const TEMAS_CONSTRUCCION = [
  "Aislar los datos de cada empresa en un sistema multi-tenant",
  "Cola offline de un punto de venta que se sincroniza al volver la conexión",
  "Permisos por perfil y no por rol",
  "Migraciones de base de datos sin tiempo caído",
  "Idempotencia en cobros: que un reintento no cobre dos veces",
  "Folios de boleta electrónica sin huecos ni repeticiones",
];
const MARCAS = {
  arcade: {
    id: "codigo-arcade-un-minuto", clave: "IDEAS", lista: IDEAS_ARCADE, etiqueta: "Ideas de minijuego (edítame)",
    descLista: "Una idea de minijuego o mecánica por línea. El bot elige una que todavía no hizo y el modelo puede proponer otras nuevas; lo ya hecho no se repite. Edítame: agrega las tuyas.",
    descripcion: "Videojuegos hechos con código, paso a paso y en un minuto. Parte de una IDEA de minijuego (lista editable, sin RSS ni noticias): el modelo escribe el juego en HTML + canvas, el host lo corre sin cabeza de forma determinista y captura el juego funcionando; el video muestra el juego corriendo, la idea en una frase, 3-4 pasos con su código REAL y el efecto visible de cada uno, el juego completo y un reto. Nace sin cuentas y por revisión.",
    promptIdea: "Eres el editor de «Código Arcade»: videojuegos hechos con código, paso a paso y en un minuto. Elige UNA idea de minijuego o mecánica para el episodio de hoy. Sale de la lista editable (una por línea) y NO puede ser una que ya se hizo; si ya están todas hechas, o se te ocurre una idea mejor y distinta, propón una nueva en una frase corta. La idea tiene que poder escribirse en menos de 120 líneas de JavaScript sobre un canvas y VERSE funcionando en pantalla. Lista: {{vars.IDEAS}}. Ya hechas: {{steps.historial}}. Devuelve solo JSON {\"idea\":\"…\"}.",
    tono: "Episodio de «Videojuegos en un minuto». Parte de una idea de minijuego. Abre con el juego ya corriendo, cuenta la idea en una frase, explica 3-4 pasos de código (cada uno con su fragmento real y su efecto visible en el juego), muestra el juego completo y cierra con un reto para quien mira. La voz explica qué hace cada paso, no lee código.",
    memoria: "codigo-arcade-un-minuto-idea",
  },
  tucanaldev: {
    id: "software-construccion", clave: "TEMAS", lista: TEMAS_CONSTRUCCION, etiqueta: "Temas de construcción (edítame)",
    descLista: "EDÍTAME: lista inicial GENÉRICA de patrones de construcción de software, uno por línea. El bot elige uno que todavía no hizo y el modelo puede proponer otros; lo ya hecho no se repite. No pongas datos ni código privados de ningún negocio: cada patrón se explica con un ejemplo mínimo con datos ficticios.",
    descripcion: "Software hecho en Chile mostrado por dentro: cómo se construye un sistema real. Parte de un TEMA de construcción (lista editable, sin RSS ni noticias): el modelo escribe un ejemplo mínimo con datos ficticios, el host lo mide sin el patrón y con el patrón, y el video cuenta el problema, el patrón, el número medido, cuándo no usarlo y qué hacer hoy. Si hay fuentes públicas sobre el patrón las investiga y las cita. Nunca lee el código ni los datos de MiApp. Nace sin cuentas y por revisión.",
    promptIdea: "Eres el editor de «TuCanalDev»: software hecho en Chile mostrado por dentro, cómo se construye un producto real. Elige UN patrón de construcción para el episodio de hoy. Sale de la lista editable (una por línea) y NO puede ser uno que ya se hizo; si ya están todos hechos, o se te ocurre uno mejor y distinto, propón uno nuevo en una frase corta. Tiene que poder demostrarse con un script pequeño que mida algo real (sin el patrón y con el patrón) usando datos ficticios. Nunca uses datos, nombres ni código de un negocio real. Lista: {{vars.TEMAS}}. Ya hechos: {{steps.historial}}. Devuelve solo JSON {\"idea\":\"…\"}.",
    tono: "Episodio de «Cómo se construye». Parte de un patrón de construcción. Abre con el problema concreto que vive un sistema real, explica el patrón, muestra la prueba de laboratorio con el número medido sin y con el patrón, cuándo no usarlo y qué hacer hoy. El ejemplo es mínimo y ficticio.",
    memoria: "software-construccion-idea",
  },
};
/** Pasos del molde de noticias que ya no existen en una plantilla de idea. */
const QUITAR = new Set(["h2", "n1", "n2", "n3", "n4", "n5", "n6", "n7", "n8", "n8b", "excluir-cubiertas", "excluir-titulos", "n9", "e1", "url-origen", "url-valida", "fila-origen", "primera-disponible", "e2", "ramas-evidencia", "x3", "disenar-lab", "probar-lab", "necesita-guia", "buscar-guia", "guardar-lab", "x4", "x5", "z1", "i1", "i2"]);
const VARS_QUITAR = ["FUENTES", "FUENTES_PRIMARIAS", "PROFUNDIZAR"];
function flujo(f, M, esPrincipal) {
  const dir = f.steps[0]?.id === "t" ? "" : "";
  void dir;
  const pasos = f.steps.filter(s => !QUITAR.has(s.id));
  const i = pasos.findIndex(s => s.id === "h3"); if (i < 0) throw new Error(`el flujo ${f.id} no tiene el paso h3 (plan del día)`);
  const nuevos = [
    { id: "i1", kind: "ai", title: "Proponer la idea del día", anim: "work", memory: { name: M.memoria, mode: "new" }, saveAs: "sugerida", prompt: M.promptIdea, onError: "continue" },
    { id: "i2", kind: "logic", op: "idea-dia", title: "Elegir la idea del día (sin repetir lo ya hecho)", lista: `{{vars.${M.clave}}}`, usados: "{{steps.historial}}", propuesta: "{{steps.sugerida.idea?}}", fecha: "{{steps.plan.fecha}}", saveAs: "elegida" },
  ];
  pasos.splice(i + 1, 0, ...nuevos);
  for (const s of pasos) {
    if (s.id === "e3") { s.title = "Anotar la idea como intentada (antes de dirigir: si algo falla, mañana no se repite)"; s.value = { fecha: "{{steps.plan.fecha}}", url: "", tipo: "{{steps.plan.tipo}}", combo: "{{steps.plan.combo}}", tema: "{{steps.elegida.idea}}", estado: "en curso" }; s.next = "producir"; }
    if (s.id === "producir") {
      s.tema = "{{steps.elegida.idea}}"; s.datos = "{{steps.elegida.idea}}"; s.tono = M.tono;
      if (M.id === "codigo-arcade-un-minuto") s.dondeCodigo = "{{vars.DONDE_VER_CODIGO?}}"; else delete s.dondeCodigo;
    }
    if (s.id === "t1") { // el texto de publicación ya lo escribe la línea editorial (sin enlaces inventados ni «Fuentes:» si no hubo fuentes externas): no se le pide otro al modelo
      for (const k of Object.keys(s)) if (!["id", "title"].includes(k)) delete s[k];
      Object.assign(s, { kind: "logic", op: "set", title: "Texto de publicación de la línea editorial", value: "{{steps.produccion.textos.linkedin?}}", saveAs: "texto" });
    }
    const red = { "li-instagram": "instagram", "li-tiktok": "tiktok", "li-threads": "threads", "li-youtube": "youtube" }[s.id];
    if (red) s.texto = `{{steps.produccion.textos.${red}?}}`;                       // cada red lleva su texto propio, armado por la línea editorial
    if (s.id === "texto-ig") s.content = "{{steps.produccion.textos.instagram?}}";
    if (s.id === "texto-tt") s.content = "{{steps.produccion.textos.tiktok?}}";
    if (s.id === "qa-fallo") s.message = s.message.replace("Revisa la evidencia del montaje", "Revisa la evidencia (laboratorio, plan y montaje)");
  }
  return { ...f, steps: pasos };
}
export function aIdea(out, marca) {
  const M = MARCAS[marca]; if (!M) throw new Error("marca desconocida: " + marca);
  out.flows = out.flows.filter(f => f.id !== "laboratorio-claude-mcp").map(f => (f.id === "si-falla" ? f : flujo(f, M, f.id === "principal")));
  const principal = out.flows.find(f => f.id === "principal"); if (principal) out.steps = principal.steps;
  out.description = M.descripcion;
  for (const k of VARS_QUITAR) delete out.vars[k];
  const V = out.vars;
  for (const k of ["TONO", "DURACION", "ENFOQUE"]) if (V[k]) V[k].grupo = "Contenido";
  const nueva = { description: M.descLista, default: M.lista.join("\n"), tipo: "texto-largo", etiqueta: M.etiqueta, grupo: "Ideas" };
  const previa = V[M.clave]; V[M.clave] = previa ? { ...nueva, default: previa.default } : nueva;   // lo que la persona editó se respeta
  if (M.id === "codigo-arcade-un-minuto") V.DONDE_VER_CODIGO = V.DONDE_VER_CODIGO ?? { description: "Línea fija que se agrega al texto de publicación (por ejemplo «Código completo en github.com/tu-usuario/tu-repo»). Vacío = no se agrega nada; nunca se inventa un enlace.", default: "", tipo: "texto", etiqueta: "Dónde ver o copiar el código", grupo: "Publicación" };
  out.version = Math.max(2, out.version);
  return out;
}
export const MARCAS_IDEA = MARCAS;
