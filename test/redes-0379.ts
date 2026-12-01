/** 0.37.9: título de YouTube ≤100, un 401/403 es un NO seguro (no «incierto»), opciones de privacidad de TikTok de la cuenta. Entrada → salida. */
import { strict as a } from "node:assert";
import { test } from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { youtubeApi } from "../src/runner/youtube";
import { tituloYoutube, clasificarFalloEnvio, estadoDeRed, opcionesPrivacidadTikTok, faltaPrivacidadTikTok } from "../src/publicaciones";

const cuenta = { client: JSON.stringify({ installed: { client_id: "fake.apps.googleusercontent.com", client_secret: "local-double" } }), refreshToken: "local-double" };
const canal = { id: "canal-tucanal", snippet: { title: "TuCanal" }, contentDetails: { relatedPlaylists: { uploads: "x" } } };
const resp = (r: unknown) => new Response(JSON.stringify(r));
const LARGO = "Anthropic ha desvelado su hallazgo: Claude ha descubierto un ataque teórico contra los fundamentos de dos estándares poscuánticos";

test("A: tituloYoutube corta a ≤100 en límite de palabra con «…»; un título corto de la pieza manda; uno que cabe no se toca", () => {
  a.ok(LARGO.length > 100);
  const t = tituloYoutube(LARGO);
  a.ok(t.length <= 100 && t.endsWith("…") && !t.slice(0, -1).endsWith(" ") && LARGO.startsWith(t.slice(0, -1)), t);
  a.equal(LARGO.slice(t.length - 1, t.length - 1 + 1) === " " || LARGO[t.length - 1] === " ", true, "corta antes de un espacio (no a media palabra)");
  a.equal(tituloYoutube(LARGO, "Un hallazgo contra dos estándares poscuánticos"), "Un hallazgo contra dos estándares poscuánticos");
  a.equal(tituloYoutube(LARGO, "x".repeat(101)).length <= 100, true);
  a.equal(tituloYoutube("Corto  y   limpio"), "Corto y limpio");
  a.equal(tituloYoutube("a".repeat(150)).length, 100);
  a.equal(tituloYoutube("😀".repeat(80)).includes("\ud83d…"), false, "no parte un emoji por la mitad");
});

test("A: youtube.publicar sube un título de 128 caracteres acortado y dice CUÁL falta si falta algo", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pradera-yt-")), video = join(dir, "a.mp4"); await writeFile(video, Buffer.from("mp4"));
  let titulo = "";
  const request: typeof fetch = async (url, o) => {
    const u = new URL(String(url));
    if (u.hostname === "oauth2.googleapis.com") return resp({ access_token: "t" });
    if (u.pathname.endsWith("/channels")) return resp({ items: [canal] });
    if (o?.method === "POST") { titulo = JSON.parse(String(o.body)).snippet.title; return new Response("{}", { headers: { location: "https://www.googleapis.com/upload/youtube/v3/videos?upload_id=1" } }); }
    if (o?.method === "PUT") return resp({ id: "aB27x_REJm4", status: { privacyStatus: "private" } });
    return resp({ items: [{ id: "aB27x_REJm4", snippet: { channelId: canal.id }, status: { privacyStatus: "private" }, processingDetails: { processingStatus: "succeeded" } }] });
  };
  try {
    await youtubeApi("youtube.publicar", cuenta, canal.id, { video, titulo: LARGO }, p => p, request);
    a.ok(titulo.length <= 100 && titulo.endsWith("…"), titulo);
    await a.rejects(youtubeApi("youtube.publicar", cuenta, canal.id, { video, titulo: "" }, p => p, request), /necesita un título/);
    await a.rejects(youtubeApi("youtube.publicar", cuenta, canal.id, { video: "x.mov", titulo: "T" }, p => p, request), /necesita un MP4 local/);
    await a.rejects(youtubeApi("youtube.publicar", cuenta, canal.id, { video, titulo: "T", privacidad: "secreto" }, p => p, request), /visibilidad válida/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("C: 401/403 = no salió y hay que reconectar; un corte tras subir sigue siendo incierto", () => {
  a.deepEqual(clasificarFalloEnvio("La API respondió HTTP 401. Revisa la conexión y los permisos de la cuenta."), { sinSalida: true, reconectar: true });
  a.deepEqual(clasificarFalloEnvio("La API respondió HTTP 403 (190). Revisa la conexión"), { sinSalida: true, reconectar: true });
  a.deepEqual(clasificarFalloEnvio("YouTube necesita un título: la pieza no trae ninguno."), { sinSalida: true, reconectar: false });
  a.deepEqual(clasificarFalloEnvio("fetch failed"), { sinSalida: false, reconectar: false });
  a.deepEqual(clasificarFalloEnvio("No pude confirmar la subida a YouTube (HTTP 403). Comprueba YouTube Studio antes de repetir."), { sinSalida: false, reconectar: false });
  const reg = (extra: object) => [{ id: "r1", red: "Instagram", redElegida: "instagram", estado: "error", destinos: [], at: "2026-12-01T10:00:00Z", motivo: "La API respondió HTTP 401. Revisa la conexión y los permisos de la cuenta.", ...extra }] as never;
  const incierto = estadoDeRed(reg({}), "instagram", {});
  a.equal(incierto.estado, "revisar");
  const no = estadoDeRed(reg({ sinSalida: true, reconectar: true }), "instagram", {});
  a.equal(no.estado, "sin-conexion"); a.equal(no.puedePublicar, true); a.equal(no.reconectar, true); a.match(no.motivo!, /No salió/);
});

test("B: las opciones de privacidad salen de TikTok, en su orden, y lo desconocido se muestra tal cual", () => {
  a.deepEqual(opcionesPrivacidadTikTok(["SELF_ONLY"]), [{ id: "SELF_ONLY", etiqueta: "Solo yo (privado)" }]);
  a.deepEqual(opcionesPrivacidadTikTok(["SELF_ONLY", "NUEVA_OPCION", "SELF_ONLY"]).map(x => x.id), ["SELF_ONLY", "NUEVA_OPCION"]);
  a.equal(faltaPrivacidadTikTok("Falta elegir la privacidad de TikTok."), true);
});
