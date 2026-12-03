/** 0.37.10: el selector de privacidad de TikTok sale en CUALQUIER estado desde el que se pueda publicar o reintentar (antes solo si el motivo decía «privacidad de TikTok»). Entrada → salida. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { privacidadTiktokHtml, opcionesTt, fijarPrivacidadGuardada } from "../webview/publicaciones";
import { faltaPrivacidadTikTok } from "../src/publicaciones";

const canal = (estado: string, motivo?: string, red = "tiktok") => ({ red, nombre: red === "tiktok" ? "TikTok" : "YouTube", e: { estado, motivo, etiqueta: estado }, registro: undefined, entregas: [] }) as never;
const ERROR_REAL = "Elige explícitamente una opción de privacidad devuelta por TikTok.";

test("el selector sale en TODOS los estados publicables, también con el error real de TikTok y sin motivo", () => {
  opcionesTt.set("b1", { estado: "ok", opciones: ["PUBLIC_TO_EVERYONE", "SELF_ONLY"] });
  for (const [estado, motivo] of [["libre", undefined], ["pendiente", undefined], ["error", ERROR_REAL], ["incompleta", ERROR_REAL], ["revisar", undefined], ["preparada", undefined], ["sin-conexion", "Falta conexión"], ["no-salio", ERROR_REAL]] as const) {
    const h = privacidadTiktokHtml(canal(estado, motivo), "b1", "idp", false);
    assert.match(h, /<select id="idp-tts"/, `${estado}: sin selector`);
    assert.match(h, /Quién puede ver este video en TikTok/i, estado);
    assert.equal((h.match(/<option value="(PUBLIC_TO_EVERYONE|SELF_ONLY)"/g) ?? []).length, 2, `${estado}: solo las opciones que devolvió TikTok`);
  }
});
test("no sale en otras redes, ya publicada, eliminada ni en solo lectura", () => {
  assert.equal(privacidadTiktokHtml(canal("libre", undefined, "youtube"), "b1", "i", false), "");
  assert.equal(privacidadTiktokHtml(canal("publicada"), "b1", "i", false), "");
  assert.equal(privacidadTiktokHtml(canal("eliminada"), "b1", "i", false), "");
  assert.equal(privacidadTiktokHtml(canal("libre"), "b1", "i", true), "");
});
test("la opción guardada del bot queda preseleccionada; sin guardada y sin elegir dice qué falta", () => {
  opcionesTt.set("b2", { estado: "ok", opciones: ["PUBLIC_TO_EVERYONE", "SELF_ONLY"] });
  assert.doesNotMatch(privacidadTiktokHtml(canal("libre"), "b2", "i", false), /selected/);
  assert.match(privacidadTiktokHtml(canal("libre"), "b2", "i", false), /Falta elegir quién puede ver el video en TikTok/);
});
test("con una privacidad guardada en el bot, esa opción sale marcada y no pide elegir", () => {
  opcionesTt.set("b4", { estado: "ok", opciones: ["PUBLIC_TO_EVERYONE", "SELF_ONLY"] });
  fijarPrivacidadGuardada(id => (id === "b4" ? "SELF_ONLY" : undefined));
  const h = privacidadTiktokHtml(canal("error", ERROR_REAL), "b4", "i", false);
  assert.match(h, /<option value="SELF_ONLY" selected>/); assert.doesNotMatch(h, /<option value="PUBLIC_TO_EVERYONE" selected/); assert.doesNotMatch(h, /Falta elegir/);
  fijarPrivacidadGuardada(undefined);
});
test("si creator_info falla: el motivo real y «Reconectar TikTok»", () => {
  opcionesTt.set("b3", { estado: "error", error: "No pude consultar a TikTok las opciones de privacidad de «TuCanal»: access_token_invalid" });
  const h = privacidadTiktokHtml(canal("error", ERROR_REAL), "b3", "i", false);
  assert.match(h, /access_token_invalid/); assert.match(h, /data-pub-conexiones="tiktok">Reconectar TikTok/); assert.match(h, /data-pub-tt-reintentar/); assert.doesNotMatch(h, /<select/);
});
test("faltaPrivacidadTikTok reconoce el mensaje nuevo, el viejo y el de la tarjeta", () => {
  for (const m of [ERROR_REAL, "Falta elegir quién puede ver el video en TikTok: elige una.", "Falta la privacidad de TikTok en la tarjeta: x"]) assert.equal(faltaPrivacidadTikTok(m), true, m);
  assert.equal(faltaPrivacidadTikTok("Falta conexión"), false);
});
