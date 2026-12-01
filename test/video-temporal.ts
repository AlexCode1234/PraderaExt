import { test } from "node:test";
import { strict as a } from "node:assert";
import * as path from "node:path";
import { conVideoTemporal, PREFIJO_VIDEO_TEMPORAL, type AlmacenTemporal } from "../src/runner/videoTemporal";
import { puenteVigente } from "../src/runner/mcp";

function almacen(fallaBorrar = false) {
  const pasos: string[] = [], objetos = new Set<string>();
  const io: AlmacenTemporal = {
    subir: async (archivo, clave) => { pasos.push(`subir ${path.basename(archivo)}`); objetos.add(clave); },
    firmar: (clave, seg) => { pasos.push(`firmar ${seg}`); return `https://almacen.test/${clave}?firma=1`; },
    borrar: async clave => { pasos.push("borrar"); if (fallaBorrar) throw new Error("sin permiso"); objetos.delete(clave); },
  };
  return { io, pasos, objetos };
}
const fijo = { ahora: () => 1700000000000, azar: () => "abc123" };

test("video temporal: sube, entrega una dirección firmada de una hora, publica y borra", async () => {
  const m = almacen(); let recibida = "";
  const r = await conVideoTemporal("C:/media/Corte Final.MP4", m.io, async url => { recibida = url; a.equal(m.objetos.size, 1); return { id: "post-1", publicado: true }; }, fijo);
  a.deepEqual(r, { id: "post-1", publicado: true });
  a.equal(recibida, `https://almacen.test/${PREFIJO_VIDEO_TEMPORAL}1700000000000-abc123.mp4?firma=1`);
  a.deepEqual(m.pasos, ["subir Corte Final.MP4", "firmar 3600", "borrar"]);
  a.equal(m.objetos.size, 0);
});
test("video temporal: si la red rechaza el envío, el objeto se borra y el error llega intacto", async () => {
  const m = almacen();
  await a.rejects(conVideoTemporal("C:/media/video.mp4", m.io, async () => { throw new Error("Instagram rechazó el contenedor"); }, fijo), /rechazó el contenedor/);
  a.equal(m.objetos.size, 0);
});
test("video temporal: un envío que la red sigue procesando conserva el objeto para la continuación", async () => {
  for (const pendiente of [{ id: "c-1", publicado: false }, { id: "c-2", estado: "parcial" }]) {
    const m = almacen(), avisos: string[] = [];
    a.deepEqual(await conVideoTemporal("C:/media/video.mp4", m.io, async () => pendiente, { ...fijo, log: s => avisos.push(s) }), pendiente);
    a.equal(m.objetos.size, 1); a.equal(m.pasos.includes("borrar"), false); a.match(avisos[0], /se conserva/);
  }
});
test("video temporal: no poder borrar no convierte una publicación hecha en un error", async () => {
  const m = almacen(true), avisos: string[] = [];
  a.deepEqual(await conVideoTemporal("C:/media/video.mp4", m.io, async () => ({ id: "post-2", publicado: true }), { ...fijo, log: s => avisos.push(s) }), { id: "post-2", publicado: true });
  a.match(avisos[0], /no pude borrar/);
});
test("video temporal: si la subida falla no se publica nada", async () => {
  const m = almacen(); let publico = false;
  m.io.subir = async () => { throw new Error("bucket sin permiso"); };
  await a.rejects(conVideoTemporal("C:/media/video.mp4", m.io, async () => { publico = true; return {}; }, fijo), /sin permiso/);
  a.equal(publico, false);
});
test("puente MCP de Codex: la ruta guardada de una versión anterior se resuelve a la extensión en ejecución", () => {
  const viejo = { command: "node", args: ["c:\\Users\\x\\.vscode\\extensions\\pradera.pradera-0.35.2\\dist\\codex-mcp-proxy.js", "meta-social"] };
  const vigente = puenteVigente(viejo as never, "D:/ext/dist");
  a.deepEqual(vigente.args, [path.join("D:/ext/dist", "codex-mcp-proxy.js"), "meta-social"]);
  a.equal(vigente.command, "node");
  a.deepEqual(viejo.args[0].includes("0.35.2"), true);
  const otro = { command: "npx", args: ["-y", "mcp-remote", "https://api.example.test/mcp"] };
  a.equal(puenteVigente(otro as never, "D:/ext/dist"), otro);
  a.deepEqual(puenteVigente({ command: "node", args: ["/opt/ext/dist/codex-mcp-proxy.js", "meta-social"] } as never, "/nuevo").args![0], path.join("/nuevo", "codex-mcp-proxy.js"));
});
