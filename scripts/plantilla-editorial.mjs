// Genera una plantilla editorial nueva (mismo flujo que Canelo: investigar → ángulo → guion → voz → video → texto por red con Fuentes) a partir del JSON de una plantilla de Canelo.
//   node scripts/plantilla-editorial.mjs <tucanaldev|arcade> <canelo.json> <salida.flow.json>
// 2026-11-30: Código Arcade y TuCanalDev NO son canales de noticias: tras copiar el molde se convierten con `aIdea` (scripts/plantilla-editorial-idea.mjs) en plantillas de IDEA
// (variable editable + laboratorio real, sin RSS). La base también puede ser una plantilla YA generada (mismo id): se vuelve a convertir sin cambiar nada más (idempotente).
// La base (la plantilla de Canelo instalada) NO vive en el repo: se exporta del estado (clave `templates`, última versión de `canelo-arquitectura`). Nada se publica solo: las cuentas
// quedan vacías y el bot de la orden de alta nace dormido y con todas las redes apagadas.
import fs from "node:fs";
import { aIdea } from "./plantilla-editorial-idea.mjs";
const [marca, base, salida] = process.argv.slice(2);
const M = {
  tucanaldev: {
    id: "software-construccion", snake: "software_construccion", corto: "tucanaldev", slug: "tucanaldev", nombre: "TuCanalDev · Cómo se construye un sistema", marcaTxt: "TuCanalDev", hashtag: "#TuCanalDev", formato: "Cómo se construye",
    descripcion: "Software hecho en Chile, mostrado por dentro: cómo se construye un sistema real. Elige UNA decisión real de construcción (backend, datos, pagos, DTE, offline, apps, rendimiento, un error y su arreglo) a partir de fuentes técnicas, la explica con un ejemplo concreto y produce el video por la línea editorial (investigar, ángulo, guion, voz, video, texto por red con Fuentes). Nace sin cuentas y por revisión.",
    dominio: "Software hecho en Chile, mostrado por dentro: cómo se construye un producto real (backend, base de datos, pagos, facturación electrónica, funcionamiento sin conexión, apps móviles, rendimiento). Elige UNA decisión de construcción con su porqué y una restricción real que la cambie.",
    guia: "Eres responsable del formato «Cómo se construye». Parte de un problema real de construir software, la decisión tomada y una alternativa descartada. Muestra el ejemplo concreto (qué tabla, qué endpoint, qué error, qué número) y el recorrido de un dato o una petición. Compara solo donde cambie la decisión. Incluye una configuración mínima o pseudocódigo marcado, una señal observable para verificar y el punto en que escogerías la otra opción.",
    episodio: "Episodio de «Cómo se construye». Parte de un problema real de construir software, la decisión tomada y una alternativa descartada. Muestra el ejemplo concreto (qué tabla, qué endpoint, qué error) y el recorrido de un dato o una petición. Abre con la pregunta concreta del dossier. En el video enseña un ejemplo completo a escala pequeña, con la decisión y su porqué.",
    post: "Redacta la publicación de TuCanalDev en español. Máximo 1800 caracteres. Cuenta el caso de construcción, la decisión y por qué se tomó. Incluye qué medir. Da crédito con el enlace a la fuente técnica, termina con una pregunta sobre el problema y #TuCanalDev. Devuelve solo el texto.",
    tono: "cercano y directo, como un equipo que muestra su taller, en español de Chile, sin vender ni prometer",
    fuentes: "https://blog.cloudflare.com/rss/, https://github.blog/engineering/feed/, https://netflixtechblog.com/feed",
    primarias: "https://github.blog/engineering/feed/, https://blog.cloudflare.com/rss/",
  },
  arcade: {
    id: "codigo-arcade-un-minuto", snake: "codigo_arcade_un_minuto", corto: "arcade", slug: "codigo-arcade", nombre: "Código Arcade · Videojuegos en un minuto", marcaTxt: "Código Arcade", hashtag: "#CódigoArcade", formato: "Videojuegos en un minuto",
    descripcion: "Videojuegos hechos con código, paso a paso y en un minuto. Elige UNA técnica real de programación de juegos (colisiones, física, generación procedural, IA de enemigos, bucle de juego, cámara, partículas) a partir de fuentes técnicas, la explica con un ejemplo pequeño y produce el video por la línea editorial (investigar, ángulo, guion, voz, video, texto por red con Fuentes). Nace sin cuentas y por revisión.",
    dominio: "Videojuegos hechos con código, paso a paso y en un minuto. Elige UNA técnica de programación de juegos (colisiones, física, generación procedural, IA de enemigos, bucle de juego, cámara, partículas) que se pueda explicar con un ejemplo pequeño y que cambie lo que se ve en pantalla.",
    guia: "Eres responsable del formato «Videojuegos en un minuto». Parte de una técnica de juegos y de un ejemplo pequeño: qué hace cada línea y qué se ve en pantalla. Sigue una sola escena del juego (un personaje, un enemigo, una bala) antes y después de aplicar la técnica. Incluye pseudocódigo marcado, una señal observable para verificar el resultado y el caso en que la técnica deja de servir.",
    episodio: "Episodio de «Videojuegos en un minuto». Parte de una técnica de juegos y de un ejemplo pequeño: qué hace cada línea y qué se ve en pantalla. Abre con la pregunta concreta del dossier. En el video muestra el mismo momento del juego antes y después de aplicar la técnica; no se lee el código entero, se muestra lo que ocurre.",
    post: "Redacta la publicación de Código Arcade en español. Máximo 1800 caracteres. Cuenta la técnica, qué cambia en el juego y cómo probarla en un minuto. Da crédito con el enlace a la fuente técnica, termina con una pregunta para quien programa juegos y #CódigoArcade. Devuelve solo el texto.",
    tono: "lúdico, claro y directo, en español de Chile, como quien enseña un truco de juegos",
    fuentes: "https://godotengine.org/rss.xml, https://www.gamedeveloper.com/rss.xml, https://github.blog/engineering/feed/",
    primarias: "https://godotengine.org/rss.xml, https://www.gamedeveloper.com/rss.xml",
  },
}[marca];
if (!M || !base || !salida) { console.error("uso: node scripts/plantilla-editorial.mjs <tucanaldev|arcade> <canelo.json> <salida.flow.json>"); process.exit(2); }
const t = JSON.parse(fs.readFileSync(base, "utf8"));
const sub = s => s
  .replace(/Eres responsable del formato «Arquitectura en decisiones»\. [\s\S]*?(?= Escribe en español una guía)/, M.guia)
  .replace(/Episodio de arquitectura en decisiones\. [\s\S]*?(?=\nLa imagen inicial)/, M.episodio)
  .replace(/Redacta la publicación de Canelo para TuCanal en español\. [\s\S]*?Devuelve solo el texto\./, M.post)
  .replace(/Arquitectura de software y sistemas distribuidos\. Elige una decisión real con alternativas \([^)]*\) y una restricción que cambie la decisión\./g, M.dominio)
  .replace(/Distribución mediante el grupo de cuentas TuCanal\./g, "Sin cuentas asignadas: la persona elige la marca y las redes.")
  .replace(/~\/Pradera\/tucanal\/canelo-arquitectura/g, `~/Pradera/${M.slug}`)
  .replace(/canelo-arquitectura/g, M.id).replace(/canelo_arquitectura/g, M.snake).replace(/-canelo\b/g, `-${M.corto}`)
  .replace(/Canelo · Arquitectura en decisiones/g, M.nombre).replace(/Arquitectura con Canelo · /g, `${M.marcaTxt} · `)
  .replace(/#TuCanal/g, M.hashtag).replace(/\bCanelo\b/g, M.marcaTxt).replace(/TuCanal/g, M.marcaTxt);
const recorre = v => typeof v === "string" ? sub(v) : Array.isArray(v) ? v.map(recorre) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, recorre(x)])) : v;
const out = t.id === M.id ? t : recorre(t);   // una plantilla ya generada no se vuelve a sustituir
out.id = M.id; out.name = M.nombre; out.version = t.id === M.id ? t.version : 1; out.description = M.descripcion; delete out.categoria; delete out.subcategoria;
const V = out.vars;
if (t.id !== M.id) { V.TONO.default = M.tono; V.FUENTES.default = M.fuentes; V.FUENTES_PRIMARIAS.default = M.primarias; }   // (aIdea quita las fuentes RSS)
for (const k of ["IG_CUENTA", "IG_PAGINA", "YT_CUENTA", "THREADS_CUENTA", "TIKTOK_CUENTA", "LI_CUENTA", "VIDEO_URL_PUBLICA"]) if (V[k]) V[k].default = "";
if (V.PERFIL_HOMURA) V.PERFIL_HOMURA.default = M.marcaTxt;
aIdea(out, marca === "arcade" ? "arcade" : "tucanaldev");
fs.writeFileSync(salida, JSON.stringify(out, null, 2) + "\n", "utf8");
const resto = JSON.stringify(out).match(/[^"]{0,50}(omura|anelo|rquitectura)[^"]{0,40}/gi) ?? [];
console.log(`${out.id}: ${out.flows.length} flujos, ${out.flows.reduce((n, f) => n + f.steps.length, 0)} pasos; restos de la base: ${resto.length}`); for (const r of [...new Set(resto)].slice(0, 12)) console.log("  ·", r);
